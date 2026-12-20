import "server-only";

import { CLIENT_BILLING_SEARCH_MAX_ROWS } from "@/lib/collections/client-billing-search";
import { awaitingFbrByReceivable } from "@/lib/collections/recurring/fbr-gate";
import { db } from "@/lib/db";
import { isNotOnWhatsAppMessage } from "@/lib/whatsapp/delivery-failure";
import { summarizeBillingRows, BILLING_SELECTION_LIMIT, BILLING_AUTOMATION_LIMIT } from "./workspace";
import { resolveBillingDocument } from "./resolve-document";
import { loadWhatsAppNoticeGrants } from "./notice-grants";
import { nowIso } from "@/lib/format";
import { billingAgeDays, billingDueOffsetDays, billingTodayIso } from "@/lib/collections/whatsapp-billing/billing-age";
import { outstandingOf, statusConfig } from "@/lib/collections/status";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { runUnscoped } from "@/lib/tenant-scope";
import type {
  Receivable,
  WhatsAppBillingAutomation,
  WhatsAppBillingMessage,
  WhatsAppBillingTemplate,
} from "@/types/database";
import {
  ageBucket,
  amountBucket,
  defaultBillingFilters,
  assertBillingCustomRange,
  isoInRange,
  sanitizeBillingFilters,
  type BillingFilters,
  type BillingSelectBy,
} from "@/lib/collections/whatsapp-billing/filters";
import { billingPhone, billingRetryPhone, RETRY_PHONE_INVALID_MESSAGE } from "@/lib/collections/whatsapp-billing/phone";
import { INVALID_MOBILE_MESSAGE } from "@/lib/phone-pk";
import { partyTypeLabel } from "@/lib/collections/receivable-settings";
import {
  resolveCollectionDestination,
  taxReturnCycleKey,
  taxReturnFileName,
  taxReturnLabelForMember,
  type CollectionDestinationMode,
  type DestinationParent,
} from "@/lib/collections/parent-routing";
import {
  formatPartyDocumentDate,
  formatPartyDocumentMoney,
} from "@/lib/whatsapp/party-document-rules";
import {
  getMetaMessageTemplateDefinition,
  getMetaMessageTemplateDefinitionForWaba,
} from "@/lib/whatsapp/meta-message-templates";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import type { WhatsAppSendingAccount } from "@/lib/whatsapp/company-connection-rules";
import { mapWithConcurrency } from "@/lib/whatsapp/ai/concurrency";
import { PARTY_DOCUMENT_NOTICE_TYPES, PARTY_DOCUMENT_UNAVAILABLE, WHATSAPP_PARTY_DOCUMENT_BODY, WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY, documentPdfTemplatePreviewBody, partyDocumentMessageParams, getWhatsAppTemplateName, type PartyDocumentMessageValues } from "@/lib/whatsapp/templates";
import { whatsappDocumentPdfFixtureBytes } from "@/lib/whatsapp/send-document";
import { loadBillingDocumentPdf } from "@/lib/collections/whatsapp-billing/document-pdf";
import { sourceBillLabels } from "@/lib/collections/whatsapp-billing/source-bill-label";
import { ensureCollectionInvoices, type InvoiceActor } from "@/lib/collections/ensure-invoice";
import { decodePdfBase64 } from "@/lib/purchase-import/storage";
import { collectionInvoiceTemplateSendable } from "@/lib/collections/print-data";
import { sendBillingPartyDocument } from "@/lib/collections/whatsapp-billing/party-send";
import { resolveBillingTemplateSend } from "@/lib/collections/whatsapp-billing/template-send";
import { sendWithBackoff, type WhatsAppProvider } from "@/lib/collections/whatsapp-billing/provider";
import { HANDOFF_TEMPLATE_NAME, loadHandoffRows, loadHandoffTimes } from "@/lib/collections/whatsapp-billing/handoff-log";
import { LOG_TEMPLATE_HANDOFF } from "@/lib/collections/whatsapp-billing/filters";
import {
  BILLING_COLLECTION_LABEL,
  BILLING_FIRST_NOTICE_NAME,
  BILLING_PARTY_TEMPLATE_NAME,
  DEFAULT_BILLING_TEMPLATES,
  LEGACY_BILLING_META_TEMPLATES,
  billingInvoiceLabel,
  billingNoticeType,
  BILLING_INVOICE_PDF_NAME,
  compareBillingNotices,
  fillApprovedBillingBody,
  parseVariableKeys,
  SAMPLE_BILLING_VARS,
  type BillingPlaceholder,
} from "@/lib/collections/whatsapp-billing/render";
import {
  automationCycleKey,
  manualCycleKey,
  isValidTimeZone,
  nextRunAt,
  parseTimeOfDay,
  addCalendarDays,
  periodBounds,
  shouldEnqueueReminder,
  zonedLocalToUtc,
  zonedParts,
  isoDate,
  shiftDayKey,
  type BillingFrequency,
  type BillingSchedule,
} from "@/lib/collections/whatsapp-billing/schedule";
import {
  BILLING_PARTY_LABEL,
  type BillingAutomationRecord,
  type BillingListResult,
  type BillingLogRow,
  type BillingLogCounts,
  type BillingLogStatus,
  type BillingLogStats,
  type BillingLogSummary,
  type BillingLogWeekDay,
  type BillingRow,
  type BillingSelectionRow,
  type BillingSendResult,
  type BillingPreview,
  type BillingRemindTarget,
  type BillingTemplateRecord,
  type WhatsAppDeliveryStatus,
} from "@/lib/collections/whatsapp-billing/types";

const SELECTION_CAP = BILLING_SELECTION_LIMIT;
const AUTOMATION_BATCH = 40;
export const BILLING_SEND_GAP_MS = 250;
const TIME_ZONE = "Asia/Karachi";

const CLOSED = new Set(["paid", "written_off"]);

type SendInput = {
  tenantId: string;
  receivableId: string;
  templateId: string;
  cycleKey: string;
  trigger: "manual" | "automation" | "test";
  automationId?: string | null;
  automationName?: string;
  triggeredBy: string;
  createdBy: string | null;
  provider?: WhatsAppProvider;
  /** Collection invoice structure for the attached PDF. Automations omit this and keep the saved structure. */
  invoiceTemplateId?: string;
  /** Manual sends choose parent or member. Automations omit this and follow the parent switch. */
  destination?: "parent" | "member";
  expectedParentId?: string | null;
  /** Retry of a tax-return file sends that file only. */
  documentKind?: "invoice" | "tax_return";
  /** E.164 number used for this send instead of the saved contact. Nothing is saved by it. */
  phoneOverride?: string;
  /** Manual sends by a user who may generate invoices: a missing collection invoice is created before sending. */
  generateInvoiceAs?: InvoiceActor | null;
};

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function isUniqueViolation(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("23505") || text.toLowerCase().includes("duplicate");
}

function isMissingSchema(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("PGRST205") || text.includes("schema cache");
}

const OPEN_SCAN_LIMIT = 20_000;
const INVOICE_SEARCH_LIMIT = 500;
const BILLING_QUEUE_CACHE_MS = 15_000;
/** A queued row with no provider id can be claimed again after this lease. */
const QUEUED_LEASE_MS = 15 * 60 * 1000;

function abandonedQueue(row: { status?: string; providerMessageId?: unknown; createdAt?: unknown } | null | undefined): boolean {
  if (!row || row.status !== "queued" || String(row.providerMessageId ?? "").trim()) return false;
  const created = new Date(String(row.createdAt ?? "")).getTime();
  return Number.isFinite(created) && Date.now() - created >= QUEUED_LEASE_MS;
}

import { isMissingPricingSchemaError, type WebhookPricingMetadata } from "@/lib/whatsapp/pricing/usage-events";

type PendingReceipt = { status: string; error?: string; at: string; pricing?: WebhookPricingMetadata };
const pendingReceipts = new Map<string, PendingReceipt>();

export function clearPendingBillingReceipts(): void {
  pendingReceipts.clear();
}

type QueueScan = {
  rows: Candidate[];
  parties: string[];
  employees: string[];
  truncated: boolean;
  searchCapped: boolean;
  schemaReady: boolean;
  templates: BillingTemplateRecord[];
  hydrated: boolean;
};

type QueueRpcRow = {
  id?: unknown;
  referenceNo?: unknown;
  partyType?: unknown;
  partyName?: unknown;
  contactPhone?: unknown;
  doNotMessage?: unknown;
  invoiceDate?: unknown;
  dueDate?: unknown;
  amountTotal?: unknown;
  amountPaid?: unknown;
  status?: unknown;
  invoiceNo?: unknown;
  hasInvoice?: unknown;
  messageStatus?: unknown;
  sentAt?: unknown;
  parentId?: unknown;
};

type QueueRpcPayload = {
  truncated?: unknown;
  searchCapped?: unknown;
  parties?: unknown;
  employees?: unknown;
  rows?: unknown;
};

type QueuePageSummaryRow = QueueRpcRow & { hasInvoice?: unknown };

type QueuePageRpcPayload = QueueRpcPayload & {
  total?: unknown;
  summary?: unknown;
  summaryRows?: unknown;
  suggestion?: unknown;
  monthlyBridge?: unknown;
};

const billingQueueCache = new Map<string, { at: number; scan: QueueScan }>();
type BillingQueueAux = {
  at: number;
  templates?: Promise<{ templates: BillingTemplateRecord[]; schemaReady: boolean }>;
  monthlyBridge?: Promise<{ count: number; outstanding: number }>;
  facets?: Partial<Record<"open" | "monthly", { parties: string[]; employees: string[] }>>;
};
const billingQueueAuxCache = new Map<string, BillingQueueAux>();

function billingQueueCacheKey(tenantId: string, scope: "open" | "monthly", filters: BillingFilters) {
  const { page, ...rest } = filters;
  void page;
  return `${tenantId}\u0000${scope}\u0000${JSON.stringify(rest)}`;
}

/** Drops the short queue cache after a billing write. Omit the tenant to clear every company. */
export function clearBillingQueueCache(tenantId?: string) {
  if (!tenantId) {
    billingQueueCache.clear();
    billingQueueAuxCache.clear();
    return;
  }
  const prefix = `${tenantId}\u0000`;
  for (const key of billingQueueCache.keys()) {
    if (key.startsWith(prefix)) billingQueueCache.delete(key);
  }
  billingQueueAuxCache.delete(tenantId);
}

function billingQueueAux(tenantId: string): BillingQueueAux {
  const cached = billingQueueAuxCache.get(tenantId);
  if (cached && Date.now() - cached.at <= BILLING_QUEUE_CACHE_MS) return cached;
  const next: BillingQueueAux = { at: Date.now() };
  billingQueueAuxCache.set(tenantId, next);
  return next;
}

function readBillingQueueCache(key: string): QueueScan | null {
  const hit = billingQueueCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > BILLING_QUEUE_CACHE_MS) {
    billingQueueCache.delete(key);
    return null;
  }
  return hit.scan;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0)
    .sort((a, b) => a.localeCompare(b));
}

