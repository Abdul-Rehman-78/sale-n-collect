import {
  emptyCommandSearchResponse,
  type CommandCompanyHit,
  type CommandDocumentHit,
  type CommandHsHit,
  type CommandItemHit,
  type CommandPartyHit,
  type CommandReceivableHit,
  type CommandSearchMode,
  type CommandSearchResponse,
  type CommandSearchScope,
  type CommandWhatsAppHit,
} from "@/lib/command-search-types";
import { isOverdue, outstandingOf } from "@/lib/collections/status";
import { meterRoute } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { isSandboxDocumentHiddenFrom } from "@/lib/document-delete";
import { documentHref, documentPrintHref } from "@/lib/document-routes";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { loadFbrHsReferenceRows } from "@/lib/fbr-hs-reference";
import { DOCUMENT_META } from "@/lib/nav";
import { dedupeParties, filterPartiesForDocumentEditor } from "@/lib/party-utils";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { DOCUMENT_TYPE_GROUP, documentActionKey, documentViewKey } from "@/lib/permissions/document-actions";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { ResolvedPermissions } from "@/lib/permissions/types";
import { currentTenantId, PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import { access as whatsappInboxAccess, sb as whatsappSb } from "@/lib/whatsapp/inbox/server";

export const runtime = "nodejs";

const VALID_SCOPES = new Set<CommandSearchScope>([
  "all",
  "pages",
  "documents",
  "parties",
  "items",
  "collections",
  "actions",
  "ai",
  "companies",
]);

function parseScope(raw: string | null): CommandSearchScope {
  if (raw && VALID_SCOPES.has(raw as CommandSearchScope)) {
    return raw as CommandSearchScope;
  }
  return "all";
}

function safeCanPrintDocument(type: string, permissions: ResolvedPermissions): boolean {
  try {
    return hasPermission(documentActionKey(type, "print"), permissions);
  } catch {
    return false;
  }
}

function extractHsSearchTerm(q: string): string | null {
  const prefix = /^hs(?:\s+code)?[\s:#-]+(.+)$/i.exec(q);
  if (prefix?.[1]?.trim()) return prefix[1].trim();
  if (/^\d{4}(?:\.\d{0,4})?$/.test(q)) return q;
  return null;
}

function sanitizeOrFilterTerm(raw: string): string {
  return raw
    .replace(/[%_\\,()"*.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function searchPlatformCompanies(q: string): Promise<CommandCompanyHit[]> {
  const rows = await runUnscoped(() =>
    db.company.findMany({
      select: "id,tenantId,name,ntn,strn,email,phone,active",
      search: { columns: ["name", "ntn", "strn", "email", "phone"], term: q, literal: true },
      orderBy: { name: "asc" },
      take: 10,
    }),
  );
  return rows
    .filter((company) => company.tenantId !== PLATFORM_TENANT)
    .slice(0, 8)
    .map((company) => ({
      id: company.id,
      tenantId: company.tenantId,
      name: company.name || company.tenantId,
      ntn: company.ntn ?? "",
      email: company.email ?? "",
      active: company.active !== false,
      href: `/superadmin/companies/${encodeURIComponent(company.tenantId)}`,
    }));
}

async function searchHsCodes(term: string): Promise<CommandHsHit[]> {
  const clean = term.trim().toLowerCase();
  if (!clean) return [];
  const rows = await loadFbrHsReferenceRows();
  const scored: Array<{ score: number; row: CommandHsHit }> = [];
  for (const row of rows) {
    const code = row.hsCode.toLowerCase();
    const desc = row.description.toLowerCase();
    let score = 0;
    if (code === clean) score = 100;
    else if (code.startsWith(clean)) score = 80;
    else if (code.includes(clean)) score = 60;
    else if (desc.startsWith(clean)) score = 50;
    else if (desc.includes(clean)) score = 35;
    if (score > 0) {
      scored.push({ score, row: { hsCode: row.hsCode, description: row.description } });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.row.hsCode.localeCompare(b.row.hsCode));
  return scored.slice(0, 5).map((entry) => entry.row);
}

async function searchWhatsAppChats(q: string): Promise<CommandWhatsAppHit[]> {
  const term = sanitizeOrFilterTerm(q);
  if (!term) return [];
  try {
    const ctx = await whatsappInboxAccess(false);
    const { data, error } = await whatsappSb()
      .from("WhatsAppConversation")
      .select("id,profileName,recipient,preview,needsHuman,lastMessageAt")
      .eq("tenantId", ctx.tenant)
      .eq("phoneNumberId", ctx.row.phoneNumberId)
      .or(`profileName.ilike."%${term}%",recipient.ilike."%${term}%",preview.ilike."%${term}%"`)
      .order("lastMessageAt", { ascending: false })
      .limit(5);
    if (error || !data) return [];
    return data.map((row) => {
      const recipient = String(row.recipient ?? "");
      const formattedPhone = recipient.startsWith("+") ? recipient : `+${recipient}`;
      return {
        id: String(row.id),
        name: (typeof row.profileName === "string" && row.profileName.trim()) || formattedPhone,
        recipient,
        preview: typeof row.preview === "string" ? row.preview : "",
        needsHuman: Boolean(row.needsHuman),
        lastMessageAt: typeof row.lastMessageAt === "string" ? row.lastMessageAt : null,
        href: `/whatsapp/inbox?conversation=${encodeURIComponent(String(row.id))}`,
      };
    });
  } catch {
    return [];
  }
}

export const GET = meterRoute("api:workspace-command-search", async (request: Request) => {
  let session: Awaited<ReturnType<typeof requireSessionPermissions>>;
  try {
    session = await requireSessionPermissions();
  } catch {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { user, permissions } = session;
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const scope = parseScope(url.searchParams.get("scope"));
  const mode: CommandSearchMode = url.searchParams.get("mode") === "platform" ? "platform" : "erp";

  if (q.length < 2 || scope === "pages" || scope === "actions" || scope === "ai") {
    return Response.json(emptyCommandSearchResponse(q), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (mode === "platform") {
    if (user.role !== "superadmin") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    if (scope !== "all" && scope !== "companies") {
      return Response.json(emptyCommandSearchResponse(q), { headers: { "Cache-Control": "no-store" } });
    }
    const companies = await searchPlatformCompanies(q).catch(() => []);
    const payload: CommandSearchResponse = {
      ...emptyCommandSearchResponse(q),
      companies,
    };
    return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
  }

  const tenantId = await currentTenantId();
  if (!tenantId) {
    return Response.json(emptyCommandSearchResponse(q), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const includeSandbox = user.role === "superadmin";
  const wantDocs = scope === "all" || scope === "documents";
  const wantParties = scope === "all" || scope === "parties";
  const wantItems = scope === "all" || scope === "items";
  const wantCollections = scope === "all" || scope === "collections";
  const wantWhatsApp = scope === "all" && hasPermission("whatsapp.inbox.view" as PermissionKey, permissions);
  const hsTerm = extractHsSearchTerm(q);
  const wantHs = Boolean(hsTerm) && (scope === "all" || scope === "items");

  const canViewCustomers = hasPermission("maintain.customers.view" as PermissionKey, permissions);
  const canViewVendors = hasPermission("maintain.vendors.view" as PermissionKey, permissions);
  const allowedPartyKinds = [
    ...(canViewCustomers ? ["customer"] : []),
    ...(canViewVendors ? ["vendor"] : []),
  ];

  const allowedDocTypes = Object.keys(DOCUMENT_TYPE_GROUP).filter((type) => {
    if (type === "opening_balance") return false;
    try {
      return hasPermission(documentViewKey(type), permissions);
    } catch {
      return false;
    }
  });

  const canViewItems = hasPermission("maintain.items.view" as PermissionKey, permissions);
  const canViewReceivables = hasPermission("collections.receivables.view" as PermissionKey, permissions);

  const partiesPromise =
    (wantParties || wantDocs) && allowedPartyKinds.length > 0
      ? db.party
          .findMany({
            select: "id,kind,name,ntn,strn,phone,email,cnic,registrationType",
            where: { kind: { in: allowedPartyKinds } },
            search: { columns: ["name", "ntn", "strn", "phone", "email", "cnic"], term: q, literal: true },
            orderBy: { name: "asc" },
            take: 14,
          })
          .catch(() => [])
      : Promise.resolve([]);

  const directDocsPromise =
    wantDocs && allowedDocTypes.length > 0
      ? db.document
          .findMany({
            select:
              "id,type,number,date,partyId,status,fbrStatus,fbrEnvironment,grandTotal,totalPayable,invoiceTemplateId,poNo,deliveryChallanNo,fbrInvoiceNumber,cancelled,createdAt",
            where: { type: { in: allowedDocTypes } },
            search: {
              columns: ["number", "poNo", "deliveryChallanNo", "fbrInvoiceNumber", "notes"],
              term: q,
              literal: true,
            },
            orderBy: { createdAt: "desc" },
            take: includeSandbox ? 10 : 25,
          })
          .catch(() => [])
      : Promise.resolve([]);

  const itemsPromise =
    wantItems && canViewItems
      ? db.item
          .findMany({
            select: "id,name,sku,barcode,hsCode,saleRate,taxRate",
            search: { columns: ["name", "sku", "barcode", "hsCode"], term: q, literal: true },
            orderBy: { name: "asc" },
            take: 6,
          })
          .catch(() => [])
      : Promise.resolve([]);

  const receivablesPromise =
    wantCollections && canViewReceivables
      ? db.receivable
          .findMany({
            select: "id,referenceNo,partyName,contactName,status,amountTotal,amountPaid,dueDate,deletedAt,createdAt",
            where: { deletedAt: null },
            search: {
              columns: ["referenceNo", "partyName", "contactName", "description", "projectRef"],
              term: q,
              literal: true,
            },
            orderBy: { createdAt: "desc" },
            take: 6,
          })
          .catch(() => [])
      : Promise.resolve([]);

  const whatsAppPromise = wantWhatsApp ? searchWhatsAppChats(q) : Promise.resolve([]);
  const hsPromise = wantHs && hsTerm ? searchHsCodes(hsTerm).catch(() => []) : Promise.resolve([]);

  const [rawParties, directDocs, rawItems, rawReceivables, conversations, hsCodes] = await Promise.all([
    partiesPromise,
    directDocsPromise,
    itemsPromise,
    receivablesPromise,
    whatsAppPromise,
    hsPromise,
  ]);

  const visiblePartiesRaw = filterPartiesForDocumentEditor(rawParties, includeSandbox);
  const filteredParties = dedupeParties(visiblePartiesRaw);

  const parties: CommandPartyHit[] = wantParties
    ? filteredParties.slice(0, 6).map((party) => ({
        id: party.id,
        kind: party.kind === "vendor" ? "vendor" : "customer",
        name: party.name,
        ntn: party.ntn ?? "",
        phone: party.phone ?? "",
        email: party.email ?? "",
        href:
          party.kind === "vendor"
            ? `/maintain/vendors?id=${encodeURIComponent(party.id)}`
            : `/maintain/clients?id=${encodeURIComponent(party.id)}`,
      }))
    : [];

  let mergedDocs = directDocs.filter((doc) => !isSandboxDocumentHiddenFrom(doc, user.role));

  // If the user searched a customer/vendor name, also surface their recent documents.
  if (wantDocs && allowedDocTypes.length > 0 && mergedDocs.length < 6 && visiblePartiesRaw.length > 0) {
    const matchedPartyIds = visiblePartiesRaw.slice(0, 10).map((p) => p.id);
    const partyDocs = await db.document
      .findMany({
        select:
          "id,type,number,date,partyId,status,fbrStatus,fbrEnvironment,grandTotal,totalPayable,invoiceTemplateId,poNo,deliveryChallanNo,fbrInvoiceNumber,cancelled,createdAt",
        where: { type: { in: allowedDocTypes }, partyId: { in: matchedPartyIds } },
        orderBy: { createdAt: "desc" },
        take: includeSandbox ? 6 : 15,
      })
      .catch(() => []);
    const seenIds = new Set(mergedDocs.map((d) => d.id));
    for (const doc of partyDocs) {
      if (!seenIds.has(doc.id) && !isSandboxDocumentHiddenFrom(doc, user.role)) {
        seenIds.add(doc.id);
        mergedDocs.push(doc);
      }
    }
  }

  mergedDocs = mergedDocs.slice(0, 6);

  const partyNameMap = new Map<string, string>(visiblePartiesRaw.map((p) => [p.id, p.name]));
  const missingPartyIds = [
    ...new Set(
      mergedDocs
        .map((doc) => doc.partyId)
        .filter((partyId): partyId is string => Boolean(partyId) && !partyNameMap.has(partyId!)),
    ),
  ];

  if (missingPartyIds.length > 0) {
    const resolvedParties = await db.party
      .findMany({
        select: "id,name",
        where: { id: { in: missingPartyIds } },
      })
      .catch(() => []);
    for (const party of resolvedParties) {
      partyNameMap.set(party.id, party.name);
    }
  }

  const documents: CommandDocumentHit[] = mergedDocs.map((doc) => ({
    id: doc.id,
    type: doc.type,
    typeTitle: DOCUMENT_META[doc.type]?.title ?? doc.type,
    number: doc.number?.trim() || doc.id.slice(0, 8),
    date: doc.date ?? "",
    partyName: doc.partyId ? (partyNameMap.get(doc.partyId) ?? "") : "",
    status: doc.status ?? "",
    fbrStatus: doc.fbrStatus ?? "",
    cancelled: Boolean(doc.cancelled),
    grandTotal: documentPayableAmount(doc),
    href: documentHref(doc.type, doc),
    printHref: documentPrintHref(doc.type, doc),
    canPrint: safeCanPrintDocument(doc.type, permissions),
  }));

  const items: CommandItemHit[] = rawItems.slice(0, 6).map((item) => ({
    id: item.id,
    name: item.name,
    sku: item.sku ?? "",
    barcode: item.barcode ?? "",
    hsCode: item.hsCode ?? "",
    saleRate: Number(item.saleRate) || 0,
    taxRate: Number(item.taxRate) || 0,
    href: `/maintain/items?item=${encodeURIComponent(item.id)}`,
  }));

  const receivables: CommandReceivableHit[] = rawReceivables.slice(0, 6).map((row) => ({
    id: row.id,
    referenceNo: row.referenceNo,
    partyName: row.partyName || row.contactName || "",
    status: row.status,
    overdue: isOverdue(row),
    outstanding: Math.round(outstandingOf(row) * 100) / 100,
    dueDate: row.dueDate ?? null,
    href: `/collections/receivables?receivableId=${encodeURIComponent(row.id)}`,
  }));

  const response: CommandSearchResponse = {
    query: q,
    documents,
    parties,
    items,
    receivables,
    conversations,
    hsCodes,
    companies: [],
  };

  return Response.json(response, { headers: { "Cache-Control": "no-store" } });
});
