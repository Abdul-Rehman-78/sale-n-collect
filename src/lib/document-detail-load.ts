import "server-only";

import { cache } from "react";
import { db } from "@/lib/db";
import { resolvePrintTemplateId } from "@/lib/invoice-print-template-store";
import { partyRecordFromRow, type PartyRecord } from "@/lib/party-record";
import { isSandboxDocumentHiddenFrom } from "@/lib/document-delete";
import { documentViewKey } from "@/lib/permissions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import { emailFailureMessage } from "@/lib/email-center/copy";
import type { EmailMessageStatus } from "@/lib/email-center/contracts";
import type { DocumentChain } from "@/actions/document-chain";
import type { DocumentThreadEntry } from "@/actions/email-center/document-thread";
import type { InvoiceFiscalizeApproval } from "@/actions/fiscalize-approvals";
import { INVOICE_PRINT_SETTING_KEYS, type InvoicePrintSettingValues } from "@/lib/invoice-print-setting-values";
import type {
  Company,
  Document,
  DocumentLine,
  DocumentMeterReading,
  DocumentWithRelations,
  FbrSubmissionLog,
  Party,
  PrintFormat,
} from "@/types/database";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DocumentDetail = DocumentWithRelations & {
  fbrLogs: FbrSubmissionLog[];
};

export type OpenedDocument = DocumentDetail & {
  /** Utility-bill meter reading for this document (null for the standard invoice). */
  meterReading: DocumentMeterReading | null;
  party: PartyRecord | null;
  location: { id: string; name: string } | null;
  /** Selected template id and name only. Template bodies stay off this path. */
  printTemplate: { id: string; name: string } | null;
  /** Preloaded source/children chain so the detail view needs no mount Server Action. */
  chain?: DocumentChain;
  /** Preloaded email ledger entries so EmailThreadPanel needs no mount Server Action. */
  emailThread?: DocumentThreadEntry[];
  /** Preloaded latest fiscalize approval visible to the current user (sale invoices). */
  approval?: InvoiceFiscalizeApproval | null;
};

type RawBundleEmailRow = {
  id: string;
  direction: "outbound" | "inbound";
  status: EmailMessageStatus;
  subject: string;
  fromEmail: string;
  toEmails: string[];
  purpose: string;
  createdAt: string;
  sentAt: string | null;
  errorCode: string | null;
};

type RawBundleApproval = Omit<InvoiceFiscalizeApproval, "invoiceUpdatedSinceDecision">;

type OpenedDocumentBundleRpc = {
  doc: Document;
  lines: DocumentLine[];
  fbrLogs: FbrSubmissionLog[];
  party: Party | null;
  location: { id: string; name: string } | null;
  printTemplate: { id: string; name: string } | null;
  meterReading: DocumentMeterReading | null;
  chain?: DocumentChain;
  emailThread?: RawBundleEmailRow[];
  approval?: RawBundleApproval | null;
} | null;

function invoiceChangedSince(updatedAt: string | null | undefined, since: string | null | undefined): boolean {
  const changed = Date.parse(updatedAt ?? "");
  const decided = Date.parse(since ?? "");
  return Number.isFinite(changed) && Number.isFinite(decided) && changed > decided;
}

const PARTY_SELECT =
  "id,name,nameUr,kind,ntn,strn,phone,address,registrationType,cnic,province,tariffCategory,houseNo,monthlyRent";

/** Lines, and FBR logs unless the caller is opening a non-fiscal document. */
export async function attachDocumentChildren(
  header: Document,
  options?: { includeFbrLogs?: boolean },
): Promise<DocumentDetail> {
  const includeFbrLogs = options?.includeFbrLogs !== false;
  const [lines, fbrLogs] = await Promise.all([
    db.documentLine.findMany({ where: { documentId: header.id } }),
    includeFbrLogs
      ? db.fbrSubmissionLog.findMany({
          where: { invoiceId: header.id },
          orderBy: { submittedAt: "desc" },
        })
      : Promise.resolve([] as FbrSubmissionLog[]),
  ]);
  return { ...header, lines, fbrLogs };
}

async function loadPartyRecord(partyId: string | null): Promise<PartyRecord | null> {
  if (!partyId) return null;
  const row = await db.party.findFirst({ where: { id: partyId }, select: PARTY_SELECT });
  return row ? partyRecordFromRow(row) : null;
}