function dayText(value: unknown): string | null {
  if (value == null || value === "") return null;
  const text = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function isMissingQueueRpc(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return isMissingSchema(err)
    || text.includes("PGRST202")
    || text.includes("42883")
    || text.includes("billing_queue_candidates")
    || text.includes("billing_queue_page")
    || text.includes("service-role");
}

async function pageAll<T>(load: (from: number, to: number) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < OPEN_SCAN_LIMIT; from += 1000) {
    const rows = await load(from, from + 999);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

export function redactStoredError(value: string): string {
  return value
    .replace(/bearer\s+\S+/gi, "bearer [redacted]")
    .replace(/(access_token|token|password|secret)(["']?\s*[:=]\s*)\S+/gi, "$1$2[redacted]")
    .slice(0, 300);
}

async function writeAuditSafe(tenantId: string, entityId: string, action: string, payload: unknown) {
  try {
    await writeAudit(tenantId, entityId, action, payload);
  } catch {
    // A failed audit must not turn an accepted WhatsApp send into a retryable failure.
  }
}

async function writeAudit(tenantId: string, entityId: string, action: string, payload: unknown) {
  await db.auditEvent.create({
    data: {
      tenantId,
      entity: "WhatsAppBilling",
      entityId,
      action,
      payload: JSON.stringify(payload),
      createdAt: nowIso(),
    },
  });
}

function asNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function triggerLabel(trigger: SendInput["trigger"], actor: string, automationName?: string): string {
  if (trigger === "automation") return `Automation · ${automationName || "Rule"}`;
  if (trigger === "test") return `Test · ${actor || "User"}`;
  return `Manual · ${actor || "User"}`;
}

function toTemplateRecord(row: WhatsAppBillingTemplate): BillingTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    metaTemplateName: row.metaTemplateName,
    language: row.language,
    body: row.body,
    variableKeys: parseVariableKeys(row.variableKeys, row.body),
    paymentInstructions: row.paymentInstructions,
    isDefault: row.isDefault,
  };
}

const templateSeedInflight = new Map<string, Promise<void>>();

export async function ensureDefaultBillingTemplates(tenantId: string): Promise<void> {
  const inflight = templateSeedInflight.get(tenantId);
  if (inflight) return inflight;
  const job = seedDefaultBillingTemplates(tenantId).finally(() => {
    if (templateSeedInflight.get(tenantId) === job) templateSeedInflight.delete(tenantId);
  });
  templateSeedInflight.set(tenantId, job);
  return job;
}

async function seedDefaultBillingTemplates(tenantId: string): Promise<void> {
  const existing = await db.whatsAppBillingTemplate.findMany({ where: { tenantId }, take: 20 });
  const now = nowIso();
  // Companies that already have notices only get the templates added since (Invoice PDF).
  const defaults = existing.length
    ? DEFAULT_BILLING_TEMPLATES.filter((template) => template.name === BILLING_INVOICE_PDF_NAME)
    : DEFAULT_BILLING_TEMPLATES;
  if (existing.some((row) => row.name.trim().toLowerCase() === BILLING_INVOICE_PDF_NAME.toLowerCase())) return;
  for (const template of defaults) {
    const already = await db.whatsAppBillingTemplate.findMany({
      where: { tenantId, name: template.name },
      take: 1,
    });
    if (already.length) continue;
    try {
      await db.whatsAppBillingTemplate.create({
        data: {
          tenantId,
          name: template.name,
          metaTemplateName: template.metaTemplateName,
          language: "en",
          body: template.body,
          variableKeys: JSON.stringify(template.variableKeys),
          paymentInstructions: template.paymentInstructions,
          isDefault: template.name === "Friendly reminder",
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
}

function outboundTemplateName(noticeType: string): string {
  if (noticeType === BILLING_INVOICE_PDF_NAME) return getWhatsAppTemplateName("document_pdf");
  return getWhatsAppTemplateName(
    noticeType === BILLING_FIRST_NOTICE_NAME ? "party_document_first_notice" : "party_document",
  );
}

const INVOICE_PDF_CYCLE_SUFFIX = ":invoice-pdf";

/** The invoice PDF and a reminder are different messages, so one does not block the other in a cycle. */
function cycleKeyForNotice(cycleKey: string, noticeType: string): string {
  if (!cycleKey || noticeType !== BILLING_INVOICE_PDF_NAME || cycleKey.endsWith(INVOICE_PDF_CYCLE_SUFFIX)) {
    return cycleKey;
  }
  return `${cycleKey}${INVOICE_PDF_CYCLE_SUFFIX}`;
}

/** Rename stored Final notice rows and point legacy Meta names at the template each notice sends. */
async function normalizeBillingTemplates(rows: WhatsAppBillingTemplate[]): Promise<void> {
  const legacy = new Set<string>(LEGACY_BILLING_META_TEMPLATES);
  const names = new Set(rows.map((row) => row.name.trim().toLowerCase()));
  const now = nowIso();
  for (const row of rows) {
    const rename = row.name.trim().toLowerCase() === "final notice";
    if (rename && names.has(BILLING_FIRST_NOTICE_NAME.toLowerCase())) continue;
    const nextName = rename ? BILLING_FIRST_NOTICE_NAME : row.name;
    const firstNotice = nextName.trim().toLowerCase() === BILLING_FIRST_NOTICE_NAME.toLowerCase();
    const nextMeta = firstNotice
      ? getWhatsAppTemplateName("party_document_first_notice")
      : legacy.has(row.metaTemplateName)
        ? BILLING_PARTY_TEMPLATE_NAME
        : row.metaTemplateName;
    const metaNeedsFix = firstNotice ? row.metaTemplateName !== nextMeta : legacy.has(row.metaTemplateName);
    if (!rename && !metaNeedsFix) continue;
    try {
      await db.whatsAppBillingTemplate.update({
        where: { id: row.id },
        data: { name: nextName, metaTemplateName: nextMeta, updatedAt: now },
      });
      row.name = nextName;
      row.metaTemplateName = nextMeta;
      row.updatedAt = now;
      if (rename) names.add(BILLING_FIRST_NOTICE_NAME.toLowerCase());
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
}

/** Shown when a notice is not granted to the company. Its template cannot be sent. */
const NOT_ENABLED_MESSAGE = "This message is not enabled for this company.";

async function preparedNotice(template: WhatsAppBillingTemplate): Promise<string | null> {
  await normalizeBillingTemplates([template]);
  return billingNoticeType(template.name);
}

async function loadApprovedMetaBody(
  tenantId: string,
  templateName: string,
  fallbackBody: string,
): Promise<{ templateName: string; body: string }> {
  const fallback = { templateName, body: fallbackBody };
  try {
    const account = await resolveCompanyWhatsAppSendingAccount(tenantId);
    if (account.status !== "ready") return fallback;
    const definition =
      account.source === "own" && account.wabaId
        ? await getMetaMessageTemplateDefinitionForWaba({
            templateName,
            wabaId: account.wabaId,
            accessToken: account.accessToken,
          })
        : await getMetaMessageTemplateDefinition(templateName);
    const body = definition?.bodyText.trim();
    return body ? { templateName, body } : fallback;
  } catch {
    return fallback;
  }
}

/** Body text Meta approved for erp_party_document on the account this company sends from. */
export async function loadBillingApprovedTemplate(tenantId: string): Promise<{ templateName: string; body: string }> {
  return loadApprovedMetaBody(tenantId, getWhatsAppTemplateName("party_document"), WHATSAPP_PARTY_DOCUMENT_BODY);
}

/** Body text Meta approved for erp_party_document_first_notice. Falls back to the local copy. */
export async function loadBillingFirstNoticeTemplate(tenantId: string): Promise<{ templateName: string; body: string }> {
  return loadApprovedMetaBody(
    tenantId,
    getWhatsAppTemplateName("party_document_first_notice"),
    WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
  );
}

/** Body text Meta approved for erp_document_pdf, including the template footer. */
export async function loadBillingDocumentPdfTemplate(tenantId: string): Promise<{ templateName: string; body: string }> {
  return loadApprovedMetaBody(tenantId, getWhatsAppTemplateName("document_pdf"), documentPdfTemplatePreviewBody());
}

export async function listBillingTemplateRecords(tenantId: string): Promise<BillingTemplateRecord[]> {
  await ensureDefaultBillingTemplates(tenantId);
  const rows = await db.whatsAppBillingTemplate.findMany({
    where: { tenantId },
    orderBy: { createdAt: "asc" },
  });
  await normalizeBillingTemplates(rows);
  return rows.map(toTemplateRecord).sort((left, right) => compareBillingNotices(left.name, right.name));
}

async function companyName(tenantId: string): Promise<string> {
  const company = await resolveCompanyForTenant(tenantId);
  return company?.name?.trim() || "us";
}

const RECEIVABLE_COLUMNS =
  "id,tenantId,referenceNo,partyType,partyName,contactPhone,doNotMessage,invoiceDate,dueDate,amountTotal,amountPaid,status,deletedAt,parentId";

function isOpenReceivable(row: Receivable): boolean {
  if (row.deletedAt) return false;
  if (CLOSED.has(row.status)) return false;
  return outstandingOf({ amountTotal: asNumber(row.amountTotal), amountPaid: asNumber(row.amountPaid) }) > 0.005;
}

function containsTerm(value: string): string {
  return value.replace(/[%_\\]/g, "").trim().slice(0, 80);
}

function isMissingCadenceColumn(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("42703") || text.toLowerCase().includes("cadence");
}

async function scanReceivablePages(
  where: Record<string, unknown>,
  select: string,
): Promise<{ rows: Receivable[]; truncated: boolean }> {
  const scoped = where as NonNullable<NonNullable<Parameters<typeof db.receivable.count>[0]>["where"]>;
  const total = await db.receivable.count({ where: scoped });
  const capped = Math.min(total, OPEN_SCAN_LIMIT);
  // A full 20,000-row page is the ceiling the queue already reports as truncated.
  const truncated = total >= OPEN_SCAN_LIMIT;
  if (capped <= 0) return { rows: [], truncated };
  const pageCount = Math.ceil(capped / 1000);
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, index) => {
      const from = index * 1000;
      return db.receivable.findMany({
        where: scoped,
        select,
        range: { from, to: Math.min(from + 1000, capped) - 1 },
      });
    }),
  );
  return { rows: pages.flat(), truncated };
}

async function monthlyReceivables(tenantId: string): Promise<{ rows: Receivable[]; truncated: boolean; schemaReady: boolean }> {
  try {
    const scanned = await scanReceivablePages(
      { tenantId, deletedAt: null, cadence: "monthly" },
      `${RECEIVABLE_COLUMNS},cadence`,
    );
    return {
      rows: scanned.rows.filter((row) => !row.deletedAt && row.cadence === "monthly"),
      truncated: scanned.truncated,
      schemaReady: true,
    };
  } catch (err) {
    if (isMissingCadenceColumn(err)) return { rows: [], truncated: false, schemaReady: false };
    throw err;
  }
}

async function scanOpenReceivables(
  tenantId: string,
  extra: Record<string, unknown>,
): Promise<{ rows: Receivable[]; truncated: boolean }> {
  const scanned = await scanReceivablePages(
    { tenantId, deletedAt: null, status: { notIn: ["paid", "written_off"] }, ...extra },
    RECEIVABLE_COLUMNS,
  );
  return { rows: scanned.rows.filter(isOpenReceivable), truncated: scanned.truncated };
}

/** Pending cash is one-off receivables. Monthly rows stay on the Monthly tab only. */
async function openReceivables(tenantId: string): Promise<{ rows: Receivable[]; truncated: boolean }> {
  try {
    return await scanOpenReceivables(tenantId, { cadence: { not: "monthly" } });
  } catch (err) {
    if (!isMissingCadenceColumn(err)) throw err;
    return scanOpenReceivables(tenantId, {});
  }
}

/** Latest usable collection invoice for a receivable: its number and the document name the message uses for it. */
type InvoiceRef = { invoiceNo: string; documentLabel: string };

async function invoiceNoByReceivable(tenantId: string, ids: string[]): Promise<Map<string, InvoiceRef>> {
  const map = new Map<string, InvoiceRef>();
  const sourceLabels = await sourceBillLabels(tenantId, ids);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
  const pages = await Promise.all(chunks.map((chunk) =>
    db.collectionInvoice.findMany({
      where: { tenantId, receivableId: { in: chunk }, status: { not: "void" } },
      select: "receivableId,invoiceNo,type,createdAt,mergedIntoId,status",
      orderBy: { createdAt: "desc" },
      range: { from: 0, to: 999 },
    }),
  ));
  for (const invoices of pages) {
    for (const invoice of invoices) {
      if (!invoice.receivableId || invoice.status !== "final" || invoice.mergedIntoId || map.has(invoice.receivableId)) continue;
      map.set(invoice.receivableId, { invoiceNo: invoice.invoiceNo, documentLabel: sourceLabels.get(invoice.receivableId) ?? billingInvoiceLabel(invoice.type) });
    }
  }
  return map;
}

async function latestMessageByReceivable(
  tenantId: string,
  ids: string[],
): Promise<Map<string, WhatsAppBillingMessage>> {
  const map = new Map<string, WhatsAppBillingMessage>();
  try {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
    const pages = await Promise.all(chunks.map((chunk) =>
      db.whatsAppBillingMessage.findMany({
        where: { tenantId, receivableId: { in: chunk } },
        select: "receivableId,status,sentAt,createdAt,documentKind",
        orderBy: { createdAt: "desc" },
        range: { from: 0, to: 999 },
      }),
    ));
    for (const messages of pages) {
    for (const message of messages) {
      if (!message.receivableId || message.documentKind === "tax_return") continue;
      if (!map.has(message.receivableId)) map.set(message.receivableId, message);
    }
    }
  } catch (err) {
    if (!isMissingSchema(err)) throw err;
  }
  return map;
}

function deliveryStatus(message: Pick<WhatsAppBillingMessage, "status"> | undefined): WhatsAppDeliveryStatus {
  if (!message) return "not_sent";
  if (
    message.status === "queued" ||
    message.status === "sent" ||
    message.status === "delivered" ||
    message.status === "read" ||
    message.status === "failed"
  ) {
    return message.status;
  }
  return "not_sent";
}

type Candidate = BillingRow;

function toCandidate(
  row: Receivable,
  invoiceNo: string | undefined,
  message: WhatsAppBillingMessage | undefined,
): Candidate {
  const phone = billingPhone(row.contactPhone);
  const balance = outstandingOf({
    amountTotal: asNumber(row.amountTotal),
    amountPaid: asNumber(row.amountPaid),
  });
  const doNotMessage = row.doNotMessage === true;
  const phoneOk = phone.ok;
  const status = statusConfig(row.status);
  return {
    id: row.id,
    invoiceNo: invoiceNo || row.referenceNo,
    partyName: row.partyName,
    partyType: row.partyType,
    partyTypeLabel: partyTypeLabel(row.partyType),
    phone: row.contactPhone || "",
    phoneOk,
    phoneProblem: phone.ok ? null : phone.reason,
    doNotMessage,
    // A missing or invalid number does not block selection: the composer collects it before sending.
    // A row without a collection invoice stays selectable: sending generates it (see `willGenerate`).
    selectable: !doNotMessage && balance > 0.005 && !CLOSED.has(row.status),
    invoiceDate: row.invoiceDate,
    dueDate: row.dueDate,
    hasCollectionInvoice: Boolean(invoiceNo),
    amount: asNumber(row.amountTotal),
    paid: asNumber(row.amountPaid),
    balance,
    ageDays: billingAgeDays(row.dueDate, new Date(), TIME_ZONE),
    dueOffsetDays: billingDueOffsetDays(row.dueDate, new Date(), TIME_ZONE),
    receivableStatus: row.status,
    receivableStatusLabel: status.label,
    whatsappStatus: deliveryStatus(message),
    lastSentAt: message?.sentAt ?? null,
    parentId: row.parentId ?? null,
    parentName: "",
    parentPhoneOk: false,
  };
}

function matchesFilters(row: Candidate, filters: BillingFilters, now: Date, invoiceMatchIds?: ReadonlySet<string>): boolean {
  const bounds = periodBounds(filters.period, filters.from, filters.to, now, TIME_ZONE);
  if (bounds) {
    const field = filters.dateField === "invoice" ? row.invoiceDate : row.dueDate;
    if (!isoInRange(field, bounds.from, bounds.to)) return false;
  }
  if (filters.partyType && row.partyType !== filters.partyType) return false;
  if (filters.partyName && row.partyName !== filters.partyName) return false;
  if (filters.employeeName && (row.partyType !== "employee" || row.partyName !== filters.employeeName)) {
    return false;
  }
  if (filters.status && row.receivableStatus !== filters.status) return false;
  if (filters.overdueOnly && row.ageDays <= 0) return false;
  const q = filters.q.trim().toLowerCase();
  if (q) {
    const hay = `${row.invoiceNo} ${row.partyName} ${row.phone}`.toLowerCase();
    if (!hay.includes(q) && !invoiceMatchIds?.has(row.id)) return false;
  }
  return true;
}

function compareRows(a: Candidate, b: Candidate, filters: BillingFilters): number {
  const dir = filters.dir === "desc" ? -1 : 1;
  const text = (left: string, right: string) => left.localeCompare(right) * dir;
  const num = (left: number, right: number) => (left - right) * dir;
  switch (filters.sort) {
    case "partyName":
      return text(a.partyName, b.partyName);
    case "invoiceDate":
      return text(a.invoiceDate ?? "", b.invoiceDate ?? "");
    case "amount":
      return num(a.amount, b.amount);
    case "balance":
      return num(a.balance, b.balance);
    case "age":
      return num(a.ageDays, b.ageDays);
    case "lastSent":
      return text(a.lastSentAt ?? "", b.lastSentAt ?? "");
    case "invoiceNo":
      return text(a.invoiceNo, b.invoiceNo);
    default:
      return text(a.dueDate ?? "9999", b.dueDate ?? "9999");
  }
}

async function invoiceMatchIds(tenantId: string, q: string): Promise<{ ids: Set<string>; capped: boolean }> {
  const term = containsTerm(q);
  if (!term) return { ids: new Set(), capped: false };
  const invoices = await db.collectionInvoice.findMany({
    where: { tenantId, status: { not: "void" }, invoiceNo: { contains: term } },
    select: "receivableId,invoiceNo,mergedIntoId,status",
    take: INVOICE_SEARCH_LIMIT,
  });
  const ids = new Set<string>();
  for (const invoice of invoices) {
    if (!invoice.receivableId || invoice.mergedIntoId) continue;
    ids.add(invoice.receivableId);
  }
  return { ids, capped: invoices.length >= INVOICE_SEARCH_LIMIT };
}

async function openCandidates(tenantId: string): Promise<{ rows: Candidate[]; truncated: boolean }> {
  const open = await openReceivables(tenantId);
  return { rows: open.rows.map((row) => toCandidate(row, undefined, undefined)), truncated: open.truncated };
}

async function hydrateRows(tenantId: string, rows: Candidate[], fields: "all" | "invoice" = "all"): Promise<Candidate[]> {
  if (!rows.length) return rows;
  const ids = rows.map((row) => row.id);
  const [invoices, messages, sourceLabels] = await Promise.all([
    invoiceNoByReceivable(tenantId, ids),
    fields === "invoice" ? Promise.resolve(new Map<string, WhatsAppBillingMessage>()) : latestMessageByReceivable(tenantId, ids),
    sourceBillLabels(tenantId, ids),
  ]);
  return rows.map((row) => {
    const ref = invoices.get(row.id);
    const invoiceNo = ref?.invoiceNo;
    const message = fields === "invoice" ? undefined : messages.get(row.id);
    const hasCollectionInvoice = Boolean(invoiceNo);
    const open = row.receivableStatus !== "paid" && row.receivableStatus !== "written_off" && row.balance > 0.005;
    return {
      ...row,
      invoiceNo: invoiceNo || row.invoiceNo,
      // Rows without a generated invoice still show the bill they will be sent as (Sales invoice, Rental bill, ...).
      invoiceDocumentLabel: ref?.documentLabel ?? sourceLabels.get(row.id) ?? null,
      hasCollectionInvoice,
      selectable: open && !row.doNotMessage,
      whatsappStatus: fields === "invoice" ? row.whatsappStatus : deliveryStatus(message),
      lastSentAt: fields === "invoice" ? row.lastSentAt : message?.sentAt ?? null,
    };
  });
}

async function filterCandidates(
  tenantId: string,
  rows: Candidate[],
  filters: BillingFilters,
  now: Date,
): Promise<{ rows: Candidate[]; searchCapped: boolean }> {
  const match = filters.q.trim() ? await invoiceMatchIds(tenantId, filters.q) : undefined;
  return {
    rows: rows.filter((row) => matchesFilters(row, filters, now, match?.ids)),
    searchCapped: match?.capped ?? false,
  };
}

async function sortCandidates(
  tenantId: string,
  rows: Candidate[],
  filters: BillingFilters,
  hydrated = false,
): Promise<Candidate[]> {
  let prepared = rows;
  if (!hydrated && filters.sort === "lastSent") {
    const messages = await latestMessageByReceivable(tenantId, rows.map((row) => row.id));
    prepared = rows.map((row) => ({ ...row, lastSentAt: messages.get(row.id)?.sentAt ?? null }));
  } else if (!hydrated && filters.sort === "invoiceNo") {
    const invoices = await invoiceNoByReceivable(tenantId, rows.map((row) => row.id));
    prepared = rows.map((row) => {
      const ref = invoices.get(row.id);
      return ref ? { ...row, invoiceNo: ref.invoiceNo, invoiceDocumentLabel: ref.documentLabel, hasCollectionInvoice: true } : row;
    });
  }
  return [...prepared].sort((a, b) => compareRows(a, b, filters));
}

function audienceNames(rows: readonly Candidate[]) {
  return {
    parties: [...new Set(rows.map((row) => row.partyName).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    employees: [...new Set(rows.filter((row) => row.partyType === "employee").map((row) => row.partyName).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
  };
}

function toSelection(row: Candidate): BillingSelectionRow {
  return {
    id: row.id,
    phone: row.phone,
    invoiceNo: row.invoiceNo,
    partyName: row.partyName,
    partyType: row.partyType,
    amount: row.amount,
    balance: row.balance,
    dueDate: row.dueDate,
    invoiceDate: row.invoiceDate,
    hasCollectionInvoice: row.hasCollectionInvoice,
    invoiceDocumentLabel: row.invoiceDocumentLabel ?? null,
    ageDays: row.ageDays,
    selectable: true,
    parentId: row.parentId ?? null,
    parentName: row.parentName ?? "",
    parentPhoneOk: row.parentPhoneOk === true,
  };
}

function matchesSelectBy(row: Candidate, selectBy: BillingSelectBy): boolean {
  switch (selectBy.kind) {
    case "all":
      return true;
    case "partyType":
      return row.partyType === selectBy.partyType;
    case "party":
      return row.partyName === selectBy.partyName;
    case "age":
      return ageBucket(row.ageDays) === selectBy.bucket;
    case "amount":
      return amountBucket(row.balance) === selectBy.bucket;
  }
}

function candidateFromQueueRow(row: QueueRpcRow): Candidate {
  const receivable = {
    id: String(row.id ?? ""),
    referenceNo: String(row.referenceNo ?? ""),
    partyType: String(row.partyType ?? "company"),
    partyName: String(row.partyName ?? ""),
    contactPhone: String(row.contactPhone ?? ""),
    doNotMessage: row.doNotMessage === true,
    invoiceDate: dayText(row.invoiceDate),
    dueDate: dayText(row.dueDate),
    amountTotal: Number(row.amountTotal ?? 0),
    amountPaid: Number(row.amountPaid ?? 0),
    status: String(row.status ?? "pending"),
    deletedAt: null,
    parentId: row.parentId ? String(row.parentId) : null,
  } as Receivable;
  const message = row.messageStatus
    ? ({ status: String(row.messageStatus), sentAt: row.sentAt ? String(row.sentAt) : null } as WhatsAppBillingMessage)
    : undefined;
  const invoiceNo = row.invoiceNo ? String(row.invoiceNo) : undefined;
  const hasInvoice = row.hasInvoice === true || (row.hasInvoice !== false && Boolean(invoiceNo));
  return toCandidate(receivable, hasInvoice ? (invoiceNo ?? "has_invoice") : undefined, message);
}

function scanFromQueuePayload(payload: QueueRpcPayload, templates: { templates: BillingTemplateRecord[]; schemaReady: boolean }): QueueScan {
  const rows = Array.isArray(payload.rows) ? payload.rows.map((row) => candidateFromQueueRow(row as QueueRpcRow)) : [];
  return {
    rows,
    parties: stringList(payload.parties),
    employees: stringList(payload.employees),
    truncated: payload.truncated === true,
    searchCapped: payload.searchCapped === true,
    schemaReady: templates.schemaReady,
    templates: templates.templates,
    hydrated: true,
  };
}

async function loadQueueTemplates(tenantId: string): Promise<{ templates: BillingTemplateRecord[]; schemaReady: boolean }> {
  try {
    // The composer reads this list, so the Invoice PDF notice must exist before it is cached.
    await ensureDefaultBillingTemplates(tenantId);
    const rows = await db.whatsAppBillingTemplate.findMany({
      where: { tenantId },
      orderBy: { createdAt: "asc" },
    });
    await normalizeBillingTemplates(rows);
    return {
      templates: rows.map(toTemplateRecord).sort((left, right) => compareBillingNotices(left.name, right.name)),
      schemaReady: true,
    };
  } catch (err) {
    if (!isMissingSchema(err)) throw err;
    return { templates: [], schemaReady: false };
  }
}

function cachedQueueTemplates(tenantId: string) {
  const entry = billingQueueAux(tenantId);
  if (!entry.templates) {
    const job = loadQueueTemplates(tenantId).catch((err) => {
      if (entry.templates === job) entry.templates = undefined;
      throw err;
    });
    entry.templates = job;
  }
  return entry.templates;
}

async function readBillingQueueRpc(
  tenantId: string,
  scope: "open" | "monthly",
  filters: BillingFilters,
  now: Date,
): Promise<QueueRpcPayload | null> {
  const rpc = (db as { rpc?: (fn: string, args: Record<string, unknown>) => Promise<QueueRpcPayload> }).rpc;
  if (typeof rpc !== "function") return null;
  const bounds = periodBounds(filters.period, filters.from, filters.to, now, TIME_ZONE);
  try {
    return await rpc("billing_queue_candidates", {
      p_tenant_id: tenantId,
      p_scope: scope,
      p_filters: {
        partyType: filters.partyType,
        partyName: filters.partyName,
        employeeName: filters.employeeName,
        status: filters.status,
        overdueOnly: filters.overdueOnly,
        today: billingTodayIso(now, TIME_ZONE),
        dateField: filters.dateField,
        dateFrom: bounds?.from ?? "",
        dateTo: bounds?.to ?? "",
        q: filters.q.trim(),
        invoiceTerm: containsTerm(filters.q),
      },
    });
  } catch (err) {
    if (isMissingQueueRpc(err)) return null;
    throw err;
  }
}

async function readBillingQueuePageRpc(
  tenantId: string,
  scope: "open" | "monthly",
  filters: BillingFilters,
  now: Date,
  includeFacets: boolean,
): Promise<QueuePageRpcPayload | null> {
  const rpc = (db as { rpc?: (fn: string, args: Record<string, unknown>) => Promise<QueuePageRpcPayload> }).rpc;
  if (typeof rpc !== "function") return null;
  const bounds = periodBounds(filters.period, filters.from, filters.to, now, TIME_ZONE);
  try {
    return await rpc("billing_queue_page", {
      p_tenant_id: tenantId,
      p_scope: scope,
      p_filters: {
        partyType: filters.partyType,
        partyName: filters.partyName,
        employeeName: filters.employeeName,
        status: filters.status,
        overdueOnly: filters.overdueOnly,
        today: billingTodayIso(now, TIME_ZONE),
        dateField: filters.dateField,
        dateFrom: bounds?.from ?? "",
        dateTo: bounds?.to ?? "",
        q: filters.q.trim(),
        invoiceTerm: containsTerm(filters.q),
        sort: filters.sort,
        dir: filters.dir,
        page: filters.page,
        pageSize: filters.pageSize,
        includeFacets,
      },
    });
  } catch (err) {
    if (isMissingQueueRpc(err)) return null;
    throw err;
  }
}

async function readBillingQueueFuzzyPageRpc(
  tenantId: string,
  scope: "open" | "monthly",
  filters: BillingFilters,
  now: Date,
): Promise<QueuePageRpcPayload | null> {
  const rpc = (db as { rpc?: (fn: string, args: Record<string, unknown>) => Promise<QueuePageRpcPayload> }).rpc;
  const query = filters.q.trim();
  if (typeof rpc !== "function" || query.length < 3) return null;
  const bounds = periodBounds(filters.period, filters.from, filters.to, now, TIME_ZONE);
  try {
    return await rpc("billing_queue_fuzzy_page", {
      p_tenant_id: tenantId,
      p_scope: scope,
      p_filters: {
        partyType: filters.partyType,
        partyName: filters.partyName,
        employeeName: filters.employeeName,
        status: filters.status,
        overdueOnly: filters.overdueOnly,
        today: billingTodayIso(now, TIME_ZONE),
        dateField: filters.dateField,
        dateFrom: bounds?.from ?? "",
        dateTo: bounds?.to ?? "",
        q: query,
        sort: filters.sort,
        dir: filters.dir,
        page: filters.page,
        pageSize: filters.pageSize,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/PGRST202|42883|schema cache/i.test(message)) return null;
    throw err;
  }
}

function withFuzzySearchAssist(
  listed: BillingListResult,
  payload: QueuePageRpcPayload | null,
  query: string,
): BillingListResult | null {
  const suggestedQuery = typeof payload?.suggestion === "string" ? payload.suggestion.trim() : "";
  if (!payload || listed.total <= 0 || !suggestedQuery) return null;
  return {
    ...listed,
    rows: listed.rows.map((row) => ({ ...row, selectable: false })),
    searchAssist: {
      originalQuery: query.trim(),
      suggestedQuery,
      matchCount: listed.total,
    },
  };
}

async function scanBillingQueue(
  tenantId: string,
  filters: BillingFilters,
  scope: "open" | "monthly",
  templates: { templates: BillingTemplateRecord[]; schemaReady: boolean },
): Promise<QueueScan> {
  const monthlyScan = scope === "monthly" ? await monthlyReceivables(tenantId) : null;
  const openScan = monthlyScan
    ? { rows: monthlyScan.rows.map((row) => toCandidate(row, undefined, undefined)), truncated: monthlyScan.truncated }
    : await openCandidates(tenantId);
  const filteredResult = await filterCandidates(tenantId, openScan.rows, filters, new Date());
  const names = audienceNames(openScan.rows);
  return {
    rows: filteredResult.rows,
    parties: names.parties,
    employees: names.employees,
    truncated: openScan.truncated,
    searchCapped: filteredResult.searchCapped,
    schemaReady: templates.schemaReady && monthlyScan?.schemaReady !== false,
    templates: templates.templates,
    hydrated: false,
  };
}

async function loadQueueScan(
  tenantId: string,
  filters: BillingFilters,
  scope: "open" | "monthly",
): Promise<QueueScan> {
  const key = billingQueueCacheKey(tenantId, scope, filters);
  const cached = readBillingQueueCache(key);
  if (cached) return cached;
  const now = new Date();
  const [remote, templates] = await Promise.all([
    readBillingQueueRpc(tenantId, scope, filters, now),
    cachedQueueTemplates(tenantId),
  ]);
  if (remote) {
    const scan = scanFromQueuePayload(remote, templates);
    billingQueueCache.set(key, { at: Date.now(), scan });
    return scan;
  }
  return scanBillingQueue(tenantId, filters, scope, templates);
}

function billingListFromScan(scan: QueueScan, filters: BillingFilters, scope: "open" | "monthly", rows: Candidate[]): BillingListResult {
  const summaryRows = scope === "monthly"
    ? rows.filter((row) => row.receivableStatus !== "paid" && row.receivableStatus !== "written_off")
    : rows;
  const start = (filters.page - 1) * filters.pageSize;
  return {
    summary: summarizeBillingRows(summaryRows),
    rows: rows.slice(start, start + filters.pageSize),
    total: rows.length,
    page: filters.page,
    pageSize: filters.pageSize,
    parties: scan.parties,
    employees: scan.employees,
    templates: scan.templates,
    schemaReady: scan.schemaReady,
    truncated: scan.truncated,
    searchCapped: scan.searchCapped,
  };
}

function candidateFromQueueSummary(row: QueuePageSummaryRow): Candidate {
  return candidateFromQueueRow({
    ...row,
    invoiceNo: row.hasInvoice === true ? "has_invoice" : "",
  });
}

function billingListFromPage(
  payload: QueuePageRpcPayload,
  filters: BillingFilters,
  scope: "open" | "monthly",
  templates: { templates: BillingTemplateRecord[]; schemaReady: boolean },
  cachedFacets?: { parties: string[]; employees: string[] },
): BillingListResult {
  const summaries = Array.isArray(payload.summaryRows)
    ? (payload.summaryRows as QueuePageSummaryRow[]).map(candidateFromQueueSummary)
    : [];
  const summaryRows = scope === "monthly"
    ? summaries.filter((row) => row.receivableStatus !== "paid" && row.receivableStatus !== "written_off")
    : summaries;
  const rows = Array.isArray(payload.rows)
    ? (payload.rows as QueueRpcRow[]).map(candidateFromQueueRow)
    : [];
  const summaryValue = payload.summary && typeof payload.summary === "object"
    ? payload.summary as Record<string, unknown>
    : null;
  const summary = summaryValue
    && [summaryValue.outstanding, summaryValue.readyCount, summaryValue.overdueCount, summaryValue.blockedCount]
      .every((value) => Number.isFinite(Number(value)))
    ? {
        outstanding: Number(summaryValue.outstanding),
        readyCount: Math.max(0, Math.trunc(Number(summaryValue.readyCount))),
        overdueCount: Math.max(0, Math.trunc(Number(summaryValue.overdueCount))),
        blockedCount: Math.max(0, Math.trunc(Number(summaryValue.blockedCount))),
      }
    : summarizeBillingRows(summaryRows);
  const total = Number(payload.total);
  return {
    summary,
    rows,
    total: Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : summaries.length,
    page: filters.page,
    pageSize: filters.pageSize,
    parties: Array.isArray(payload.parties) && payload.parties.length
      ? stringList(payload.parties)
      : cachedFacets?.parties ?? stringList(payload.parties),
    employees: Array.isArray(payload.employees) && payload.employees.length
      ? stringList(payload.employees)
      : cachedFacets?.employees ?? stringList(payload.employees),
    templates: templates.templates,
    schemaReady: templates.schemaReady,
    truncated: payload.truncated === true,
    searchCapped: payload.searchCapped === true,
  };
}

export async function listBillingAudienceNames(tenantId: string) {
  return audienceNames((await openCandidates(tenantId)).rows);
}

function parseMonthlyBridge(raw: unknown): { count: number; outstanding: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { count?: unknown; outstanding?: unknown };
  const count = Number(obj.count);
  const outstanding = Number(obj.outstanding);
  if (!Number.isFinite(count) || !Number.isFinite(outstanding)) return null;
  return { count: Math.max(0, Math.trunc(count)), outstanding: Math.max(0, outstanding) };
}

async function openMonthlyBridge(tenantId: string): Promise<{ count: number; outstanding: number }> {
  const scan = await monthlyReceivables(tenantId);
  let count = 0;
  let outstanding = 0;
  for (const row of scan.rows) {
    if (!isOpenReceivable(row)) continue;
    count += 1;
    outstanding += outstandingOf({ amountTotal: asNumber(row.amountTotal), amountPaid: asNumber(row.amountPaid) });
  }
  return { count, outstanding };
}

function cachedOpenMonthlyBridge(tenantId: string) {
  const entry = billingQueueAux(tenantId);
  if (!entry.monthlyBridge) {
    const job = openMonthlyBridge(tenantId).catch((err) => {
      if (entry.monthlyBridge === job) entry.monthlyBridge = undefined;
      throw err;
    });
    entry.monthlyBridge = job;
  }
  return entry.monthlyBridge;
}

/** Marks rows that come from Recurring Invoicing so the queue can label them. */
async function stampRecurring(tenantId: string, result: BillingListResult): Promise<BillingListResult> {
  const targetRows = result.allRows ?? result.rows;
  const ids = [...new Set(targetRows.map((row) => row.id))];
  if (!ids.length) return result;
  try {
    const recurring = new Set<string>();
    const CHUNK = 200;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const found = await db.receivable.findMany({
        where: { tenantId, id: { in: ids.slice(i, i + CHUNK) } },
        select: "id,source,recurringPlanId",
      });
      for (const row of found) {
        if (row.source === "recurring" || row.recurringPlanId) recurring.add(row.id);
      }
    }
    if (!recurring.size) return result;
    const held = await awaitingFbrByReceivable([...recurring]);
    const mapRow = (row: BillingRow): BillingRow => {
      if (!recurring.has(row.id)) return row;
      const gate = held.get(row.id);
      return gate ? { ...row, recurring: true, awaitingFbr: gate.reason, selectable: false } : { ...row, recurring: true };
    };
    return {
      ...result,
      rows: result.rows.map(mapRow),
      ...(result.allRows ? { allRows: result.allRows.map(mapRow) } : {}),
    };
  } catch {
    return result; // The label is cosmetic; never fail the queue for it.
  }
}

export async function listBillingWorkspace(
  tenantId: string,
  rawFilters: Partial<BillingFilters> | null,
  scope: "open" | "monthly" = "open",
): Promise<BillingListResult> {
  return stampRecurring(tenantId, await listBillingWorkspaceRows(tenantId, rawFilters, scope));
}

async function listBillingWorkspaceRows(
  tenantId: string,
  rawFilters: Partial<BillingFilters> | null,
  scope: "open" | "monthly" = "open",
): Promise<BillingListResult> {
  const filters = sanitizeBillingFilters(rawFilters);
  assertBillingCustomRange(filters);
  const aux = billingQueueAux(tenantId);
  const cachedFacets = aux.facets?.[scope];
  const wantClientRows = filters.q.trim() === "";
  const rpcFilters = wantClientRows ? { ...filters, page: 1, pageSize: 100 } : filters;
  const now = new Date();
  const [pagePayload, templates] = await Promise.all([
    readBillingQueuePageRpc(tenantId, scope, rpcFilters, now, !cachedFacets),
    cachedQueueTemplates(tenantId),
  ]);
  if (pagePayload) {
    const receivedFacets = {
      parties: stringList(pagePayload.parties),
      employees: stringList(pagePayload.employees),
    };
    if (!cachedFacets) aux.facets = { ...aux.facets, [scope]: receivedFacets };
    let listed = billingListFromPage(pagePayload, rpcFilters, scope, templates, cachedFacets ?? receivedFacets);
    let allRows: BillingRow[] | undefined;

    if (wantClientRows && listed.total > 0 && listed.total <= CLIENT_BILLING_SEARCH_MAX_ROWS) {
      const totalPages = Math.ceil(listed.total / 100);
      if (totalPages <= 1) {
        allRows = listed.rows;
      } else {
        const extraPayloads = await Promise.all(
          Array.from({ length: totalPages - 1 }, (_, idx) =>
            readBillingQueuePageRpc(tenantId, scope, { ...rpcFilters, page: idx + 2, pageSize: 100 }, now, false),
          ),
        );
        const collected = [...listed.rows];
        for (const extra of extraPayloads) {
          if (extra) {
            const parsed = billingListFromPage(extra, rpcFilters, scope, templates, cachedFacets ?? receivedFacets);
            collected.push(...parsed.rows);
          }
        }
        allRows = collected;
      }
      const start = (filters.page - 1) * filters.pageSize;
      listed = {
        ...listed,
        rows: allRows.slice(start, start + filters.pageSize),
        page: filters.page,
        pageSize: filters.pageSize,
      };
    } else if (wantClientRows && listed.total > CLIENT_BILLING_SEARCH_MAX_ROWS) {
      // Queue exceeds client-side cap: if user asked for a non-first page or smaller pageSize, slice or re-read.
      if (filters.page === 1) {
        listed = { ...listed, rows: listed.rows.slice(0, filters.pageSize), page: 1, pageSize: filters.pageSize };
      } else {
        const exactPayload = await readBillingQueuePageRpc(tenantId, scope, filters, now, false);
        if (exactPayload) {
          listed = billingListFromPage(exactPayload, filters, scope, templates, cachedFacets ?? receivedFacets);
        }
      }
    } else if (wantClientRows) {
      listed = { ...listed, page: filters.page, pageSize: filters.pageSize };
    }

    if (!listed.total && filters.q.trim().length >= 3) {
      const fuzzyPayload = await readBillingQueueFuzzyPageRpc(tenantId, scope, filters, now);
      if (fuzzyPayload) {
        const fuzzyListed = billingListFromPage(fuzzyPayload, filters, scope, templates, cachedFacets ?? receivedFacets);
        listed = withFuzzySearchAssist(fuzzyListed, fuzzyPayload, filters.q) ?? listed;
      }
    }
    const inlineBridge = scope === "open" ? parseMonthlyBridge(pagePayload.monthlyBridge) : null;
    const parentSource = allRows ?? listed.rows;
    const [parents, monthlyBridge] = await Promise.all([
      loadParentsById(tenantId, parentSource.map((row) => row.parentId)),
      scope !== "open"
        ? Promise.resolve(undefined)
        : inlineBridge
          ? Promise.resolve(inlineBridge)
          : cachedOpenMonthlyBridge(tenantId),
    ]);
    const rows = listed.rows.map((row) => stampParent(row, parents));
    const stampedAllRows = allRows ? allRows.map((row) => stampParent(row, parents)) : undefined;
    const withParents: BillingListResult = { ...listed, rows, ...(stampedAllRows ? { allRows: stampedAllRows } : {}) };
    if (scope !== "open") return withParents;
    return { ...withParents, monthlyBridge };
  }
  const [scan, monthlyBridge] = await Promise.all([
    loadQueueScan(tenantId, filters, scope),
    scope === "open" ? cachedOpenMonthlyBridge(tenantId) : Promise.resolve(undefined),
  ]);
  const sorted = await sortCandidates(tenantId, scan.rows, filters, scan.hydrated);
  const stamped = scan.hydrated ? sorted : await hydrateRows(tenantId, sorted, "invoice");
  const page = scan.hydrated ? stamped : await hydratePage(tenantId, stamped, filters);
  const listed = billingListFromScan(scan, filters, scope, page);
  let result = listed;
  if (!listed.total && filters.q.trim().length >= 3) {
    const fuzzyPayload = await readBillingQueueFuzzyPageRpc(tenantId, scope, filters, new Date());
    if (fuzzyPayload) {
      const fuzzyListed = billingListFromPage(fuzzyPayload, filters, scope, templates, {
        parties: scan.parties,
        employees: scan.employees,
      });
      result = withFuzzySearchAssist(fuzzyListed, fuzzyPayload, filters.q) ?? listed;
    }
  }
  const parents = await loadParentsById(tenantId, result.rows.map((row) => row.parentId));
  const rows = result.rows.map((row) => stampParent(row, parents));
  const withParents = { ...result, rows };
  if (scope !== "open") return withParents;
  return { ...withParents, monthlyBridge };
}

async function hydratePage(tenantId: string, sorted: Candidate[], filters: BillingFilters): Promise<Candidate[]> {
  const start = (filters.page - 1) * filters.pageSize;
  const page = await hydrateRows(tenantId, sorted.slice(start, start + filters.pageSize));
  const next = sorted.slice();
  next.splice(start, page.length, ...page);
  return next;
}

export async function listBillingSelectionWindow(
  tenantId: string,
  rawFilters: Partial<BillingFilters> | null,
  selectBy: BillingSelectBy,
  scope: "open" | "monthly" = "open",
): Promise<{ rows: BillingSelectionRow[]; capped: boolean }> {
  const filters = sanitizeBillingFilters(rawFilters);
  assertBillingCustomRange(filters);
  const scan = await loadQueueScan(tenantId, filters, scope);
  const sorted = await sortCandidates(tenantId, scan.rows, filters, scan.hydrated);
  const stamped = scan.hydrated ? sorted : await hydrateRows(tenantId, sorted, "invoice");
  // Bulk selection only takes rows that can send as they are. Rows missing a number are picked one by one.
  const matched = stamped.filter((row) => row.selectable && row.phoneOk && matchesSelectBy(row, selectBy));
  const window = matched.slice(0, SELECTION_CAP);
  const hydrated = scan.hydrated ? window : await hydrateRows(tenantId, window, "invoice");
  const parents = await loadParentsById(tenantId, hydrated.map((row) => row.parentId));
  return { rows: hydrated.map((row) => stampParent(toSelection(row), parents)), capped: matched.length > SELECTION_CAP };
}

export async function moveBillingReceivablesToMonthly(tenantId: string, ids: string[]): Promise<{ moved: number }> {
  const uniqueIds = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  if (!uniqueIds.length) throw new Error("Select at least one invoice.");
  if (uniqueIds.length > BILLING_SELECTION_LIMIT) throw new Error("Select up to 1,000 invoices at a time.");
  const found: Receivable[] = [];
  try {
    for (let i = 0; i < uniqueIds.length; i += 200) {
      const chunk = uniqueIds.slice(i, i + 200);
      found.push(...await db.receivable.findMany({
        where: { tenantId, id: { in: chunk }, deletedAt: null },
        select: "id,cadence",
      }));
    }
  } catch (err) {
    if (isMissingCadenceColumn(err)) throw new Error("Monthly billing is not available on this database yet.");
    throw err;
  }
  if (!found.length) throw new Error("Invoice was not found.");
  const pending = found.filter((row) => row.cadence !== "monthly");
  const stamp = nowIso();
  const pendingIds = pending.map((row) => row.id);
  for (let i = 0; i < pendingIds.length; i += 200) {
    const chunk = pendingIds.slice(i, i + 200);
    await db.receivable.updateManyReturning({
      where: { tenantId, id: { in: chunk } },
      data: { cadence: "monthly", updatedAt: stamp },
    });
  }
  if (pending.length) {
    await writeAuditSafe(tenantId, pending[0]!.id, "move_to_monthly", { moved: pending.length });
    clearBillingQueueCache(tenantId);
  }
  return { moved: pending.length };
}

/** Board leave-Monthly. Same tenant-scoped cadence write as moving onto Monthly; does not send WhatsApp. */
export async function clearBillingReceivableMonthly(tenantId: string, id: string): Promise<{ changed: boolean }> {
  const trimmed = id.trim();
  if (!trimmed) throw new Error("Invoice was not found.");
  let row: Receivable | null = null;
  try {
    row = await db.receivable.findFirst({
      where: { tenantId, id: trimmed, deletedAt: null },
      select: "id,cadence",
    });
  } catch (err) {
    if (isMissingCadenceColumn(err)) throw new Error("Monthly billing is not available on this database yet.");
    throw err;
  }
  if (!row) throw new Error("Invoice was not found.");
  if (row.cadence !== "monthly") return { changed: false };
  await db.receivable.update({
    where: { id: row.id },
    data: { cadence: "once", updatedAt: nowIso() },
  });
  await writeAuditSafe(tenantId, row.id, "move_from_monthly", { cadence: "once" });
  clearBillingQueueCache(tenantId);
  return { changed: true };
}

export async function refreshBillingSelection(tenantId: string, ids: string[]): Promise<BillingSelectionRow[]> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length > BILLING_SELECTION_LIMIT) throw new Error("Select up to 1,000 invoices at a time.");
  if (!uniqueIds.length) return [];
  const rows: Receivable[] = [];
  for (let i = 0; i < uniqueIds.length; i += 200) {
    const chunk = uniqueIds.slice(i, i + 200);
    rows.push(...await db.receivable.findMany({
      where: { tenantId, id: { in: chunk } },
      select: RECEIVABLE_COLUMNS,
    }));
  }
  const openRows = rows.filter(isOpenReceivable).map((row) => toCandidate(row, undefined, undefined));
  const selected = (await hydrateRows(tenantId, openRows)).filter((row) => row.selectable).map(toSelection);
  const parents = await loadParentsById(tenantId, selected.map((row) => row.parentId));
  return selected.map((row) => stampParent(row, parents));
}

function dated(iso: string | null | undefined): string {
  const formatted = formatPartyDocumentDate(iso);
  return formatted === "—" ? PARTY_DOCUMENT_UNAVAILABLE : formatted;
}

function billingValues(args: {
  noticeType: string;
  partyName: string;
  documentLabel: string;
  documentNumber: string;
  documentDate: string | null;
  companyName: string;
  total: number;
  dueDate: string | null;
  balance: number;
}): PartyDocumentMessageValues {
  return {
    partyName: args.partyName,
    partyKind: "customer",
    noticeType: args.noticeType,
    documentLabel: args.documentLabel,
    documentNumber: args.documentNumber,
    documentDate: dated(args.documentDate),
    companyName: args.companyName,
    totalAmount: formatPartyDocumentMoney(args.total),
    dueDate: dated(args.dueDate),
    balanceAmount: formatPartyDocumentMoney(args.balance),
  };
}

const SAMPLE_TOTAL = 150_000;

function sampleBillingValues(companyName: string, noticeType: string): PartyDocumentMessageValues {
  return billingValues({
    noticeType,
    partyName: SAMPLE_BILLING_VARS.party_name,
    documentLabel: BILLING_COLLECTION_LABEL,
    documentNumber: SAMPLE_BILLING_VARS.invoice_no,
    documentDate: "2026-10-22",
    companyName,
    total: SAMPLE_TOTAL,
    dueDate: "2026-10-22",
    balance: SAMPLE_TOTAL,
  });
}

async function postSampleNotice(args: {
  tenantId: string;
  toE164: string;
  noticeType: string;
  companyName: string;
}) {
  const pdf = whatsappDocumentPdfFixtureBytes("Amekit Sales and Collect sample collection invoice");
  return sendWithBackoff(() =>
    sendBillingPartyDocument({
      tenantId: args.tenantId,
      toE164: args.toE164,
      pdf,
      filename: "RCV-2026-0001_sample.pdf",
      templateName: outboundTemplateName(args.noticeType),
      values: sampleBillingValues(args.companyName, args.noticeType),
    }),
  );
}

async function messageForCycle(tenantId: string, receivableId: string, cycleKey: string) {
  return db.whatsAppBillingMessage.findFirst({
    where: { tenantId, receivableId, cycleKey },
  });
}

async function persistProviderMessageId(messageId: string, providerMessageId: string): Promise<void> {
  await runUnscoped(() =>
    db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: { providerMessageId },
    }),
  );
  const pending = pendingReceipts.get(providerMessageId);
  if (!pending) return;
  pendingReceipts.delete(providerMessageId);
  await applyBillingStatusUpdate({
    providerMessageId,
    status: pending.status,
    error: pending.error,
    at: pending.at,
    ...(pending.pricing ? { pricing: pending.pricing } : {}),
  });
}

async function finalizeSuccessfulSend(
  messageId: string,
  providerMessageId: string,
  extra?: Record<string, unknown>,
): Promise<void> {
  await persistProviderMessageId(messageId, providerMessageId);
  const row = await db.whatsAppBillingMessage.findFirst({ where: { id: messageId } });
  const keepStatus = row?.status === "delivered" || row?.status === "read";
  const sentAt = row?.sentAt ?? nowIso();
  await runUnscoped(() =>
    db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: {
        ...(keepStatus ? {} : { status: "sent" }),
        providerMessageId,
        error: "",
        sentAt,
        ...extra,
      },
    }),
  );
}

/** Board sync: after a successful billing send, advance pending/invoiced → sent so the
 *  Collection Board reflects WhatsApp Billing activity. Same rule as dispatch.ts
 *  (advanceStatusAfterSend): never regress sent/in_process/paid/disputed. */
async function advanceBillingStatusAfterSend(tenantId: string, receivableId: string, knownStatus?: string): Promise<void> {
  // The send path already read the receivable moments ago. Only pending/invoiced rows move, so for any other
  // known status there is nothing to read or write.
  if (knownStatus && knownStatus !== "pending" && knownStatus !== "invoiced") return;
  const row = await db.receivable.findFirst({
    where: { tenantId, id: receivableId, deletedAt: null },
    select: "id,status",
  });
  if (!row) return;
  if (row.status !== "pending" && row.status !== "invoiced") return;
  await runUnscoped(() =>
    db.receivable.update({
      where: { id: row.id },
      data: { status: "sent", updatedAt: nowIso() },
    }),
  );
  await runUnscoped(() =>
    db.receivableStatusHistory.create({
      data: {
        tenantId,
        receivableId: row.id,
        fromStatus: row.status,
        toStatus: "sent",
        changedBy: "system",
        changedByName: "WhatsApp Billing",
        changedAt: nowIso(),
        reason: "Auto-advanced after WhatsApp billing send",
        via: "system",
      },
    }),
  );
  clearBillingQueueCache(tenantId);
}

export async function billingRemindTarget(tenantId: string, receivableId: string, now = new Date()): Promise<BillingRemindTarget> {
  const id = receivableId.trim();
  const row = id ? await db.receivable.findFirst({ where: { tenantId, id } }) : null;
  const tab = "pending" as const; // Monthly billing moved to Recurring Invoicing.
  if (!row || row.deletedAt) return { ok: false, tab, reason: "Invoice was not found." };
  const balance = outstandingOf({ amountTotal: asNumber(row.amountTotal), amountPaid: asNumber(row.amountPaid) });
  if (CLOSED.has(row.status) || balance <= 0.005) return { ok: false, tab, reason: "Nothing left to collect." };
  if (row.doNotMessage) return { ok: false, tab, reason: "This party opted out." };
  const invoices = await invoiceNoByReceivable(tenantId, [row.id]);
  const existing = await messageForCycle(tenantId, row.id, manualCycleKey(now));
  if (existing && !shouldEnqueueReminder(existing.status)) return { ok: false, tab, reason: "Already reminded today." };
  const [candidate] = await hydrateRows(tenantId, [toCandidate(row, invoices.get(row.id)?.invoiceNo, undefined)]);
  if (!candidate?.selectable) return { ok: false, tab, reason: "This invoice cannot be reminded right now." };
  const parents = await loadParentsById(tenantId, [candidate.parentId]);
  return { ok: true, tab, row: stampParent(toSelection(candidate), parents) };
}

function destinationMode(input: SendInput): CollectionDestinationMode {
  if (input.destination === "parent" || input.destination === "member") return input.destination;
  return input.trigger === "automation" ? "unattended" : "member";
}

async function loadDestinationParent(tenantId: string, parentId: string | null | undefined): Promise<DestinationParent | null> {
  if (!parentId || !db.collectionParent) return null;
  try {
    const row = await db.collectionParent.findFirst({ where: { tenantId, id: parentId } });
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      whatsappPhone: row.whatsappPhone ?? "",
      centralizedDelivery: row.centralizedDelivery === true,
    };
  } catch (err) {
    if (isMissingSchema(err)) return null;
    throw err;
  }
}

async function routingFor(input: SendInput, receivable: Receivable) {
  const override = input.phoneOverride?.trim() ?? "";
  const parent = await loadDestinationParent(input.tenantId, receivable.parentId);
  // One message has one destination, so the override replaces whichever number that destination uses.
  return resolveCollectionDestination({
    mode: destinationMode(input),
    memberName: receivable.partyName,
    memberPhone: override || receivable.contactPhone,
    parent: parent && override ? { ...parent, whatsappPhone: override } : parent,
    expectedParentId: input.expectedParentId,
  });
}

async function loadParentsById(tenantId: string, ids: readonly (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, DestinationParent>();
  if (!unique.length || !db.collectionParent) return map;
  try {
    const CHUNK = 200;
    for (let i = 0; i < unique.length; i += CHUNK) {
      const rows = await db.collectionParent.findMany({
        where: { tenantId, id: { in: unique.slice(i, i + CHUNK) } },
        select: "id,name,whatsappPhone,centralizedDelivery",
      });
      for (const row of rows) {
        map.set(row.id, {
          id: row.id,
          name: row.name,
          whatsappPhone: row.whatsappPhone ?? "",
          centralizedDelivery: row.centralizedDelivery === true,
        });
      }
    }
  } catch (err) {
    if (!isMissingSchema(err)) throw err;
  }
  return map;
}

function stampParent<T extends { parentId?: string | null }>(row: T, parents: Map<string, DestinationParent>): T & { parentName: string; parentPhoneOk: boolean } {
  const parent = row.parentId ? parents.get(row.parentId) : undefined;
  const phone = parent ? billingPhone(parent.whatsappPhone) : null;
  return { ...row, parentName: parent?.name ?? "", parentPhoneOk: phone?.ok === true };
}

async function collectionSendBlock(tenantId: string, receivableId: string): Promise<string | null> {
  const fresh = await db.receivable.findFirst({ where: { tenantId, id: receivableId } });
  if (!fresh || fresh.deletedAt) return "Invoice was not found.";
  if (CLOSED.has(fresh.status)) return "This invoice is closed.";
  const balance = outstandingOf({ amountTotal: asNumber(fresh.amountTotal), amountPaid: asNumber(fresh.amountPaid) });
  if (balance <= 0.005) return "Nothing left to collect.";
  if (fresh.doNotMessage) return "This party opted out.";
  return null;
}

/** The invoice for this cycle already went out. Send only the tax-return file that is still outstanding. */
async function sendTaxReturnAfterInvoice(args: {
  input: SendInput;
  receivable: Receivable;
  destination: { phone: string; partyName: string; parentId: string; parentName: string };
  invoiceNo: string;
  balance: number;
  company: string;
  templateId: string;
}): Promise<BillingSendResult> {
  const blocked = await collectionSendBlock(args.input.tenantId, args.receivable.id);
  if (blocked) return { status: "skipped", error: blocked };
  const fresh = await db.receivable.findFirst({ where: { tenantId: args.input.tenantId, id: args.receivable.id } });
  const route = fresh ? await routingFor(args.input, fresh) : { ok: false as const, error: "Invoice was not found." };
  if (!fresh || !route.ok) return { status: "skipped", error: route.ok ? "Invoice was not found." : route.error };
  const tax = await sendMemberTaxReturn({
    input: args.input,
    receivable: fresh,
    destination: route.destination,
    invoiceNo: args.invoiceNo,
    balance: outstandingOf({ amountTotal: asNumber(fresh.amountTotal), amountPaid: asNumber(fresh.amountPaid) }),
    company: args.company,
    templateId: args.templateId,
  });
  if (!tax) return { status: "skipped", error: "Already reminded in this cycle." };
  if (tax.status === "failed") return { status: "sent", error: `Tax return was not sent. ${tax.error ?? ""}`.trim() };
  if (tax.status === "skipped" && tax.error && tax.error !== "Already reminded in this cycle.") return tax;
  return tax.status === "sent" ? { status: "sent" } : { status: "skipped", error: "Already reminded in this cycle." };
}

async function sendMemberTaxReturn(args: {
  input: SendInput;
  receivable: Receivable;
  destination: { phone: string; partyName: string; parentId: string; parentName: string };
  invoiceNo: string;
  balance: number;
  company: string;
  templateId: string;
}): Promise<BillingSendResult | null> {
  if (!db.collectionTaxReturn) return null;
  let file: { fileData?: string } | null = null;
  try {
    file = await db.collectionTaxReturn.findFirst({
      where: { tenantId: args.input.tenantId, receivableId: args.receivable.id },
      select: "fileData,fileName",
    });
  } catch (err) {
    if (isMissingSchema(err)) return null;
    throw err;
  }
  if (!file?.fileData) return null;

  const blocked = await collectionSendBlock(args.input.tenantId, args.receivable.id);
  if (blocked) return { status: "skipped", error: blocked };

  const cycleKey = taxReturnCycleKey(args.input.cycleKey);
  const now = nowIso();
  const label = triggerLabel(args.input.trigger, args.input.triggeredBy, args.input.automationName);
  const queuedData = {
    status: "queued", error: "", phone: args.destination.phone, templateId: args.templateId,
    automationId: args.input.automationId ?? null, trigger: args.input.trigger, triggeredBy: label,
    partyName: args.receivable.partyName, invoiceNo: args.invoiceNo, balanceAmount: args.balance,
    parentId: args.destination.parentId, parentName: args.destination.parentName, documentKind: "tax_return",
  };
  const existing = await messageForCycle(args.input.tenantId, args.receivable.id, cycleKey);
  let messageId = existing?.id ?? "";
  if (existing && !shouldEnqueueReminder(existing.status) && !abandonedQueue(existing)) {
    return { status: "skipped", error: "Already reminded in this cycle." };
  }
  if (existing) {
    const claimed = await runUnscoped(() => db.whatsAppBillingMessage.updateManyReturning({
      where: { tenantId: args.input.tenantId, id: existing.id, status: existing.status },
      data: queuedData,
    }));
    if (!claimed.length) return { status: "skipped", error: "This reminder is already being processed." };
    messageId = existing.id;
  } else {
    try {
      const created = await db.whatsAppBillingMessage.create({
        data: {
          tenantId: args.input.tenantId,
          receivableId: args.receivable.id,
          phone: args.destination.phone,
          templateId: args.templateId,
          automationId: args.input.automationId ?? null,
          providerMessageId: "",
          status: "queued",
          error: "",
          cycleKey,
          trigger: args.input.trigger,
          triggeredBy: label,
          createdBy: args.input.createdBy,
          partyName: args.receivable.partyName,
          invoiceNo: args.invoiceNo,
          balanceAmount: args.balance,
          parentId: args.destination.parentId,
          parentName: args.destination.parentName,
          documentKind: "tax_return",
          sentAt: null,
          deliveredAt: null,
          readAt: null,
          createdAt: now,
        },
      });
      messageId = created.id;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      return { status: "skipped", error: "Already reminded in this cycle." };
    }
  }

  let pdf: Buffer;
  try {
    pdf = decodePdfBase64(file.fileData);
  } catch {
    await runUnscoped(() => db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: { status: "failed", error: "Tax return PDF could not be read." },
    }));
    return { status: "failed", error: "Tax return PDF could not be read." };
  }

  const blockedNow = await collectionSendBlock(args.input.tenantId, args.receivable.id);
  if (blockedNow) {
    await runUnscoped(() => db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: { status: "failed", error: redactStoredError(blockedNow) },
    }));
    return { status: "skipped", error: blockedNow };
  }

  const result = await sendWithBackoff(() => sendBillingPartyDocument({
    tenantId: args.input.tenantId,
    toE164: args.destination.phone,
    pdf,
    filename: taxReturnFileName(args.receivable.partyName),
    templateName: getWhatsAppTemplateName("party_document"),
    attachmentSource: {
      kind: "collection_tax_return",
      ref: { receivableId: args.receivable.id },
    },
    values: billingValues({
      noticeType: PARTY_DOCUMENT_NOTICE_TYPES.document,
      partyName: args.destination.partyName,
      documentLabel: taxReturnLabelForMember(args.receivable.partyName),
      documentNumber: args.invoiceNo,
      documentDate: args.receivable.invoiceDate,
      companyName: args.company,
      total: asNumber(args.receivable.amountTotal),
      dueDate: args.receivable.dueDate,
      balance: args.balance,
    }),
  }));
  if (result.ok) {
    await finalizeSuccessfulSend(messageId, result.providerMessageId);
    return { status: "sent" };
  }
  await runUnscoped(() => db.whatsAppBillingMessage.update({
    where: { id: messageId },
    data: { status: "failed", error: redactStoredError(result.error) },
  }));
  return { status: "failed", error: result.error };
}

type ReadySendingAccount = Extract<WhatsAppSendingAccount, { status: "ready" }>;

type BatchSendContext = {
  company: string;
  account?: ReadySendingAccount;
  template?: WhatsAppBillingTemplate | null;
  noticeType?: string | null;
  /** Whether the batch template's notice is granted to the company, decided once for the batch. */
  noticeGranted?: boolean;
  templateBody?: string;
  templatePlaceholderError?: string;
  invoiceTemplateId?: string;
  invoiceTemplateVerified?: boolean;
};

export async function sendBillingReminder(input: SendInput): Promise<BillingSendResult> {
  try {
    return await sendBillingReminderWork(input);
  } finally {
    clearBillingQueueCache(input.tenantId);
  }
}

/** Sends a small micro-batch sharing tenant, template, and Meta account context (concurrency 3). */
export async function sendBillingReminderBatch(inputs: SendInput[]): Promise<Array<{ receivableId: string; result: BillingSendResult }>> {
  if (!inputs.length) return [];
  const first = inputs[0]!;
  const tenantId = first.tenantId;
  const sameTemplate = inputs.every((item) => item.templateId === first.templateId);
  const sameInvoiceTemplate = inputs.every((item) => item.invoiceTemplateId === first.invoiceTemplateId);
  const dryRun = process.env.WHATSAPP_BILLING_DRY_RUN === "true";

  const [company, resolvedAccount, templateRow, invoiceTemplateOk] = await Promise.all([
    companyName(tenantId),
    dryRun ? Promise.resolve(null) : resolveCompanyWhatsAppSendingAccount(tenantId),
    sameTemplate
      ? db.whatsAppBillingTemplate.findFirst({ where: { tenantId, id: first.templateId } })
      : Promise.resolve(undefined),
    sameInvoiceTemplate && first.invoiceTemplateId
      ? collectionInvoiceTemplateSendable(tenantId, first.invoiceTemplateId)
      : Promise.resolve(false),
  ]);

  const readyAccount = resolvedAccount?.status === "ready" ? resolvedAccount : undefined;
  const noticeType = templateRow ? await preparedNotice(templateRow) : templateRow === null ? null : undefined;
  let templateBody: string | undefined;
  let templatePlaceholderError: string | undefined;
  if (!dryRun && noticeType) {
    const prepared = await resolveBillingTemplateSend({
      tenantId,
      templateName: outboundTemplateName(noticeType),
      account: readyAccount,
    });
    if (prepared.ok) templateBody = prepared.body;
    else if (prepared.code === "placeholder") templatePlaceholderError = prepared.error;
  }

  const noticeGranted = noticeType ? (await loadWhatsAppNoticeGrants(tenantId))[noticeType] === true : false;
  const batchContext: BatchSendContext = {
    company,
    account: readyAccount,
    ...(sameTemplate ? { template: templateRow, noticeType, noticeGranted, templateBody, templatePlaceholderError } : {}),
    ...(sameInvoiceTemplate && first.invoiceTemplateId
      ? { invoiceTemplateId: first.invoiceTemplateId, invoiceTemplateVerified: invoiceTemplateOk }
      : {}),
  };

  try {
    const indexed = inputs.map((item, idx) => ({ item, idx }));
    const results: Array<{ receivableId: string; result: BillingSendResult }> = new Array(inputs.length);
    await mapWithConcurrency(indexed, 3, async ({ item, idx }) => {
      try {
        const result = await sendBillingReminderWork(item, batchContext);
        results[idx] = { receivableId: item.receivableId, result };
      } catch (err) {
        results[idx] = {
          receivableId: item.receivableId,
          result: { status: "failed" as const, error: err instanceof Error ? err.message : "Could not send reminder." },
        };
      }
    });
    return results;
  } finally {
    clearBillingQueueCache(tenantId);
  }
}

async function sendBillingReminderWork(input: SendInput, batch?: BatchSendContext): Promise<BillingSendResult> {
  const receivable = await db.receivable.findFirst({
    where: { tenantId: input.tenantId, id: input.receivableId },
  });
  if (!receivable || receivable.deletedAt) return { status: "skipped", error: "Invoice was not found." };
  if (CLOSED.has(receivable.status)) return { status: "skipped", error: "This invoice is closed." };

  const balance = outstandingOf({
    amountTotal: asNumber(receivable.amountTotal),
    amountPaid: asNumber(receivable.amountPaid),
  });
  if (balance <= 0.005) return { status: "skipped", error: "Nothing left to collect." };
  if (receivable.doNotMessage) return { status: "skipped", error: "This party opted out." };
  const awaitingFbr = (await awaitingFbrByReceivable([receivable.id])).get(receivable.id);
  if (awaitingFbr) return { status: "skipped", error: `Awaiting FBR: ${awaitingFbr.reason}` };

  const [route, template, firstDocument, company] = await Promise.all([
    routingFor(input, receivable),
    batch && batch.template !== undefined
      ? Promise.resolve(batch.template)
      : db.whatsAppBillingTemplate.findFirst({
          where: { tenantId: input.tenantId, id: input.templateId },
        }),
    resolveBillingDocument(input.tenantId, receivable.id, receivable.referenceNo, receivable.partyName, { matchList: true }),
    batch?.company ? Promise.resolve(batch.company) : companyName(input.tenantId),
  ]);
  if (!route.ok) return { status: "skipped", error: route.error };
  const routed = route.destination;
  let document = firstDocument;
  if (!document.invoiceId && input.generateInvoiceAs && input.trigger === "manual") {
    // Generate-inside-send: create the invoice, then resolve the document again so the PDF and number are real.
    const ensured = await ensureCollectionInvoices({ actor: input.generateInvoiceAs, receivableIds: [receivable.id] });
    const failure = ensured.failures.get(receivable.id);
    if (failure) return { status: "skipped", error: failure };
    document = await resolveBillingDocument(input.tenantId, receivable.id, receivable.referenceNo, receivable.partyName, { matchList: true });
  }
  if (!document.invoiceId) {
    return { status: "skipped", error: "Generate the collection invoice on Pending Cash List first." };
  }
  if (!template) return { status: "failed", error: "Choose a message template." };
  const noticeType = batch && batch.noticeType !== undefined ? batch.noticeType : await preparedNotice(template);
  if (!noticeType) return { status: "failed", error: "This template is not one of the approved notices." };
  const granted = batch && batch.noticeGranted !== undefined ? batch.noticeGranted : (await loadWhatsAppNoticeGrants(input.tenantId))[noticeType] === true;
  if (!granted) return { status: "failed", error: NOT_ENABLED_MESSAGE };
  input = { ...input, cycleKey: cycleKeyForNotice(input.cycleKey, noticeType) };
  const invoiceNo = document.documentNumber;
  if (input.documentKind === "tax_return") {
    const taxOnly = await sendMemberTaxReturn({
      input, receivable, destination: routed, invoiceNo, balance, company, templateId: template.id,
    });
    return taxOnly ?? { status: "skipped", error: "Tax return PDF was not found." };
  }
  const now = nowIso();
  const label = triggerLabel(input.trigger, input.triggeredBy, input.automationName);
  const existing = await messageForCycle(input.tenantId, input.receivableId, input.cycleKey);
  const queuedData = {
    status: "queued", error: "", phone: routed.phone, templateId: template.id,
    automationId: input.automationId ?? null, trigger: input.trigger, triggeredBy: label,
    partyName: receivable.partyName, invoiceNo, balanceAmount: balance,
    parentId: routed.parentId, parentName: routed.parentName, documentKind: "invoice",
  };
  const claimFailed = async (id: string) => runUnscoped(() => db.whatsAppBillingMessage.updateManyReturning({
    where: { tenantId: input.tenantId, id, status: "failed" }, data: queuedData,
  }));

  let messageId = existing?.id ?? "";
  if (abandonedQueue(existing)) {
    const claimed = await runUnscoped(() => db.whatsAppBillingMessage.updateManyReturning({
      where: { tenantId: input.tenantId, id: existing!.id, status: "queued", providerMessageId: "" },
      data: queuedData,
    }));
    if (!claimed.length) return { status: "skipped", error: "This reminder is already being processed." };
    messageId = existing!.id;
  } else if (existing && !shouldEnqueueReminder(existing.status)) {
    return sendTaxReturnAfterInvoice({
      input, receivable, destination: routed, invoiceNo, balance, company, templateId: template.id,
    });
  } else if (existing) {
    if (!(await claimFailed(existing.id)).length) return { status: "skipped", error: "This reminder is already being processed." };
    messageId = existing.id;
  } else {
    try {
      const created = await db.whatsAppBillingMessage.create({
        data: {
          tenantId: input.tenantId,
          receivableId: input.receivableId,
          phone: routed.phone,
          templateId: template.id,
          automationId: input.automationId ?? null,
          providerMessageId: "",
          status: "queued",
          error: "",
          cycleKey: input.cycleKey,
          trigger: input.trigger,
          triggeredBy: label,
          createdBy: input.createdBy,
          partyName: receivable.partyName,
          invoiceNo,
          balanceAmount: balance,
          parentId: routed.parentId,
          parentName: routed.parentName,
          documentKind: "invoice",
          sentAt: null,
          deliveredAt: null,
          readAt: null,
          createdAt: now,
        },
      });
      messageId = created.id;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const raced = await messageForCycle(input.tenantId, input.receivableId, input.cycleKey);
      if (abandonedQueue(raced)) {
        const claimed = await runUnscoped(() => db.whatsAppBillingMessage.updateManyReturning({
          where: { tenantId: input.tenantId, id: raced!.id, status: "queued", providerMessageId: "" },
          data: queuedData,
        }));
        if (!claimed.length) return { status: "skipped", error: "This reminder is already being processed." };
        messageId = raced!.id;
      } else if (!raced || !shouldEnqueueReminder(raced.status)) {
        return sendTaxReturnAfterInvoice({
          input, receivable, destination: routed, invoiceNo, balance, company, templateId: template.id,
        });
      } else if (!(await claimFailed(raced.id)).length) {
        return { status: "skipped", error: "This reminder is already being processed." };
      } else {
        messageId = raced.id;
      }
    }
  }

  let templateBody: string | undefined = batch?.templateBody;
  if (process.env.WHATSAPP_BILLING_DRY_RUN !== "true") {
    if (batch?.templatePlaceholderError) {
      await runUnscoped(() =>
        db.whatsAppBillingMessage.update({
          where: { id: messageId },
          data: { status: "failed", error: redactStoredError(batch.templatePlaceholderError!) },
        }),
      );
      return { status: "failed", error: batch.templatePlaceholderError };
    }
    if (!templateBody) {
      const prepared = await resolveBillingTemplateSend({
        tenantId: input.tenantId,
        templateName: outboundTemplateName(noticeType),
        account: batch?.account,
      });
      if (!prepared.ok && prepared.code === "placeholder") {
        await runUnscoped(() =>
          db.whatsAppBillingMessage.update({
            where: { id: messageId },
            data: { status: "failed", error: redactStoredError(prepared.error) },
          }),
        );
        return { status: "failed", error: prepared.error };
      }
      if (prepared.ok) templateBody = prepared.body;
    }
  }

  const pdfStarted = Date.now();
  const pdf = await loadBillingDocumentPdf({
    document,
    tenantId: input.tenantId,
    receivableId: receivable.id,
    partyName: receivable.partyName,
    documentNumber: invoiceNo,
    documentDate: dated(receivable.invoiceDate),
    companyName: company,
    totalAmount: formatPartyDocumentMoney(asNumber(receivable.amountTotal)),
    dueDate: dated(receivable.dueDate),
    balanceAmount: formatPartyDocumentMoney(balance),
    invoiceTemplateId: input.invoiceTemplateId,
    templateVerified: Boolean(
      batch?.invoiceTemplateVerified && batch.invoiceTemplateId === input.invoiceTemplateId,
    ),
  });
  const pdfMs = Date.now() - pdfStarted;
  if (!pdf.ok) {
    await runUnscoped(() =>
      db.whatsAppBillingMessage.update({
        where: { id: messageId },
        data: { status: "failed", error: redactStoredError(pdf.error) },
      }),
    );
    return { status: "failed", error: pdf.error };
  }

  const fresh = await db.receivable.findFirst({ where: { tenantId: input.tenantId, id: input.receivableId } });
  const freshBalance = fresh
    ? outstandingOf({ amountTotal: asNumber(fresh.amountTotal), amountPaid: asNumber(fresh.amountPaid) })
    : 0;
  // Re-resolved after the PDF render on purpose: the parent's WhatsApp number can change while it renders.
  const freshRoute = fresh ? await routingFor(input, fresh) : { ok: false as const, error: "Invoice was not found." };
  const blocked = !fresh || fresh.deletedAt
    ? "Invoice was not found."
    : CLOSED.has(fresh.status)
      ? "This invoice is closed."
      : freshBalance <= 0.005
        ? "Nothing left to collect."
        : fresh.doNotMessage
          ? "This party opted out."
          : !freshRoute.ok
            ? freshRoute.error
            : "";
  if (blocked || !freshRoute.ok) {
    const error = blocked || "Phone number is not a valid mobile.";
    await runUnscoped(() => db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: { status: "failed", error: redactStoredError(error) },
    }));
    return { status: "skipped", error };
  }
  const destination = freshRoute.destination;
  if (destination.phone !== routed.phone || destination.parentId !== routed.parentId || destination.parentName !== routed.parentName) {
    await runUnscoped(() => db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: { phone: destination.phone, parentId: destination.parentId, parentName: destination.parentName },
    }));
  }

  const sendStarted = Date.now();
  const result = await sendWithBackoff(() =>
    sendBillingPartyDocument({
      tenantId: input.tenantId,
      toE164: destination.phone,
      pdf: pdf.content,
      filename: pdf.filename,
      templateName: outboundTemplateName(noticeType),
      templateBody,
      account: batch?.account,
      attachmentSource: {
        kind: "collection_invoice",
        ref: {
          collectionInvoiceId: pdf.collectionInvoiceId ?? document.invoiceId ?? undefined,
          receivableId: receivable.id,
          invoiceTemplateId: input.invoiceTemplateId || undefined,
          invoiceNo,
          partyName: receivable.partyName,
          cachePath: pdf.pdfCachePath,
        },
      },
      values: billingValues({
        noticeType,
        partyName: destination.partyName,
        documentLabel: destination.invoiceLabel ?? pdf.documentLabel,
        documentNumber: invoiceNo,
        documentDate: receivable.invoiceDate,
        companyName: company,
        total: asNumber(receivable.amountTotal),
        dueDate: receivable.dueDate,
        balance,
      }),
    }),
  );
  console.info(JSON.stringify({
    event: "whatsapp_billing_send",
    pdfMs,
    sendMs: Date.now() - sendStarted,
    pdfBytes: pdf.content.length,
    ok: result.ok,
  }));

  if (result.ok) {
    await finalizeSuccessfulSend(messageId, result.providerMessageId);
    await advanceBillingStatusAfterSend(input.tenantId, input.receivableId, fresh?.status);
    const tax = await sendMemberTaxReturn({
      input, receivable: fresh, destination, invoiceNo, balance: freshBalance, company, templateId: template.id,
    });
    if (tax?.status === "failed" || (tax?.status === "skipped" && tax.error && tax.error !== "Already reminded in this cycle.")) {
      return { status: "sent", error: `Tax return was not sent. ${tax.error ?? ""}`.trim() };
    }
  } else {
    await runUnscoped(() =>
      db.whatsAppBillingMessage.update({
        where: { id: messageId },
        data: { status: "failed", error: redactStoredError(result.error) },
      }),
    );
  }

  await writeAuditSafe(input.tenantId, input.receivableId, input.trigger === "automation" ? "automation_send" : "send", {
    invoiceNo,
    templateId: template.id,
    status: result.ok ? "sent" : "failed",
    trigger: input.trigger,
    actor: input.triggeredBy,
    automationId: input.automationId ?? null,
  });

  return result.ok ? { status: "sent" } : { status: "failed", error: result.error };
}

