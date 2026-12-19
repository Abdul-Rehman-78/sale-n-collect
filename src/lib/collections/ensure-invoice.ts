import "server-only";

import { db } from "@/lib/db";
import { getAppSetting } from "@/lib/app-settings";
import { activeInvoiceIdsForReceivable } from "@/lib/collections/active-invoice";
import {
  BILL_TYPE_TEMPLATES_KEY,
  BUILTIN_BILL_TYPE_TEMPLATES,
  IMPORTED_RECEIVABLE_BILL_TYPES,
  parseBillTypeTemplates,
} from "@/lib/collections/bill-type-templates";
import { nextCollectionInvoiceNo } from "@/lib/collections/numbering";
import { fitPreviousBalanceItems, normalizePreviousBalanceItems } from "@/lib/collections/previous-balance";
import { loadCollectionsSettings } from "@/lib/collections/settings";
import { outstandingOf } from "@/lib/collections/status";
import { SYSTEM_COLLECTION_TEMPLATES } from "@/lib/collections/templates";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import type { CollectionInvoice, Receivable } from "@/types/database";

/** Who is creating the invoice (history rows and `createdBy`). */
export type InvoiceActor = { id: string; name: string };

function nowIso() {
  return new Date().toISOString();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function isMissingPartyIdColumn(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return msg.includes("partyId") && (
    msg.includes("42703") || msg.includes("PGRST204") || msg.includes("does not exist") || msg.includes("schema cache")
  );
}

export async function createCollectionInvoiceSafe(data: Record<string, unknown>) {
  try {
    return await db.collectionInvoice.create({ data: data as Parameters<typeof db.collectionInvoice.create>[0]["data"] });
  } catch (error) {
    if (!isMissingPartyIdColumn(error) || !("partyId" in data)) throw error;
    const { partyId: _omit, ...rest } = data;
    void _omit;
    return await db.collectionInvoice.create({ data: rest as Parameters<typeof db.collectionInvoice.create>[0]["data"] });
  }
}

export async function updateCollectionInvoiceSafe(id: string, data: Record<string, unknown>) {
  try {
    return await db.collectionInvoice.update({
      where: { id },
      data: data as Parameters<typeof db.collectionInvoice.update>[0]["data"],
    });
  } catch (error) {
    if (!isMissingPartyIdColumn(error) || !("partyId" in data)) throw error;
    const { partyId: _omit, ...rest } = data;
    void _omit;
    return await db.collectionInvoice.update({
      where: { id },
      data: rest as Parameters<typeof db.collectionInvoice.update>[0]["data"],
    });
  }
}

export async function resolveInvoiceTemplate(templateId: string): Promise<{ id: string; type: CollectionInvoice["type"] }> {
  const system = SYSTEM_COLLECTION_TEMPLATES.find((t) => t.id === templateId);
  if (system) return { id: system.id, type: system.type };
  const custom = await db.collectionTemplate.findFirst({ where: { id: templateId } });
  if (custom) return { id: custom.id, type: custom.type };
  return { id: "standard", type: "standard" };
}

/**
 * Creates one collection invoice covering the given receivables (a consolidated statement when there are several).
 * A single receivable that already has an active invoice reuses it, so calling this twice never duplicates.
 */
export async function createInvoiceForReceivables(args: {
  actor: InvoiceActor;
  receivableIds: string[];
  templateId: string;
  consolidatedPartyName?: string;
}): Promise<{ ok: boolean; message: string; invoiceId?: string; reused?: boolean }> {
  const receivables: Receivable[] = [];
  for (const id of args.receivableIds) {
    const r = await db.receivable.findFirst({ where: { id } });
    if (r && !r.deletedAt) receivables.push(r);
  }
  if (!receivables.length) return { ok: false, message: "No receivables found." };

  if (receivables.length === 1) {
    const existing = await activeInvoiceIdsForReceivable(receivables[0]!.id);
    if (existing[0]) return { ok: true, message: "Invoice already exists.", invoiceId: existing[0], reused: true };
  } else {
    for (const receivable of receivables) {
      const existing = await activeInvoiceIdsForReceivable(receivable.id);
      if (existing.length) return { ok: false, message: "An active invoice already covers one of these receivables." };
    }
  }

  const settings = await loadCollectionsSettings();
  const template = await resolveInvoiceTemplate(args.templateId);
  const invoiceNo = await nextCollectionInvoiceNo();
  const total = receivables.reduce((s, r) => s + outstandingOf(r), 0);
  // Each receivable's stored total already includes its previous balance. Split it back out for the invoice.
  const previousOf = (r: Receivable) =>
    Math.min(Math.max(0, Number(r.previousBalance) || 0), outstandingOf(r));
  const previousBalance = receivables.reduce((s, r) => s + previousOf(r), 0);
  const previousBalanceItems = fitPreviousBalanceItems(
    normalizePreviousBalanceItems(
      receivables.flatMap((r) =>
        previousOf(r) > 0
          ? fitPreviousBalanceItems(normalizePreviousBalanceItems(r.previousBalanceItems), previousOf(r))
          : [],
      ),
    ),
    previousBalance,
  );
  const subtotal = total - previousBalance;
  if (total <= 0) return { ok: false, message: "Nothing outstanding on the selected receivables." };

  const dueDate =
    template.id === "quotation"
      ? null
      : receivables.length === 1
        ? (receivables[0]!.dueDate ??
          new Date(Date.now() + settings.defaultDueDays * 86_400_000).toISOString().slice(0, 10))
        : new Date(Date.now() + settings.defaultDueDays * 86_400_000).toISOString().slice(0, 10);

  const invoice = await createCollectionInvoiceSafe({
    invoiceNo,
    receivableId: receivables[0]!.id,
    partyId: receivables[0]?.partyId ?? null,
    templateId: template.id,
    type: template.type,
    partyName: args.consolidatedPartyName ?? receivables[0]!.partyName,
    issueDate: todayIso(),
    dueDate,
    currency: "PKR",
    subtotal,
    tax: 0,
    previousBalance,
    previousBalanceItems,
    total,
    status: "final",
    version: 1,
    createdBy: args.actor.id,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  });

  for (const r of receivables) {
    await db.collectionInvoiceLine.create({
      data: {
        invoiceId: invoice.id,
        receivableId: r.id,
        description: r.description || `${r.referenceNo} — ${r.partyName}`,
        qty: 1,
        rate: outstandingOf(r) - previousOf(r),
        amount: outstandingOf(r) - previousOf(r),
      },
    });
  }

  // Advance pending → invoiced on every covered receivable.
  for (const r of receivables) {
    if (r.status === "pending") {
      await db.receivable.update({ where: { id: r.id }, data: { status: "invoiced", updatedAt: nowIso() } });
      await db.receivableStatusHistory.create({
        data: {
          tenantId: r.tenantId,
          receivableId: r.id,
          fromStatus: "pending",
          toStatus: "invoiced",
          changedBy: args.actor.id,
          changedByName: args.actor.name,
          changedAt: nowIso(),
          reason: `${template.id === "quotation" ? "Quotation" : "Invoice"} ${invoiceNo} generated`,
          via: "system",
        },
      });
    }
  }

  return {
    ok: true,
    message: `${template.id === "quotation" ? "Quotation" : "Invoice"} ${invoiceNo} generated.`,
    invoiceId: invoice.id,
    reused: false,
  };
}

/**
 * The invoice structure to use when the caller did not pick one: the company's saved choice for the receivable's bill
 * type, else the built-in match, else the company default template, else the standard layout.
 */
export async function defaultTemplateIdForReceivable(
  receivable: Pick<Receivable, "sourceDocumentId" | "description">,
  cache?: { defaults?: Record<string, string>; companyDefaultId?: string | null },
): Promise<string> {
  const defaults = cache?.defaults ?? parseBillTypeTemplates(await getAppSetting(BILL_TYPE_TEMPLATES_KEY));
  let billType: string | null = null;
  if (receivable.sourceDocumentId) {
    const doc = await db.document.findFirst({ where: { id: receivable.sourceDocumentId }, select: "id,invoiceTemplateId" }).catch(() => null);
    billType = doc?.invoiceTemplateId ?? null;
  } else {
    billType = IMPORTED_RECEIVABLE_BILL_TYPES[receivable.description] ?? null;
  }
  const typeId = billType ?? STANDARD_INVOICE_TEMPLATE_ID;
  const own = defaults[typeId] ?? BUILTIN_BILL_TYPE_TEMPLATES[typeId];
  if (own) return own;
  if (cache && "companyDefaultId" in cache) return cache.companyDefaultId ?? "standard";
  const custom = await db.collectionTemplate.findFirst({ where: { isDefault: true, isActive: true } }).catch(() => null);
  return custom?.id ?? "standard";
}

export type EnsureInvoicesResult = {
  /** Receivable id -> the active invoice that now covers it. */
  invoiceByReceivable: Map<string, string>;
  /** Receivable ids that could not be covered, with the reason. */
  failures: Map<string, string>;
  /** Invoices created by this call (not reused). */
  createdCount: number;
};

/**
 * Makes sure every receivable has an active collection invoice, creating one (own structure per bill type, or the
 * given `templateId`) for those that have none. Idempotent: receivables that already have an invoice are left alone.
 */
export async function ensureCollectionInvoices(args: {
  actor: InvoiceActor;
  receivableIds: string[];
  templateId?: string;
}): Promise<EnsureInvoicesResult> {
  const invoiceByReceivable = new Map<string, string>();
  const failures = new Map<string, string>();
  let createdCount = 0;
  const unique = [...new Set(args.receivableIds)];

  const defaults = parseBillTypeTemplates(await getAppSetting(BILL_TYPE_TEMPLATES_KEY));
  const companyDefault = await db.collectionTemplate.findFirst({ where: { isDefault: true, isActive: true } }).catch(() => null);
  const cache = { defaults, companyDefaultId: companyDefault?.id ?? null };

  for (const id of unique) {
    const covered = await activeInvoiceIdsForReceivable(id);
    if (covered[0]) {
      invoiceByReceivable.set(id, covered[0]);
      continue;
    }
    const receivable = await db.receivable.findFirst({ where: { id } });
    if (!receivable || receivable.deletedAt) {
      failures.set(id, "Receivable not found.");
      continue;
    }
    const templateId = args.templateId || (await defaultTemplateIdForReceivable(receivable, cache));
    const res = await createInvoiceForReceivables({ actor: args.actor, receivableIds: [id], templateId });
    if (res.ok && res.invoiceId) {
      invoiceByReceivable.set(id, res.invoiceId);
      if (!res.reused) createdCount += 1;
    } else {
      failures.set(id, res.message);
    }
  }
  return { invoiceByReceivable, failures, createdCount };
}