async function loadLocationRecord(locationId: string | null): Promise<{ id: string; name: string } | null> {
  if (!locationId) return null;
  const row = await db.location.findFirst({ where: { id: locationId }, select: "id,name" });
  if (!row?.id || !row.name) return null;
  return { id: row.id, name: row.name };
}

async function loadSelectedPrintTemplate(documentId: string): Promise<{ id: string; name: string } | null> {
  const templateId = await resolvePrintTemplateId(documentId);
  if (!templateId) return null;
  const row = await db.printFormat.findFirst({ where: { id: templateId }, select: "id,name" });
  if (!row?.id || !row.name) return null;
  return { id: row.id, name: row.name };
}

async function readDocumentHeader(type: string, ref: string): Promise<Document | null> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey(type), permissions);

  const decoded = decodeURIComponent(ref);
  let header: Document | null = null;
  if (UUID_RE.test(decoded)) {
    header = await db.document.findFirst({ where: { id: decoded } });
    if (!header) header = await db.document.findFirst({ where: { type, number: decoded } });
  } else {
    header = await db.document.findFirst({ where: { type, number: decoded } });
    if (!header) header = await db.document.findFirst({ where: { id: ref } });
  }
  if (!header || header.type !== type) return null;
  if (isSandboxDocumentHiddenFrom(header, user.role)) return null;
  return header;
}

const loadDocumentHeader = cache(readDocumentHeader);

async function loadMeterReading(documentId: string, templateId: string | undefined): Promise<DocumentMeterReading | null> {
  if (!templateId || templateId === STANDARD_INVOICE_TEMPLATE_ID) return null;
  const rows = await db.documentMeterReading.findMany({ where: { documentId }, take: 1 });
  return rows[0] ?? null;
}

async function readDocumentByRoute(type: string, ref: string): Promise<DocumentDetail | null> {
  const header = await loadDocumentHeader(type, ref);
  if (!header) return null;
  return attachDocumentChildren(header);
}

/**
 * Document, its one party, location, and (for fiscal types) the selected
 * template name, plus chain, email thread and approval in 1 DB round-trip via RPC.
 * Catalog, party lists, and FBR reference data stay out of this round.
 */
export async function loadOpenedDocument(
  type: string,
  ref: string,
  fiscalize: boolean,
  options?: { loadApproval?: boolean },
): Promise<OpenedDocument | null> {
  if (process.env.VITEST !== "true") {
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(documentViewKey(type), permissions);
    const tenantId = await requireTenantId("Document");
    const decoded = decodeURIComponent(ref);
    try {
      const bundle = await db.rpc<OpenedDocumentBundleRpc>("load_opened_document_bundle", {
        p_args: {
          tenantId,
          type,
          ref: decoded,
          fiscalize,
          userId: user.id,
          loadApproval: Boolean(options?.loadApproval),
        },
      });
      if (!bundle?.doc) return null;
      if (isSandboxDocumentHiddenFrom(bundle.doc, user.role)) return null;
      const emailThread: DocumentThreadEntry[] = (bundle.emailThread ?? []).map((row) => ({
        id: row.id,
        direction: row.direction,
        status: row.status,
        subject: row.subject,
        fromEmail: row.fromEmail,
        toEmails: Array.isArray(row.toEmails) ? row.toEmails : [],
        purpose: row.purpose,
        createdAt: row.createdAt,
        sentAt: row.sentAt ?? null,
        failureMessage: row.errorCode ? emailFailureMessage(row.errorCode) : "",
      }));
      const approval: InvoiceFiscalizeApproval | null = bundle.approval
        ? {
            ...bundle.approval,
            invoiceUpdatedSinceDecision:
              bundle.approval.status === "rejected" &&
              invoiceChangedSince(bundle.doc.updatedAt, bundle.approval.decidedAt),
          }
        : null;
      return {
        ...bundle.doc,
        lines: bundle.lines ?? [],
        fbrLogs: bundle.fbrLogs ?? [],
        party: bundle.party ? partyRecordFromRow(bundle.party) : null,
        location: bundle.location ?? null,
        printTemplate: bundle.printTemplate ?? null,
        meterReading: bundle.meterReading ?? null,
        chain: bundle.chain ?? { source: null, children: [] },
        emailThread,
        approval,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error ?? "");
      if (!/load_opened_document_bundle|PGRST202|does not exist/i.test(msg)) {
        throw error;
      }
    }
  }

  const header = await loadDocumentHeader(type, ref);
  if (!header) return null;
  const [detail, party, location, printTemplate, meterReading] = await Promise.all([
    attachDocumentChildren(header, { includeFbrLogs: fiscalize }),
    loadPartyRecord(header.partyId),
    loadLocationRecord(header.locationId),
    fiscalize ? loadSelectedPrintTemplate(header.id) : Promise.resolve(null),
    loadMeterReading(header.id, header.invoiceTemplateId),
  ]);
  return { ...detail, party, location, printTemplate, meterReading };
}