export async function previewBillingBody(
  tenantId: string,
  receivableId: string,
  templateId: string,
  invoiceTemplateId?: string,
  destination?: "parent" | "member",
  expectedParentId?: string | null,
): Promise<BillingPreview> {
  if (invoiceTemplateId && !(await collectionInvoiceTemplateSendable(tenantId, invoiceTemplateId))) {
    throw new Error("Choose an invoice template.");
  }
  const template = await db.whatsAppBillingTemplate.findFirst({
    where: { tenantId, id: templateId },
  });
  if (!template) throw new Error("Choose a message template.");
  const noticeType = await preparedNotice(template);
  if (!noticeType) throw new Error("This template is not one of the approved notices.");
  const receivable = await db.receivable.findFirst({ where: { tenantId, id: receivableId } });
  if (!receivable) throw new Error("Invoice was not found.");
  const document = await resolveBillingDocument(tenantId, receivableId, receivable.referenceNo, receivable.partyName);
  const company = await companyName(tenantId);
  const approved = noticeType === BILLING_FIRST_NOTICE_NAME
    ? await loadBillingFirstNoticeTemplate(tenantId)
    : noticeType === BILLING_INVOICE_PDF_NAME
      ? await loadBillingDocumentPdfTemplate(tenantId)
      : await loadBillingApprovedTemplate(tenantId);
  const route = await routingFor({
    tenantId,
    receivableId,
    templateId,
    cycleKey: "",
    trigger: "manual",
    triggeredBy: "",
    createdBy: null,
    destination,
    expectedParentId,
  }, receivable);
  if (destination === "parent" && !route.ok) throw new Error(route.error);
  const values = partyDocumentMessageParams(billingValues({
      noticeType,
      partyName: route.ok ? route.destination.partyName : receivable.partyName,
      documentLabel: route.ok && route.destination.invoiceLabel ? route.destination.invoiceLabel : document.documentLabel,
      documentNumber: document.documentNumber,
      documentDate: receivable.invoiceDate,
      companyName: company,
      total: asNumber(receivable.amountTotal),
      dueDate: receivable.dueDate,
      balance: outstandingOf(receivable),
    }));
  const body = fillApprovedBillingBody(approved.body, {
    party_name: values.party, notice_type: values.notice, document_label: values.label,
    document_number: values.number, document_date: values.date, company_name: values.company,
    total_amount: values.total, due_date: values.due, balance_amount: values.balance,
  });
  return { body, countNote: approved.templateName, documentFileName: document.filename, documentLabel: document.documentLabel };
}

export async function updateBillingContact(
  tenantId: string,
  receivableId: string,
  phone: string,
  doNotMessage: boolean,
  actor: string,
): Promise<void> {
  const receivable = await db.receivable.findFirst({ where: { tenantId, id: receivableId } });
  if (!receivable || receivable.deletedAt) throw new Error("Invoice was not found.");
  const trimmed = phone.trim();
  let stored = "";
  if (trimmed) {
    const parsed = billingPhone(trimmed);
    if (!parsed.ok) throw new Error(INVALID_MOBILE_MESSAGE);
    stored = parsed.e164;
  } else if (!doNotMessage) {
    throw new Error(INVALID_MOBILE_MESSAGE);
  }
  await db.receivable.update({
    where: { id: receivableId },
    data: { contactPhone: stored, doNotMessage, updatedAt: nowIso() },
  });
  await writeAudit(tenantId, receivableId, "update_phone", {
    doNotMessage,
    actor,
    phoneUpdated: Boolean(stored),
  });
  clearBillingQueueCache(tenantId);
}

export async function sendBillingTestMessage(input: {
  tenantId: string;
  templateId: string;
  phone: string;
  actor: string;
  createdBy: string | null;
}): Promise<BillingSendResult> {
  const parsed = billingPhone(input.phone);
  if (!parsed.ok) return { status: "failed", error: INVALID_MOBILE_MESSAGE };
  const template = await db.whatsAppBillingTemplate.findFirst({
    where: { tenantId: input.tenantId, id: input.templateId },
  });
  if (!template) return { status: "failed", error: "Choose a message template." };
  const noticeType = await preparedNotice(template);
  if (!noticeType) return { status: "failed", error: "This template is not one of the approved notices." };
  if ((await loadWhatsAppNoticeGrants(input.tenantId))[noticeType] !== true) return { status: "failed", error: NOT_ENABLED_MESSAGE };
  const company = await companyName(input.tenantId);
  const created = await db.whatsAppBillingMessage.create({
    data: {
      tenantId: input.tenantId,
      receivableId: null,
      phone: parsed.e164,
      templateId: template.id,
      automationId: null,
      providerMessageId: "",
      status: "queued",
      error: "",
      cycleKey: `test:${crypto.randomUUID()}`,
      trigger: "test",
      triggeredBy: triggerLabel("test", input.actor),
      createdBy: input.createdBy,
      partyName: "Test",
      invoiceNo: "TEST",
      balanceAmount: 0,
      sentAt: null,
      deliveredAt: null,
      readAt: null,
      createdAt: nowIso(),
    },
  });
  const result = await postSampleNotice({
    tenantId: input.tenantId,
    toE164: parsed.e164,
    noticeType,
    companyName: company,
  });
  if (result.ok) {
    await finalizeSuccessfulSend(created.id, result.providerMessageId);
  } else {
    await db.whatsAppBillingMessage.update({
      where: { id: created.id },
      data: { status: "failed", error: redactStoredError(result.error) },
    });
  }
  await writeAudit(input.tenantId, created.id, "test_send", {
    templateId: template.id,
    status: result.ok ? "sent" : "failed",
    actor: input.actor,
  });
  clearBillingQueueCache(input.tenantId);
  return result.ok ? { status: "sent" } : { status: "failed", error: result.error };
}