/**
 * Memoized for one render. Lives outside `"use server"` so print metadata,
 * the page, and the Urdu refresh share this load.
 */
export const loadDocumentByRoute = cache(readDocumentByRoute);

type PrintBundleRpc = {
  doc: Document;
  lines: DocumentLine[] | null;
  party: (Pick<Party, "id" | "name" | "nameUr" | "ntn" | "strn" | "cnic" | "phone" | "address" | "registrationType" | "province"> & { regionId: string | null }) | null;
  regionName: string | null;
  location: { id: string; name: string } | null;
  items: Array<{ id: string; sku: string; uomId: string }> | null;
  uoms: Array<{ id: string; code: string }> | null;
  company: Company | null;
  settings: Record<string, string | null> | null;
  printFormatId: string | null;
  printFormat: PrintFormat | null;
} | null;

/** Everything the print page needs, from one database call. */
export type DocumentPrintBundle = {
  doc: DocumentDetail;
  party: NonNullable<PrintBundleRpc>["party"];
  regionName: string;
  location: { id: string; name: string } | null;
  items: Array<{ id: string; sku: string; uomId: string }>;
  uoms: Array<{ id: string; code: string }>;
  company: Company | null;
  settings: InvoicePrintSettingValues;
  printFormatId: string | null;
  printFormat: PrintFormat | null;
};

/**
 * Print page data in one round trip (`load_document_print_bundle`). Resolves to `null` when the document is not
 * found or not visible, and to `undefined` when the function is unavailable so the caller falls back to
 * separate reads. Memoized for one render, so the tab title and the page share it.
 */
export const loadDocumentPrintBundle = cache(
  async (type: string, ref: string): Promise<DocumentPrintBundle | null | undefined> => {
    if (process.env.VITEST === "true") return undefined;
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(documentViewKey(type), permissions);
    const tenantId = await requireTenantId("Document");
    try {
      const bundle = await db.rpc<PrintBundleRpc>("load_document_print_bundle", {
        p_args: { tenantId, type, ref: decodeURIComponent(ref) },
      });
      if (!bundle?.doc) return null;
      if (isSandboxDocumentHiddenFrom(bundle.doc, user.role)) return null;
      const stored = bundle.settings ?? {};
      return {
        doc: { ...bundle.doc, lines: bundle.lines ?? [], fbrLogs: [] },
        party: bundle.party ?? null,
        regionName: bundle.regionName ?? "",
        location: bundle.location ?? null,
        items: bundle.items ?? [],
        uoms: bundle.uoms ?? [],
        company: bundle.company ?? null,
        settings: Object.fromEntries(
          INVOICE_PRINT_SETTING_KEYS.map((key) => [key, stored[key] ?? null]),
        ) as InvoicePrintSettingValues,
        printFormatId: bundle.printFormatId ?? null,
        printFormat: bundle.printFormat ?? null,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error ?? "");
      if (!/load_document_print_bundle|PGRST202|does not exist/i.test(msg)) throw error;
      return undefined;
    }
  },
);

/** Print rendering needs invoice lines, but never reads the FBR submission log. */
export const loadDocumentForPrint = cache(async (type: string, ref: string): Promise<DocumentDetail | null> => {
  const bundle = await loadDocumentPrintBundle(type, ref);
  if (bundle !== undefined) return bundle?.doc ?? null;
  const header = await loadDocumentHeader(type, ref);
  return header ? attachDocumentChildren(header, { includeFbrLogs: false }) : null;
});