function cleanKeys(keys: string[]): BillingPlaceholder[] {
  return parseVariableKeys(JSON.stringify(keys), "");
}

export async function saveBillingTemplateRecord(
  tenantId: string,
  input: {
    id?: string;
    name: string;
    metaTemplateName: string;
    language: string;
    body: string;
    variableKeys: string[];
    paymentInstructions: string;
    isDefault: boolean;
  },
): Promise<void> {
  const name = input.name.trim();
  const metaTemplateName = input.metaTemplateName.trim();
  const language = input.language.trim() || "en";
  const body = input.body.trim();
  const paymentInstructions = input.paymentInstructions.trim().slice(0, 500);
  if (name.length < 1 || name.length > 80) throw new Error("Enter a template name.");
  if (!/^[a-z0-9_]+$/.test(metaTemplateName)) {
    throw new Error("Meta template name must use lowercase letters, numbers, and underscores.");
  }
  if (!/^[a-z]{2}([_][A-Za-z]{2})?$/.test(language)) throw new Error("Enter a language code such as en.");
  if (body.length < 1 || body.length > 2000) throw new Error("Enter the message body.");
  const variableKeys = cleanKeys(input.variableKeys);
  const keys = variableKeys.length ? variableKeys : parseVariableKeys("[]", body);
  const now = nowIso();
  if (input.isDefault) {
    const current = await db.whatsAppBillingTemplate.findMany({ where: { tenantId, isDefault: true } });
    for (const row of current) {
      if (row.id === input.id) continue;
      await db.whatsAppBillingTemplate.update({ where: { id: row.id }, data: { isDefault: false, updatedAt: now } });
    }
  }
  const data = {
    name,
    metaTemplateName,
    language,
    body,
    variableKeys: JSON.stringify(keys),
    paymentInstructions,
    isDefault: input.isDefault,
    updatedAt: now,
  };
  if (input.id) {
    const existing = await db.whatsAppBillingTemplate.findFirst({ where: { tenantId, id: input.id } });
    if (!existing) throw new Error("Template was not found.");
    await db.whatsAppBillingTemplate.update({ where: { id: input.id }, data });
    clearBillingQueueCache(tenantId);
    return;
  }
  await db.whatsAppBillingTemplate.create({
    data: { ...data, tenantId, createdAt: now },
  });
  clearBillingQueueCache(tenantId);
}

export async function deleteBillingTemplateRecord(tenantId: string, id: string): Promise<void> {
  const used = await db.whatsAppBillingAutomation.findFirst({ where: { tenantId, templateId: id } });
  if (used) throw new Error("This template is used by an automation. Delete that rule first.");
  const existing = await db.whatsAppBillingTemplate.findFirst({ where: { tenantId, id } });
  if (!existing) throw new Error("Template was not found.");
  await db.whatsAppBillingTemplate.deleteMany({ where: { id } });
  clearBillingQueueCache(tenantId);
}

function parseIdList(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length < 80).slice(0, 500);
  } catch {
    return [];
  }
}

function toAutomationRecord(row: WhatsAppBillingAutomation): BillingAutomationRecord {
  let filters = defaultBillingFilters();
  try {
    filters = sanitizeBillingFilters(JSON.parse(row.filtersJson) as Partial<BillingFilters>);
  } catch {
    filters = defaultBillingFilters();
  }
  const frequency: BillingFrequency =
    row.frequency === "monthly" || row.frequency === "quarterly" ? row.frequency : "weekly";
  return {
    id: row.id,
    name: row.name,
    frequency,
    weekday: row.weekday ?? 1,
    dayOfMonth: row.dayOfMonth ?? 1,
    timeOfDay: row.timeOfDay,
    timezone: row.timezone || TIME_ZONE,
    audience: row.audience === "selected" ? "selected" : "filters",
    receivableIds: parseIdList(row.receivableIds),
    filters,
    templateId: row.templateId,
    isActive: row.isActive,
    lastRunAt: row.lastRunAt,
    nextRunAt: row.nextRunAt,
  };
}

export async function listBillingAutomations(tenantId: string): Promise<BillingAutomationRecord[]> {
  const rows = await db.whatsAppBillingAutomation.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toAutomationRecord);
}

function scheduleFrom(input: {
  frequency: string;
  weekday: number;
  dayOfMonth: number;
  timeOfDay: string;
  timezone: string;
}): BillingSchedule {
  if (input.frequency !== "weekly" && input.frequency !== "monthly" && input.frequency !== "quarterly") {
    throw new Error("Choose weekly, monthly, or quarterly.");
  }
  if (!parseTimeOfDay(input.timeOfDay)) throw new Error("Enter a time as HH:mm.");
  if (!isValidTimeZone(input.timezone)) throw new Error("Enter a valid timezone.");
  const weekday = Math.floor(Number(input.weekday));
  const dayOfMonth = Math.floor(Number(input.dayOfMonth));
  if (input.frequency === "weekly" && (weekday < 0 || weekday > 6)) throw new Error("Choose a weekday.");
  if (input.frequency !== "weekly" && (dayOfMonth < 1 || dayOfMonth > 28)) {
    throw new Error("Choose a day from 1 to 28.");
  }
  return {
    frequency: input.frequency,
    weekday,
    dayOfMonth,
    timeOfDay: input.timeOfDay,
    timeZone: input.timezone,
  };
}

export async function saveBillingAutomationRecord(
  tenantId: string,
  createdBy: string | null,
  actor: string,
  input: {
    id?: string;
    name: string;
    frequency: string;
    weekday: number;
    dayOfMonth: number;
    timeOfDay: string;
    timezone: string;
    audience: string;
    receivableIds: string[];
    filters: Partial<BillingFilters>;
    templateId: string;
    isActive: boolean;
  },
): Promise<void> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) throw new Error("Enter a name for this automation.");
  const schedule = scheduleFrom(input);
  const audience = input.audience === "selected" ? "selected" : "filters";
  const template = await db.whatsAppBillingTemplate.findFirst({
    where: { tenantId, id: input.templateId },
  });
  if (!template) throw new Error("Choose a message template.");
  if (!(await preparedNotice(template))) {
    throw new Error("This template is not one of the approved notices.");
  }
  const receivableIds = [...new Set((input.receivableIds ?? [])
    .filter((id) => typeof id === "string" && id.length > 0 && id.length < 80))];
  if (audience === "selected" && receivableIds.length > BILLING_AUTOMATION_LIMIT) {
    throw new Error("A fixed audience supports up to 500 invoices. Reduce the selection or use dynamic filters.");
  }
  if (audience === "selected" && receivableIds.length === 0) {
    throw new Error("Select at least one invoice, or match filters instead.");
  }
  const rawFiltersJson = JSON.stringify(input.filters ?? {});
  if (rawFiltersJson.length > 8000) throw new Error("These filters are too large to save.");
  const filters = sanitizeBillingFilters(input.filters);
  assertBillingCustomRange(filters);
  const filtersJson = JSON.stringify(filters);
  if (filtersJson.length > 8000) throw new Error("These filters are too large to save.");
  const now = nowIso();
  const existing = input.id
    ? await db.whatsAppBillingAutomation.findFirst({ where: { tenantId, id: input.id } })
    : null;
  if (input.id && !existing) throw new Error("Automation was not found.");
  const sameSchedule = existing && existing.frequency === schedule.frequency &&
    existing.timeOfDay.slice(0, 5) === schedule.timeOfDay && existing.timezone === schedule.timeZone &&
    (schedule.frequency === "weekly" ? existing.weekday === schedule.weekday : existing.dayOfMonth === schedule.dayOfMonth);
  const next = sameSchedule && existing.nextRunAt ? existing.nextRunAt : nextRunAt(schedule, new Date()).toISOString();
  const data = {
    name,
    frequency: schedule.frequency,
    weekday: schedule.weekday,
    dayOfMonth: schedule.dayOfMonth,
    timeOfDay: schedule.timeOfDay,
    timezone: schedule.timeZone,
    audience,
    receivableIds: JSON.stringify(receivableIds),
    filtersJson,
    templateId: template.id,
    isActive: input.isActive === true,
    nextRunAt: next,
    updatedAt: now,
  };
  if (input.id) {
    await db.whatsAppBillingAutomation.update({ where: { id: input.id }, data });
  } else {
    const created = await db.whatsAppBillingAutomation.create({
      data: { ...data, tenantId, lastRunAt: null, createdBy, createdAt: now },
    });
    input.id = created.id;
  }
  await writeAudit(tenantId, input.id || name, "schedule", {
    name,
    frequency: schedule.frequency,
    audience,
    active: input.isActive === true,
    actor,
    templateId: template.id,
  });
}

export async function setBillingAutomationActive(tenantId: string, id: string, isActive: boolean, actor: string) {
  const existing = await db.whatsAppBillingAutomation.findFirst({ where: { tenantId, id } });
  if (!existing) throw new Error("Automation was not found.");
  await db.whatsAppBillingAutomation.update({ where: { id }, data: { isActive, updatedAt: nowIso() } });
  await writeAudit(tenantId, id, "toggle_schedule", { actor, isActive });
}

export async function deleteBillingAutomationRecord(tenantId: string, id: string, actor: string): Promise<void> {
  const existing = await db.whatsAppBillingAutomation.findFirst({ where: { tenantId, id } });
  if (!existing) throw new Error("Automation was not found.");
  await db.whatsAppBillingAutomation.deleteMany({ where: { id } });
  await writeAudit(tenantId, id, "delete_schedule", { name: existing.name, actor });
}

async function audienceIds(tenantId: string, automation: BillingAutomationRecord): Promise<{ ids: string[]; truncated: boolean }> {
  // Automations run without a composer to collect numbers, so they only take rows with a valid number.
  if (automation.audience === "selected") {
    const selected = await refreshBillingSelection(tenantId, automation.receivableIds);
    return { ids: selected.filter((row) => row.hasCollectionInvoice && billingPhone(row.phone).ok).map((row) => row.id), truncated: false };
  }
  const now = new Date();
  const openScan = await openCandidates(tenantId);
  const hydrated = await hydrateRows(tenantId, openScan.rows, "invoice");
  const filtered = await filterCandidates(tenantId, hydrated, automation.filters, now);
  // Unattended runs never create invoices, so they only take rows that already have one.
  return { ids: filtered.rows.filter((row) => row.selectable && row.phoneOk && row.hasCollectionInvoice).map((row) => row.id), truncated: openScan.truncated };
}

async function executeAutomation(
  row: WhatsAppBillingAutomation,
  actor: string,
  createdBy: string | null,
): Promise<{ sent: number; failed: number; skipped: number; incomplete: boolean }> {
  const automation = toAutomationRecord(row);
  const audience = await audienceIds(row.tenantId, automation);
  const ids = audience.ids;
  const cycleKey = automationCycleKey(row.id, automation.frequency, new Date(), automation.timezone);
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const attempted = await pageAll<WhatsAppBillingMessage>((from, to) => db.whatsAppBillingMessage.findMany({
    where: { tenantId: row.tenantId, automationId: row.id, cycleKey }, range: { from, to },
  }));
  const attemptedIds = new Set(attempted.map((message) => message.receivableId));
  const taxAttempts = await pageAll<WhatsAppBillingMessage>((from, to) => db.whatsAppBillingMessage.findMany({
    where: { tenantId: row.tenantId, automationId: row.id, cycleKey: taxReturnCycleKey(cycleKey) },
    range: { from, to },
  }));
  const taxFailedIds = new Set(taxAttempts.filter((message) => message.status === "failed").map((message) => message.receivableId));
  // A failed invoice attempt stays complete so later invoices are not starved.
  // A failed tax-return file stays eligible without sending the invoice again.
  const pendingIds = [
    ...ids.filter((id) => !attemptedIds.has(id)),
    ...ids.filter((id) => attemptedIds.has(id) && taxFailedIds.has(id)),
  ];
  const incomplete = pendingIds.length > AUTOMATION_BATCH;
  let processed = 0;
  const startedActive = Boolean(row.isActive);
  for (const receivableId of pendingIds.slice(0, AUTOMATION_BATCH)) {
    const live = await db.whatsAppBillingAutomation.findFirst({ where: { tenantId: row.tenantId, id: row.id } });
    if (!live || (startedActive && !live.isActive)) break;
    processed += 1;
    const result = await sendBillingReminder({
      tenantId: row.tenantId,
      receivableId,
      templateId: automation.templateId,
      cycleKey,
      trigger: "automation",
      automationId: row.id,
      automationName: automation.name,
      triggeredBy: actor,
      createdBy,
    });
    if (result.status === "sent") sent += 1;
    else if (result.status === "failed") failed += 1;
    else skipped += 1;
    if (processed < pendingIds.length && processed < AUTOMATION_BATCH) await sleep(BILLING_SEND_GAP_MS);
  }
  const fresh = await db.whatsAppBillingAutomation.findFirst({ where: { tenantId: row.tenantId, id: row.id } });
  const scheduleHeld = fresh
    && fresh.frequency === row.frequency
    && fresh.weekday === row.weekday
    && fresh.dayOfMonth === row.dayOfMonth
    && fresh.timeOfDay === row.timeOfDay
    && fresh.timezone === row.timezone
    && fresh.nextRunAt === row.nextRunAt;
  if (fresh && !incomplete && scheduleHeld) {
    const schedule: BillingSchedule = {
      frequency: automation.frequency,
      weekday: automation.weekday,
      dayOfMonth: automation.dayOfMonth,
      timeOfDay: automation.timeOfDay,
      timeZone: automation.timezone,
    };
    await runUnscoped(() =>
      db.whatsAppBillingAutomation.update({
        where: { id: row.id },
        data: {
          lastRunAt: nowIso(),
          nextRunAt: nextRunAt(schedule, new Date(Date.now() + 1000)).toISOString(),
          updatedAt: nowIso(),
        },
      }),
    );
  } else if (fresh && !incomplete) {
    await runUnscoped(() => db.whatsAppBillingAutomation.update({
      where: { id: row.id }, data: { lastRunAt: nowIso(), updatedAt: nowIso() },
    }));
  } else if (fresh && scheduleHeld && (!row.nextRunAt || new Date(row.nextRunAt).getTime() > Date.now())) {
    // A manual run may finish only part of the audience. Keep the rule due
    // so Run now can continue. A schedule saved during the run is left alone.
    await runUnscoped(() => db.whatsAppBillingAutomation.update({
      where: { id: row.id }, data: { nextRunAt: nowIso(), updatedAt: nowIso() },
    }));
  }
  await writeAudit(row.tenantId, row.id, "automation_run", {
    name: automation.name,
    sent,
    failed,
    skipped,
    incomplete,
    audienceTruncated: audience.truncated,
    actor,
  });
  return { sent, failed, skipped, incomplete };
}

export async function runBillingAutomationNow(
  tenantId: string,
  id: string,
  actor: string,
  createdBy: string | null,
): Promise<{ sent: number; failed: number; skipped: number; incomplete: boolean }> {
  const row = await db.whatsAppBillingAutomation.findFirst({ where: { tenantId, id } });
  if (!row) throw new Error("Automation was not found.");
  const result = await executeAutomation(row, actor, createdBy);
  return result;
}

export async function runDueBillingAutomations(now = new Date()): Promise<{
  ran: number;
  sent: number;
  failed: number;
  skipped: number;
}> {
  const rows = await runUnscoped(() =>
    db.whatsAppBillingAutomation.findMany({ where: { isActive: true } }),
  );
  let ran = 0;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const row of rows) {
    if (row.nextRunAt && new Date(row.nextRunAt).getTime() > now.getTime()) continue;
    try {
      const result = await executeAutomation(row, "Scheduler", null);
      ran += 1;
      sent += result.sent;
      failed += result.failed;
      skipped += result.skipped;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : "Automation failed.";
      await writeAudit(row.tenantId, row.id, "automation_run_error", { message: message.slice(0, 300) });
    }
  }
  return { ran, sent, failed, skipped };
}

function karachiDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = zonedParts(date, TIME_ZONE);
  return isoDate(parts.y, parts.m, parts.d);
}

function karachiDayStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return zonedLocalToUtc(y, m, d, 0, 0, TIME_ZONE).toISOString();
}

function karachiDayEnd(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const next = addCalendarDays(y, m, d, 1);
  return new Date(zonedLocalToUtc(next.y, next.m, next.d, 0, 0, TIME_ZONE).getTime() - 1).toISOString();
}

function logSearch(q: string): { columns: string[]; term: string } | undefined {
  const term = q.replace(/[%_\\,()"*.]/g, " ").replace(/\s+/g, " ").trim();
  if (!term) return undefined;
  return { columns: ["partyName", "invoiceNo", "phone"], term };
}

const LOG_SCOPED_CAP = 5_000;
const LOG_WEEK_DAYS = 7;
const LOG_SOURCES = new Set(["manual", "automation", "test"]);
const LOG_STATUSES = ["queued", "sent", "delivered", "read", "failed", "unreachable"] as const;
/** Meta error 131026 in a stored failure: the recipient is not on WhatsApp, so retrying cannot help. */
const UNREACHABLE_MARK = "131026";
const ACCEPTED_STATUSES = new Set(["sent", "delivered", "read"]);
const THANKS_KEY = "__thanks";
const UNKNOWN_KEY = "__unknown";

export type BillingLogFilterInput = {
  from?: string;
  to?: string;
  status?: string;
  q?: string;
  templateId?: string;
  source?: string;
};

type LogSearch = { columns: string[]; term: string };

type LogWhere = {
  tenantId: string;
  status?: string;
  error?: { contains?: string; notContains?: string };
  createdAt?: { gte?: string; lte?: string };
  templateId?: string | null;
  documentKind?: string | { not: string };
  trigger?: string;
};

type LogScope = {
  where: LogWhere;
  search: LogSearch | undefined;
  /** Trimmed search text as typed. */
  q: string;
  /** True when a Karachi day or range bounds the query. */
  scoped: boolean;
  /** The template filter as typed: an id, a LOG_TEMPLATE_* key, or "". */
  templateKey: string;
  /** Only AI handoff alerts match, so the billing message table has nothing to return. */
  handoffOnly: boolean;
  rpc: {
    from: string | null;
    to: string | null;
    templateId: string | null;
    thanks: boolean;
    unknown: boolean;
    source: string | null;
  };
};

type LogCore = {
  summary: BillingLogSummary;
  byTemplate: (BillingLogCounts & { key: string })[];
  week: BillingLogWeekDay[];
};

function dayOnly(value: string | undefined): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function zeroCounts(): BillingLogCounts {
  return { total: 0, queued: 0, sent: 0, delivered: 0, read: 0, failed: 0, unreachable: 0 };
}

function countOf(value: unknown): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function addLogCount(counts: BillingLogCounts, status: string): void {
  counts.total += 1;
  if ((LOG_STATUSES as readonly string[]).includes(status)) {
    counts[status as (typeof LOG_STATUSES)[number]] += 1;
  }
}

/**
 * The filter set shared by the list and the stats, so the cards always describe the rows shown.
 * `status` is only part of the list filter; the stats ignore it so each status pill can show its count.
 */
function billingLogScope(tenantId: string, raw: BillingLogFilterInput, options: { includeStatus: boolean }): LogScope {
  const from = dayOnly(raw.from);
  const to = dayOnly(raw.to);
  const templateKey = (raw.templateId ?? "").trim();
  const thanks = templateKey === THANKS_KEY;
  const unknown = templateKey === UNKNOWN_KEY;
  const handoffOnly = templateKey === LOG_TEMPLATE_HANDOFF;
  const templateId = templateKey && !thanks && !unknown && !handoffOnly ? templateKey : null;
  const source = LOG_SOURCES.has(raw.source ?? "") ? (raw.source as string) : null;
  const q = (raw.q ?? "").trim();
  const where: LogWhere = { tenantId };
  if (options.includeStatus && raw.status === "failed") {
    // Real failures only: recipients that are not on WhatsApp have their own filter and are never retried in bulk.
    where.status = "failed";
    where.error = { notContains: UNREACHABLE_MARK };
  } else if (options.includeStatus && raw.status === "unreachable") {
    where.status = "failed";
    where.error = { contains: UNREACHABLE_MARK };
  } else if (options.includeStatus && raw.status) where.status = raw.status;
  const createdAt: { gte?: string; lte?: string } = {};
  if (from) createdAt.gte = karachiDayStart(from);
  if (to) createdAt.lte = karachiDayEnd(to);
  if (from || to) where.createdAt = createdAt;
  if (templateId) where.templateId = templateId;
  else if (thanks) where.documentKind = "payment_thanks";
  else if (unknown) {
    where.templateId = null;
    where.documentKind = { not: "payment_thanks" };
  }
  if (source) where.trigger = source;
  return {
    where,
    search: logSearch(q),
    q,
    scoped: Boolean(from || to),
    templateKey,
    handoffOnly,
    rpc: { from: createdAt.gte ?? null, to: createdAt.lte ?? null, templateId, thanks, unknown, source },
  };
}

async function readTemplateNames(tenantId: string): Promise<Map<string, string>> {
  const templates = await db.whatsAppBillingTemplate.findMany({ where: { tenantId }, select: "id,name" });
  return new Map(templates.map((template) => [template.id, template.name]));
}

function templateNameFor(key: string, names: Map<string, string>): string {
  if (key === THANKS_KEY) return "Payment thank you";
  if (key === UNKNOWN_KEY) return "Template";
  if (key === LOG_TEMPLATE_HANDOFF) return HANDOFF_TEMPLATE_NAME;
  return names.get(key) ?? "Template";
}

/** The status shown in delivery history: a `failed` message to a number that is not on WhatsApp is its own state. */
function logStatus(message: Pick<WhatsAppBillingMessage, "status" | "error">): BillingLogStatus {
  const status = deliveryStatus(message);
  return status === "failed" && isNotOnWhatsAppMessage(message.error) ? "unreachable" : status;
}

function toBillingLogRow(message: WhatsAppBillingMessage, names: Map<string, string>): BillingLogRow {
  return {
    id: message.id,
    createdAt: message.createdAt,
    sentAt: message.sentAt,
    partyName: message.partyName,
    invoiceNo: message.invoiceNo,
    templateName: message.trigger === "document"
      ? "Document"
      : message.documentKind === "payment_thanks"
        ? "Payment thank you"
        : (message.templateId && names.get(message.templateId)) || "Template",
    status: logStatus(message),
    error: message.error,
    triggeredBy: message.triggeredBy,
    phone: message.phone,
    receivableId: message.receivableId,
    parentId: message.parentId ?? "",
    parentName: message.parentName ?? "",
    documentKind: message.documentKind ?? "invoice",
    trigger: message.trigger,
    documentId: message.documentId ?? "",
  };
}

/** Delivery-history rows. A dated view (or an export) returns every match up to the cap, unpaged. */
export async function listBillingLog(
  tenantId: string,
  raw: BillingLogFilterInput & { page?: number; pageSize?: number; exportAll?: boolean },
  /** Template names the caller already read, so one dashboard load does not read them twice (CPU audit #9, S3). */
  shared?: { templateNames?: Promise<Map<string, string>> },
): Promise<{ rows: BillingLogRow[]; total: number; capped: boolean }> {
  const scope = billingLogScope(tenantId, raw, { includeStatus: true });
  if (scope.q && !scope.search) return { rows: [], total: 0, capped: false };
  const unpaged = scope.scoped || Boolean(raw.exportAll);
  const pageSize = unpaged ? LOG_SCOPED_CAP : Math.min(Math.max(raw.pageSize ?? 25, 1), 100);
  const page = unpaged ? 1 : Math.max(raw.page ?? 1, 1);
  const start = (page - 1) * pageSize;
  const handoffRows = await loadHandoffRows(tenantId, {
    from: scope.rpc.from,
    to: scope.rpc.to,
    templateKey: scope.templateKey,
    source: scope.rpc.source ?? "",
    q: scope.q,
    status: raw.status ?? "",
  });
  // Both sources are newest first, so each one only needs its own first `start + pageSize` rows to fill this page.
  const [total, messages, templates] = await Promise.all([
    scope.handoffOnly ? 0 : db.whatsAppBillingMessage.count({ where: scope.where, search: scope.search }),
    scope.handoffOnly ? [] : db.whatsAppBillingMessage.findMany({
      where: scope.where,
      search: scope.search,
      orderBy: { createdAt: "desc" },
      range: { from: handoffRows.length ? 0 : start, to: start + pageSize - 1 },
      select: "id,createdAt,sentAt,partyName,invoiceNo,templateId,status,error,triggeredBy,phone,receivableId,parentId,parentName,documentKind,trigger,documentId",
    }),
    shared?.templateNames ?? readTemplateNames(tenantId),
  ]);
  const names = templates;
  const billingRows = messages.map((message) => toBillingLogRow(message, names));
  if (!handoffRows.length) return { rows: billingRows, total, capped: unpaged && total > LOG_SCOPED_CAP };
  const merged = [...billingRows, ...handoffRows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const combined = total + handoffRows.length;
  return {
    rows: merged.slice(start, start + pageSize),
    total: combined,
    capped: unpaged && combined > LOG_SCOPED_CAP,
  };
}

function parseCountsRow(item: unknown): (BillingLogCounts & { key: string })[] {
  if (!item || typeof item !== "object") return [];
  const r = item as Record<string, unknown>;
  if (typeof r.key !== "string") return [];
  return [{
    key: r.key,
    total: countOf(r.total),
    queued: countOf(r.queued),
    sent: countOf(r.sent),
    delivered: countOf(r.delivered),
    read: countOf(r.read),
    failed: countOf(r.failed),
    unreachable: 0,
  }];
}

function parseWeekRow(item: unknown): BillingLogWeekDay[] {
  if (!item || typeof item !== "object") return [];
  const r = item as Record<string, unknown>;
  if (typeof r.day !== "string") return [];
  return [{ day: r.day, total: countOf(r.total) }];
}

async function readBillingLogRangeStatsRpc(
  tenantId: string,
  scope: LogScope,
  weekStart: string,
  weekEnd: string,
): Promise<LogCore | null> {
  const rpc = (db as { rpc?: (fn: string, args: Record<string, unknown>) => Promise<unknown> }).rpc;
  if (typeof rpc !== "function") return null;
  try {
    const raw = await rpc("billing_log_range_stats", {
      p_tenant_id: tenantId,
      p_from: scope.rpc.from,
      p_to: scope.rpc.to,
      p_template_id: scope.rpc.templateId,
      p_thanks: scope.rpc.thanks,
      p_unknown_template: scope.rpc.unknown,
      p_source: scope.rpc.source,
      // NULL = no search typed; '' = typed but no usable term, which matches nothing.
      p_search: scope.q ? (scope.search?.term ?? "") : null,
      p_week_start: weekStart,
      p_week_end: weekEnd,
    }) as { summary?: Record<string, unknown>; byTemplate?: unknown; week?: unknown } | null;
    if (!raw || typeof raw !== "object" || !raw.summary || typeof raw.summary !== "object") return null;
    const s = raw.summary;
    return {
      summary: {
        total: countOf(s.total),
        queued: countOf(s.queued),
        sent: countOf(s.sent),
        delivered: countOf(s.delivered),
        read: countOf(s.read),
        failed: countOf(s.failed),
        unreachable: 0,
        amountReminded: Math.max(0, Number(s.amountReminded) || 0),
      },
      byTemplate: (Array.isArray(raw.byTemplate) ? raw.byTemplate : []).flatMap(parseCountsRow),
      week: (Array.isArray(raw.week) ? raw.week : []).flatMap(parseWeekRow),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/PGRST202|42883|schema cache|billing_log_range_stats|service-role/i.test(message)) return null;
    throw err;
  }
}

/** Same numbers as billing_log_range_stats, computed in Node when the migration is not applied. */
async function billingLogRangeStatsFallback(
  tenantId: string,
  scope: LogScope,
  weekStart: string,
  weekEnd: string,
): Promise<LogCore> {
  const noMatch = Boolean(scope.q) && !scope.search;
  const messages: Pick<WhatsAppBillingMessage, "status" | "receivableId" | "balanceAmount" | "createdAt" | "templateId" | "documentKind">[] = noMatch
    ? []
    : await db.whatsAppBillingMessage.findMany({
      where: scope.where,
      search: scope.search,
      orderBy: { createdAt: "desc" },
      range: { from: 0, to: OPEN_SCAN_LIMIT - 1 },
      select: "id,status,receivableId,balanceAmount,createdAt,templateId,documentKind",
    });
  const weekRows = await db.whatsAppBillingMessage.findMany({
    where: { tenantId, createdAt: { gte: weekStart, lte: weekEnd } },
    select: "id,createdAt",
    range: { from: 0, to: OPEN_SCAN_LIMIT - 1 },
  });
  const summary: BillingLogSummary = { ...zeroCounts(), amountReminded: 0 };
  const byKey = new Map<string, BillingLogCounts & { key: string }>();
  const reminded = new Set<string>();
  for (const message of messages) {
    addLogCount(summary, message.status);
    const key = message.documentKind === "payment_thanks" ? THANKS_KEY : message.templateId || UNKNOWN_KEY;
    let bucket = byKey.get(key);
    if (!bucket) {
      bucket = { key, ...zeroCounts() };
      byKey.set(key, bucket);
    }
    addLogCount(bucket, message.status);
    if (ACCEPTED_STATUSES.has(message.status) && message.receivableId && !reminded.has(message.receivableId)) {
      reminded.add(message.receivableId);
      summary.amountReminded += asNumber(message.balanceAmount);
    }
  }
  const weekCounts = new Map<string, number>();
  for (const row of weekRows) {
    const day = karachiDay(row.createdAt);
    if (day) weekCounts.set(day, (weekCounts.get(day) ?? 0) + 1);
  }
  return {
    summary,
    byTemplate: [...byKey.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key)),
    week: [...weekCounts].map(([day, total]) => ({ day, total })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/** Stats for the same filters as the list. `week` is tenant-wide for the 7 Karachi days ending today. */
export async function billingLogStats(
  tenantId: string,
  raw: BillingLogFilterInput,
  now: Date = new Date(),
  /** Template names the caller already read (CPU audit #9, S3). */
  shared?: { templateNames?: Promise<Map<string, string>> },
): Promise<BillingLogStats> {
  const scope = billingLogScope(tenantId, raw, { includeStatus: false });
  const today = karachiDay(now.toISOString());
  const weekStart = karachiDayStart(shiftDayKey(today, -(LOG_WEEK_DAYS - 1)));
  const weekEnd = karachiDayEnd(today);
  const billingCore = scope.handoffOnly
    ? emptyLogCore()
    : await withUnreachableSplit(
      tenantId,
      scope,
      (await readBillingLogRangeStatsRpc(tenantId, scope, weekStart, weekEnd))
        ?? (await billingLogRangeStatsFallback(tenantId, scope, weekStart, weekEnd)),
    );
  const [handoffRows, handoffWeek, templates] = await Promise.all([
    loadHandoffRows(tenantId, { from: scope.rpc.from, to: scope.rpc.to, templateKey: scope.templateKey, source: scope.rpc.source ?? "", q: scope.q, status: "" }),
    loadHandoffTimes(tenantId, weekStart, weekEnd),
    shared?.templateNames ?? readTemplateNames(tenantId),
  ]);
  const core = withHandoffAlerts(billingCore, handoffRows, handoffWeek);
  const names = templates;
  return {
    summary: core.summary,
    byTemplate: core.byTemplate.map((item) => ({ ...item, name: templateNameFor(item.key, names) })),
    week: core.week,
  };
}

/**
 * Moves the failures whose recipient is not on WhatsApp (Meta 131026) out of `failed` into `unreachable`, in the
 * totals and per template, so "needs attention" and retry-all only count what a retry could fix.
 */
async function withUnreachableSplit(tenantId: string, scope: LogScope, core: LogCore): Promise<LogCore> {
  if (!core.summary.failed || (scope.q && !scope.search)) return core;
  const rows = await db.whatsAppBillingMessage.findMany({
    where: { ...scope.where, tenantId, status: "failed", error: { contains: UNREACHABLE_MARK } },
    search: scope.search,
    select: "id,templateId,documentKind",
    range: { from: 0, to: OPEN_SCAN_LIMIT - 1 },
  });
  if (!rows.length) return core;
  const perKey = new Map<string, number>();
  for (const row of rows) {
    const key = row.documentKind === "payment_thanks" ? THANKS_KEY : row.templateId || UNKNOWN_KEY;
    perKey.set(key, (perKey.get(key) ?? 0) + 1);
  }
  const moved = Math.min(rows.length, core.summary.failed);
  return {
    ...core,
    summary: { ...core.summary, failed: core.summary.failed - moved, unreachable: core.summary.unreachable + moved },
    byTemplate: core.byTemplate.map((item) => {
      const n = Math.min(perKey.get(item.key) ?? 0, item.failed);
      return n ? { ...item, failed: item.failed - n, unreachable: item.unreachable + n } : item;
    }),
  };
}

function emptyLogCore(): LogCore {
  return { summary: { ...zeroCounts(), amountReminded: 0 }, byTemplate: [], week: [] };
}

/** Adds AI handoff alerts to the billing numbers: the totals, a template row of their own, and the 7-day strip. */
function withHandoffAlerts(core: LogCore, rows: BillingLogRow[], weekTimes: string[]): LogCore {
  if (!rows.length && !weekTimes.length) return core;
  const summary = { ...core.summary };
  const bucket: BillingLogCounts & { key: string } = { key: LOG_TEMPLATE_HANDOFF, ...zeroCounts() };
  for (const row of rows) {
    addLogCount(summary, row.status);
    addLogCount(bucket, row.status);
  }
  const week = new Map(core.week.map((item) => [item.day, item.total]));
  for (const time of weekTimes) {
    const day = karachiDay(time);
    if (day) week.set(day, (week.get(day) ?? 0) + 1);
  }
  return {
    summary,
    byTemplate: bucket.total
      ? [...core.byTemplate, bucket].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
      : core.byTemplate,
    week: [...week].map(([day, total]) => ({ day, total })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/** Re-sends a failed manual document send (sale invoice, quotation, order…) and updates the same history row. */
async function retryDocumentSend(
  tenantId: string,
  message: WhatsAppBillingMessage,
  actor: string,
  createdBy: string | null,
  phoneOverride?: string,
): Promise<BillingSendResult> {
  const documentType = (message.documentKind ?? "").trim();
  const documentId = (message.documentId ?? "").trim();
  if (!documentType || !documentId) return { status: "failed", error: "This document can no longer be found." };
  const claimed = await db.whatsAppBillingMessage.updateManyReturning({
    where: { tenantId, id: message.id, status: "failed" },
    data: { status: "queued", error: "", ...(phoneOverride ? { phone: phoneOverride } : {}) },
  });
  if (!claimed.length) return { status: "skipped", error: "This message is already being retried." };
  const { sendDocumentWhatsApp } = await import("@/lib/whatsapp/send-document");
  const result = await sendDocumentWhatsApp({
    tenantId,
    documentType,
    documentId,
    phone: phoneOverride ?? message.phone,
    existingLogId: message.id,
    actor: `Retry · ${actor}`,
    createdBy,
  });
  return result.ok ? { status: "sent" } : { status: "failed", error: result.message };
}

export async function retryBillingMessage(
  tenantId: string,
  messageId: string,
  actor: string,
  createdBy: string | null,
  options: { phoneOverride?: string } = {},
): Promise<BillingSendResult> {
  const message = await db.whatsAppBillingMessage.findFirst({ where: { tenantId, id: messageId } });
  if (!message) return { status: "failed", error: "Message was not found." };
  if (message.status !== "failed") return { status: "skipped", error: "Only a failed message can be retried." };
  const phoneOverride = options.phoneOverride?.trim() || undefined;
  if (message.documentKind === "payment_thanks") {
    const { retryPaymentThanks } = await import("@/lib/collections/payment-thanks");
    return retryPaymentThanks(tenantId, message.id, { phoneOverride });
  }
  if (message.trigger === "document") {
    return retryDocumentSend(tenantId, message, actor, createdBy, phoneOverride);
  }
  if (!message.templateId) return { status: "failed", error: "This message has no template." };

  if (!message.receivableId) {
    const template = await db.whatsAppBillingTemplate.findFirst({
      where: { tenantId, id: message.templateId },
    });
    if (!template) return { status: "failed", error: "Template was not found." };
    const noticeType = await preparedNotice(template);
    if (!noticeType) return { status: "failed", error: "This template is not one of the approved notices." };
    if ((await loadWhatsAppNoticeGrants(tenantId))[noticeType] !== true) return { status: "failed", error: NOT_ENABLED_MESSAGE };
    const phone = billingPhone(phoneOverride ?? message.phone);
    if (!phone.ok) return { status: "failed", error: "Phone number is not a valid mobile." };
    const company = await companyName(tenantId);
    const claimed = await db.whatsAppBillingMessage.updateManyReturning({
      where: { tenantId, id: message.id, status: "failed" },
      data: { status: "queued", error: "", ...(phoneOverride ? { phone: phone.e164 } : {}) },
    });
    if (!claimed.length) return { status: "skipped", error: "This message is already being retried." };
    const result = await postSampleNotice({
      tenantId,
      toE164: phone.e164,
      noticeType,
      companyName: company,
    });
    if (result.ok) {
      await finalizeSuccessfulSend(message.id, result.providerMessageId, { triggeredBy: `Test · ${actor}` });
    } else {
      await db.whatsAppBillingMessage.update({
        where: { id: message.id },
        data: { status: "failed", error: redactStoredError(result.error) },
      });
    }
    clearBillingQueueCache(tenantId);
    return result.ok ? { status: "sent" } : { status: "failed", error: result.error };
  }

  return sendBillingReminder({
    tenantId,
    receivableId: message.receivableId,
    templateId: message.templateId,
    cycleKey: message.cycleKey,
    trigger: message.trigger === "automation" ? "automation" : message.trigger === "test" ? "test" : "manual",
    automationId: message.automationId,
    triggeredBy: actor,
    createdBy,
    destination: message.parentId ? "parent" : "member",
    expectedParentId: message.parentId || undefined,
    documentKind: message.documentKind === "tax_return" ? "tax_return" : "invoice",
    phoneOverride,
  });
}

export type RetryToNumberResult = BillingSendResult & {
  /** Where the new number was saved after a successful send. `none` when the user chose this message only. */
  saved?: "none" | "receivable" | "client" | "parent";
  /** Set when the message went out but the saved contact could not be updated (permission or missing record). */
  saveNote?: string;
};

/**
 * Retries a failed message to a different number. The same history row is reused, so the log shows the new
 * number and one message per cycle. The contact is changed only after the send is accepted, so a number that
 * fails too never overwrites the saved one.
 */
export async function retryBillingMessageToNumber(input: {
  tenantId: string;
  messageId: string;
  phone: string;
  saveToContact: boolean;
  /** What this user may write. Sending itself only needs the WhatsApp send permission. */
  canEditClient: boolean;
  canEditParent: boolean;
  actor: string;
  createdBy: string | null;
}): Promise<RetryToNumberResult> {
  const parsed = billingRetryPhone(input.phone);
  if (!parsed.ok) return { status: "failed", error: RETRY_PHONE_INVALID_MESSAGE };
  const message = await db.whatsAppBillingMessage.findFirst({ where: { tenantId: input.tenantId, id: input.messageId } });
  if (!message) return { status: "failed", error: "Message was not found." };
  if (message.documentKind === "ai_handoff") return { status: "failed", error: "This message cannot be retried here." };

  const result = await retryBillingMessage(input.tenantId, input.messageId, input.actor, input.createdBy, {
    phoneOverride: parsed.e164,
  });
  if (result.status !== "sent") return { ...result, saved: "none" };
  const previous = billingPhone(message.phone);
  const unchanged = previous.ok && previous.e164 === parsed.e164;
  if (!input.saveToContact || unchanged || !message.receivableId) return { ...result, saved: "none" };

  try {
    return { ...result, ...(await saveRetryContact(input, message, parsed.e164)) };
  } catch (err) {
    return { ...result, saved: "none", saveNote: err instanceof Error ? err.message : "Contact was not updated." };
  }
}

async function saveRetryContact(
  input: { tenantId: string; canEditClient: boolean; canEditParent: boolean; actor: string },
  message: { receivableId: string | null; parentId?: string | null },
  e164: string,
): Promise<Pick<RetryToNumberResult, "saved" | "saveNote">> {
  const receivable = await db.receivable.findFirst({ where: { tenantId: input.tenantId, id: message.receivableId! } });
  if (!receivable || receivable.deletedAt) return { saved: "none", saveNote: "Invoice was not found, so the contact was not updated." };

  // A parent message went to the parent's official number, so that is the number that was wrong.
  if (message.parentId) {
    if (!input.canEditParent) return { saved: "none", saveNote: "You do not have access to change the parent's WhatsApp number." };
    const parent = db.collectionParent
      ? await db.collectionParent.findFirst({ where: { tenantId: input.tenantId, id: message.parentId } })
      : null;
    if (!parent) return { saved: "none", saveNote: "The parent was not found, so the number was not saved." };
    await db.collectionParent.update({ where: { id: parent.id }, data: { whatsappPhone: e164, updatedAt: nowIso() } });
    await writeAudit(input.tenantId, receivable.id, "update_phone", { actor: input.actor, target: "parent", phoneUpdated: true });
    clearBillingQueueCache(input.tenantId);
    return { saved: "parent" };
  }

  await updateBillingContact(input.tenantId, receivable.id, e164, receivable.doNotMessage === true, input.actor);
  if (!receivable.partyId || !input.canEditClient) return { saved: "receivable" };

  const before = await db.party.findFirst({
    where: { id: receivable.partyId, tenantId: input.tenantId, kind: "customer" },
    select: "id,name,phone,email,ntn,cnic",
  });
  if (!before) return { saved: "receivable" };
  const { normalizeCollectionPhoneForParty } = await import("@/lib/collections/party-sync-rules");
  const { syncUpdatedPartyToOpenReceivables } = await import("@/lib/collections/party-sync");
  const phone = normalizeCollectionPhoneForParty(e164) || e164;
  const after = await db.party.update({ where: { id: before.id }, data: { phone } });
  await syncUpdatedPartyToOpenReceivables(input.tenantId, before, after);
  clearBillingQueueCache(input.tenantId);
  return { saved: "client" };
}

const STATUS_RANK: Record<string, number> = {
  failed: 1,
  queued: 2,
  sent: 3,
  delivered: 4,
  read: 5,
};

export async function applyBillingStatusUpdate(input: {
  tenantId?: string;
  providerMessageId: string;
  status: string;
  error?: string;
  at: string;
  pricing?: WebhookPricingMetadata;
}): Promise<void> {
  const providerMessageId = input.providerMessageId.trim();
  if (!providerMessageId) return;
  const incoming = input.status;
  if (incoming !== "sent" && incoming !== "delivered" && incoming !== "read" && incoming !== "failed") return;
  await applyBillingStatusOnce(providerMessageId, incoming, input, 0);
}

async function applyBillingStatusOnce(
  providerMessageId: string,
  incoming: string,
  input: { tenantId?: string; status: string; error?: string; at: string; pricing?: WebhookPricingMetadata },
  attempt: number,
): Promise<void> {
  const matches = await runUnscoped(() =>
    db.whatsAppBillingMessage.findMany({ where: { providerMessageId, ...(input.tenantId ? { tenantId: input.tenantId } : {}) }, take: 6 }),
  );
  if (matches.length !== 1) {
    if (matches.length === 0) rememberPendingReceipt(providerMessageId, input);
    return;
  }
  const message = matches[0];
  const current = STATUS_RANK[message.status] ?? 0;
  const next = STATUS_RANK[incoming] ?? 0;
  if (incoming !== "failed" && next < current) return;
  if (incoming === "failed" && current >= STATUS_RANK.delivered) return;
  const baseData = {
    status: incoming,
    error: incoming === "failed" ? redactStoredError(input.error ?? "Delivery failed.") : "",
    sentAt: message.sentAt ?? (incoming === "sent" || incoming === "delivered" || incoming === "read" ? input.at : message.sentAt),
    deliveredAt:
      incoming === "delivered" || incoming === "read" ? message.deliveredAt ?? input.at : message.deliveredAt,
    readAt: incoming === "read" ? input.at : message.readAt,
  };
  const pricingPatch: Record<string, unknown> = {};
  if (input.pricing?.billable !== undefined) pricingPatch.pricingBillable = input.pricing.billable;
  if (input.pricing?.category !== undefined) pricingPatch.pricingCategory = input.pricing.category;
  if (input.pricing?.model !== undefined) pricingPatch.pricingModel = input.pricing.model;
  const hasPricingPatch = Object.keys(pricingPatch).length > 0;

  let updated: WhatsAppBillingMessage[];
  try {
    updated = await runUnscoped(() =>
      db.whatsAppBillingMessage.updateManyReturning({
        where: { id: String(message.id), status: String(message.status) },
        data: hasPricingPatch ? { ...baseData, ...pricingPatch } : baseData,
      }),
    );
  } catch (err) {
    if (!hasPricingPatch || !isMissingPricingSchemaError(err as { code?: string; message?: string })) throw err;
    updated = await runUnscoped(() =>
      db.whatsAppBillingMessage.updateManyReturning({
        where: { id: String(message.id), status: String(message.status) },
        data: baseData,
      }),
    );
  }
  if (!updated.length && attempt < 3) {
    await applyBillingStatusOnce(providerMessageId, incoming, input, attempt + 1);
  }
}

export function rememberPendingReceipt(
  providerMessageId: string,
  input: { status: string; error?: string; at: string; pricing?: WebhookPricingMetadata },
) {
  const current = pendingReceipts.get(providerMessageId);
  const rank = STATUS_RANK[input.status] ?? 0;
  const currentRank = current ? STATUS_RANK[current.status] ?? 0 : -1;
  if (current && input.status !== "failed" && rank < currentRank) return;
  if (current && input.status === "failed" && currentRank >= STATUS_RANK.delivered) return;
  if (!pendingReceipts.has(providerMessageId) && pendingReceipts.size >= 500) {
    const oldest = pendingReceipts.keys().next().value;
    if (oldest) pendingReceipts.delete(oldest);
  }
  const mergedPricing =
    input.pricing || current?.pricing
      ? {
          billable: input.pricing?.billable ?? current?.pricing?.billable,
          category: input.pricing?.category ?? current?.pricing?.category,
          model: input.pricing?.model ?? current?.pricing?.model,
        }
      : undefined;
  pendingReceipts.set(providerMessageId, {
    status: input.status,
    error: input.error,
    at: input.at,
    ...(mergedPricing ? { pricing: mergedPricing } : {}),
  });
}
