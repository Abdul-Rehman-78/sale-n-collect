import "server-only";

import { CLIENT_BILLING_SEARCH_MAX_ROWS } from "@/lib/collections/client-billing-search";
import { awaitingFbrByReceivable } from "@/lib/collections/recurring/fbr-gate";
import { db } from "@/lib/db";
import { nowIso, pkr, formatPrintDate } from "@/lib/format";
import { outstandingOf, statusConfig } from "@/lib/collections/status";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { runUnscoped } from "@/lib/tenant-scope";
import { isValidEmail, parseRecipientList } from "@/lib/document-email/recipients";
import { mergeAddressLists } from "@/lib/email-center/company-mail-defaults";
import { partyEmailList } from "@/lib/party-emails";
import { sendCompanyEmail } from "@/lib/email-center/send";
import { getUsageSummary } from "@/lib/email-center/quota";
import { loadCompanyMailDefaults, withSignatureText } from "@/lib/email-center/company-defaults";
import { EMAIL_FAILURE_MESSAGES } from "@/lib/email-center/copy";
import { toEmailAttachments } from "@/lib/email/company-mail";
import { recordBillingSentCopy } from "@/lib/collections/mailbox-copy";
import { wrapTransactionalEmailHtml } from "@/lib/email/layout";
import type { Receivable, EmailBillingAutomation, EmailBillingMessage, EmailBillingTemplate } from "@/types/database";
import {
  ageBucket,
  amountBucket,
  assertBillingCustomRange,
  defaultBillingFilters,
  isoInRange,
  sanitizeBillingFilters,
  type BillingFilters,
  type BillingSelectBy,
} from "@/lib/collections/whatsapp-billing/filters";
import { billingAgeDays, billingDueOffsetDays } from "@/lib/collections/whatsapp-billing/billing-age";
import { BILLING_AUTOMATION_LIMIT, BILLING_SELECTION_LIMIT } from "@/lib/collections/whatsapp-billing/workspace";
import { resolveBillingDocument } from "@/lib/collections/whatsapp-billing/resolve-document";
import { loadBillingDocumentPdf } from "@/lib/collections/whatsapp-billing/document-pdf";
import { partyTypeLabel } from "@/lib/collections/receivable-settings";
import {
  automationCycleKey,
  isValidTimeZone,
  manualCycleKey,
  nextRunAt,
  parseTimeOfDay,
  periodBounds,
  shouldEnqueueReminder,
  type BillingFrequency,
  type BillingSchedule,
} from "@/lib/collections/whatsapp-billing/schedule";
import type { BillingTemplateVars } from "@/lib/collections/whatsapp-billing/render";
import {
  getTenantTemplateMatrix,
  resolveEffectiveTemplate,
  saveTenantTemplateOverride,
} from "@/lib/templates/service";
import { ensureCollectionInvoices, type InvoiceActor } from "@/lib/collections/ensure-invoice";
import { loadEmailBillingDeliveryRoutes } from "./history-delivery";
import { DEFAULT_EMAIL_TEMPLATES, FIRST_NOTICE_TEMPLATE_NAME, emailBodyToHtml, renderEmailTemplate } from "./render";
import type {
  EmailBillingAutomationRecord,
  EmailBillingListResult,
  EmailBillingLogResult,
  EmailBillingLogRow,
  EmailBillingPreview,
  EmailBillingRow,
  EmailBillingSendResult,
  EmailBillingTemplateRecord,
  EmailDailyUsage,
  SalesBillEmailTemplateRecord,
  EmailDeliveryStatus,
  EmailSelectionRow,
} from "./types";

const TIME_ZONE = "Asia/Karachi";
const CLOSED = new Set(["paid", "written_off"]);
const SCAN_LIMIT = 10_000;
const AUTOMATION_BATCH = 40;
export const EMAIL_SEND_GAP_MS = 250;
const QUEUED_LEASE_MS = 15 * 60 * 1000;

/** Shown when the gateway could not confirm whether the provider accepted the message. */
export const UNKNOWN_OUTCOME_MESSAGE = EMAIL_FAILURE_MESSAGES.EMAIL_SEND_OUTCOME_UNKNOWN;

export function isUnknownOutcome(error: string | null | undefined): boolean {
  return (error ?? "") === UNKNOWN_OUTCOME_MESSAGE;
}

const COLUMNS =
  "id,tenantId,referenceNo,partyType,partyName,contactEmail,contactPhone,doNotMessage,invoiceDate,dueDate,amountTotal,amountPaid,status,deletedAt,source,recurringPlanId";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function isMissingSchema(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return /PGRST205|42P01|schema cache|does not exist/i.test(text);
}

function isUniqueViolation(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return /23505|duplicate key|unique/i.test(text);
}

function isMissingCadenceColumn(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("42703") || text.toLowerCase().includes("cadence");
}

function redact(value: string): string {
  return value
    .replace(/bearer\s+\S+/gi, "bearer [redacted]")
    .replace(/(api[_-]?key|token|password|secret)(["']?\s*[:=]\s*)\S+/gi, "$1$2[redacted]")
    .slice(0, 300);
}

async function companyName(tenantId: string): Promise<string> {
  const company = await runUnscoped(() => resolveCompanyForTenant(tenantId));
  return company?.name?.trim() || "Your company";
}

// ───────────── Queue ─────────────

async function scanReceivables(tenantId: string, scope: "open" | "monthly"): Promise<{ rows: Receivable[]; truncated: boolean; schemaReady: boolean }> {
  const where: Record<string, unknown> = { tenantId, deletedAt: null, status: { notIn: ["paid", "written_off"] } };
  if (scope === "monthly") where.cadence = "monthly";
  else where.cadence = { not: "monthly" };
  const run = async (w: Record<string, unknown>, select: string) => {
    const typed = w as NonNullable<NonNullable<Parameters<typeof db.receivable.count>[0]>["where"]>;
    const total = await db.receivable.count({ where: typed });
    const capped = Math.min(total, SCAN_LIMIT);
    if (capped <= 0) return { rows: [] as Receivable[], truncated: false };
    const pages = await Promise.all(
      Array.from({ length: Math.ceil(capped / 1000) }, (_, i) =>
        db.receivable.findMany({ where: typed, select, range: { from: i * 1000, to: Math.min(i * 1000 + 1000, capped) - 1 } }),
      ),
    );
    return { rows: pages.flat(), truncated: total >= SCAN_LIMIT };
  };
  try {
    const scanned = await run(where, scope === "monthly" ? `${COLUMNS},cadence` : `${COLUMNS},cadence`);
    return { ...scanned, rows: scanned.rows.filter(isOpen), schemaReady: true };
  } catch (err) {
    if (!isMissingCadenceColumn(err)) throw err;
    if (scope === "monthly") return { rows: [], truncated: false, schemaReady: false };
    delete where.cadence;
    const scanned = await run(where, COLUMNS);
    return { ...scanned, rows: scanned.rows.filter(isOpen), schemaReady: true };
  }
}

function isOpen(row: Receivable): boolean {
  if (row.deletedAt || CLOSED.has(row.status)) return false;
  return outstandingOf({ amountTotal: asNumber(row.amountTotal), amountPaid: asNumber(row.amountPaid) }) > 0.005;
}

async function invoiceNos(tenantId: string, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const rows = await db.collectionInvoice.findMany({
      where: { tenantId, receivableId: { in: chunk }, status: { not: "void" } },
      select: "receivableId,invoiceNo,createdAt,mergedIntoId,status",
      orderBy: { createdAt: "desc" },
      range: { from: 0, to: 999 },
    });
    for (const inv of rows) {
      if (!inv.receivableId || inv.status !== "final" || inv.mergedIntoId || map.has(inv.receivableId)) continue;
      map.set(inv.receivableId, inv.invoiceNo);
    }
  }
  return map;
}

async function latestMessages(tenantId: string, ids: string[]): Promise<Map<string, EmailBillingMessage>> {
  const map = new Map<string, EmailBillingMessage>();
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const rows = await db.emailBillingMessage.findMany({
        where: { tenantId, receivableId: { in: chunk } },
        select: "receivableId,status,sentAt,createdAt",
        orderBy: { createdAt: "desc" },
        range: { from: 0, to: 999 },
      });
      for (const row of rows) if (row.receivableId && !map.has(row.receivableId)) map.set(row.receivableId, row);
    }
  } catch (err) {
    if (!isMissingSchema(err)) throw err;
  }
  return map;
}

function deliveryStatus(message: Pick<EmailBillingMessage, "status"> | undefined): EmailDeliveryStatus {
  if (!message) return "not_sent";
  return message.status === "queued" || message.status === "sent" || message.status === "failed" ? message.status : "not_sent";
}

function toRow(row: Receivable, invoiceNo: string | undefined, message: EmailBillingMessage | undefined): EmailBillingRow {
  const email = (row.contactEmail ?? "").trim();
  const balance = outstandingOf({ amountTotal: asNumber(row.amountTotal), amountPaid: asNumber(row.amountPaid) });
  const doNotMessage = row.doNotMessage === true;
  const status = statusConfig(row.status);
  const now = new Date();
  return {
    id: row.id,
    invoiceNo: invoiceNo || row.referenceNo,
    partyName: row.partyName,
    partyType: row.partyType,
    partyTypeLabel: partyTypeLabel(row.partyType),
    email,
    phone: (row.contactPhone ?? "").trim(),
    emailOk: isValidEmail(email),
    doNotMessage,
    // A row without a collection invoice stays selectable: sending generates it (see `hasCollectionInvoice`).
    selectable: !doNotMessage && balance > 0.005 && !CLOSED.has(row.status),
    invoiceDate: row.invoiceDate,
    dueDate: row.dueDate,
    hasCollectionInvoice: Boolean(invoiceNo),
    ...(row.source === "recurring" || row.recurringPlanId ? { recurring: true } : {}),
    amount: asNumber(row.amountTotal),
    paid: asNumber(row.amountPaid),
    balance,
    ageDays: billingAgeDays(row.dueDate, now, TIME_ZONE),
    dueOffsetDays: billingDueOffsetDays(row.dueDate, now, TIME_ZONE),
    receivableStatus: row.status,
    receivableStatusLabel: status.label,
    emailStatus: deliveryStatus(message),
    lastSentAt: message?.sentAt ?? null,
  };
}

function matches(row: EmailBillingRow, filters: BillingFilters, now: Date): boolean {
  const bounds = periodBounds(filters.period, filters.from, filters.to, now, TIME_ZONE);
  if (bounds) {
    const field = filters.dateField === "invoice" ? row.invoiceDate : row.dueDate;
    if (!isoInRange(field, bounds.from, bounds.to)) return false;
  }
  if (filters.partyType && row.partyType !== filters.partyType) return false;
  if (filters.partyName && row.partyName !== filters.partyName) return false;
  if (filters.employeeName && (row.partyType !== "employee" || row.partyName !== filters.employeeName)) return false;
  if (filters.status && row.receivableStatus !== filters.status) return false;
  if (filters.overdueOnly && row.ageDays <= 0) return false;
  const q = filters.q.trim().toLowerCase();
  if (q && !`${row.invoiceNo} ${row.partyName} ${row.email}`.toLowerCase().includes(q)) return false;
  return true;
}

function compare(a: EmailBillingRow, b: EmailBillingRow, filters: BillingFilters): number {
  const dir = filters.dir === "desc" ? -1 : 1;
  const text = (l: string, r: string) => l.localeCompare(r) * dir;
  const num = (l: number, r: number) => (l - r) * dir;
  switch (filters.sort) {
    case "partyName": return text(a.partyName, b.partyName);
    case "invoiceNo": return text(a.invoiceNo, b.invoiceNo);
    case "invoiceDate": return text(a.invoiceDate ?? "", b.invoiceDate ?? "");
    case "amount": return num(a.amount, b.amount);
    case "balance": return num(a.balance, b.balance);
    case "age": return num(a.ageDays, b.ageDays);
    case "lastSent": return text(a.lastSentAt ?? "", b.lastSentAt ?? "");
    default: return text(a.dueDate ?? "9999", b.dueDate ?? "9999") || a.invoiceNo.localeCompare(b.invoiceNo);
  }
}

async function candidates(tenantId: string, scope: "open" | "monthly") {
  const scan = await scanReceivables(tenantId, scope);
  const ids = scan.rows.map((row) => row.id);
  const [numbers, messages] = await Promise.all([invoiceNos(tenantId, ids), latestMessages(tenantId, ids)]);
  return {
    rows: scan.rows.map((row) => toRow(row, numbers.get(row.id), messages.get(row.id))),
    truncated: scan.truncated,
    schemaReady: scan.schemaReady,
  };
}

async function filtered(tenantId: string, raw: Partial<BillingFilters>, scope: "open" | "monthly") {
  const filters = sanitizeBillingFilters(raw);
  assertBillingCustomRange(filters);
  const all = await candidates(tenantId, scope);
  const now = new Date();
  const rows = all.rows.filter((row) => matches(row, filters, now)).sort((a, b) => compare(a, b, filters));
  return { filters, all, rows };
}

/** Recurring FBR invoices that FBR has not accepted yet cannot be reminded. Only this page's rows are checked. */
async function stampAwaitingFbr(pageRows: EmailBillingRow[]): Promise<EmailBillingRow[]> {
  const candidates = pageRows.filter((row) => row.recurring).map((row) => row.id);
  if (!candidates.length) return pageRows;
  try {
    const held = await awaitingFbrByReceivable(candidates);
    if (!held.size) return pageRows;
    return pageRows.map((row) => {
      const gate = held.get(row.id);
      return gate ? { ...row, awaitingFbr: gate.reason, selectable: false } : row;
    });
  } catch {
    return pageRows; // The send itself is guarded too.
  }
}

export async function listEmailBilling(
  tenantId: string,
  raw: Partial<BillingFilters>,
  scope: "open" | "monthly" = "open",
): Promise<EmailBillingListResult> {
  const { filters, all, rows } = await filtered(tenantId, raw, scope);
  const start = (filters.page - 1) * filters.pageSize;
  const open = rows.filter((row) => row.balance > 0.005);
  const summary = {
    outstanding: open.reduce((sum, row) => sum + row.balance, 0),
    readyCount: rows.filter((row) => row.selectable && row.emailOk).length,
    overdueCount: rows.filter((row) => row.ageDays > 0).length,
    blockedCount: rows.filter((row) => row.doNotMessage || !row.emailOk || !row.hasCollectionInvoice).length,
  };
  const canClientSearch = filters.q.trim() === "" && rows.length <= CLIENT_BILLING_SEARCH_MAX_ROWS;
  const allRows = canClientSearch ? await stampAwaitingFbr(rows) : undefined;
  const pageRows = allRows ? allRows.slice(start, start + filters.pageSize) : await stampAwaitingFbr(rows.slice(start, start + filters.pageSize));
  return {
    summary,
    rows: pageRows,
    ...(allRows ? { allRows } : {}),
    total: rows.length,
    page: filters.page,
    pageSize: filters.pageSize,
    parties: [...new Set(all.rows.filter((r) => r.partyType !== "employee").map((r) => r.partyName))].sort(),
    employees: [...new Set(all.rows.filter((r) => r.partyType === "employee").map((r) => r.partyName))].sort(),
    schemaReady: all.schemaReady,
    truncated: all.truncated,
  };
}

function toSelection(row: EmailBillingRow): EmailSelectionRow {
  return { id: row.id, invoiceNo: row.invoiceNo, partyName: row.partyName, email: row.email, balance: row.balance, dueDate: row.dueDate, hasCollectionInvoice: row.hasCollectionInvoice };
}

function matchesSelectBy(row: EmailBillingRow, by: BillingSelectBy): boolean {
  if (by.kind === "all") return true;
  if (by.kind === "partyType") return row.partyType === by.partyType;
  if (by.kind === "party") return row.partyName === by.partyName;
  if (by.kind === "age") return ageBucket(row.ageDays) === by.bucket;
  return amountBucket(row.balance) === by.bucket;
}

export async function listEmailSelectionWindow(
  tenantId: string,
  raw: Partial<BillingFilters>,
  by: BillingSelectBy,
  scope: "open" | "monthly" = "open",
): Promise<EmailSelectionRow[]> {
  const { rows } = await filtered(tenantId, raw, scope);
  return rows.filter((row) => row.selectable && matchesSelectBy(row, by)).slice(0, BILLING_SELECTION_LIMIT).map(toSelection);
}

export async function refreshEmailSelection(tenantId: string, ids: string[]): Promise<EmailSelectionRow[]> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, BILLING_SELECTION_LIMIT);
  const out: EmailSelectionRow[] = [];
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200);
    const found = await db.receivable.findMany({ where: { tenantId, id: { in: chunk }, deletedAt: null }, select: COLUMNS });
    const open = found.filter(isOpen);
    const [numbers, messages] = await Promise.all([invoiceNos(tenantId, open.map((r) => r.id)), latestMessages(tenantId, open.map((r) => r.id))]);
    for (const row of open) {
      const mapped = toRow(row, numbers.get(row.id), messages.get(row.id));
      if (mapped.selectable) out.push(toSelection(mapped));
    }
  }
  return out;
}

export async function updateEmailContact(tenantId: string, receivableId: string, email: string): Promise<void> {
  const value = email.trim();
  if (value && !isValidEmail(value)) throw new Error("Enter a valid email address.");
  const existing = await db.receivable.findFirst({ where: { tenantId, id: receivableId, deletedAt: null }, select: "id" });
  if (!existing) throw new Error("Invoice was not found.");
  await db.receivable.update({ where: { id: receivableId }, data: { contactEmail: value, updatedAt: nowIso() } });
}

export async function setEmailOptOut(tenantId: string, receivableId: string, optOut: boolean): Promise<void> {
  const existing = await db.receivable.findFirst({ where: { tenantId, id: receivableId, deletedAt: null }, select: "id" });
  if (!existing) throw new Error("Invoice was not found.");
  await db.receivable.update({ where: { id: receivableId }, data: { doNotMessage: optOut, updatedAt: nowIso() } });
}

// ───────────── Templates ─────────────

function toTemplate(row: EmailBillingTemplate): EmailBillingTemplateRecord {
  return { id: row.id, name: row.name, subject: row.subject, body: row.body, isDefault: row.isDefault };
}

const FIRST_NOTICE_BACKFILL_KEY = "email_billing_first_notice_v1";

/**
 * Companies seeded before First notice existed get it once. The marker keeps a later delete from bringing it back.
 * Returns true when a row was inserted.
 */
async function backfillFirstNotice(tenantId: string): Promise<boolean> {
  const marked = await db.appSetting.findFirst({ where: { tenantId, key: FIRST_NOTICE_BACKFILL_KEY } });
  if (marked) return false;
  const template = DEFAULT_EMAIL_TEMPLATES.find((t) => t.name === FIRST_NOTICE_TEMPLATE_NAME);
  let inserted = false;
  if (template) {
    const now = nowIso();
    try {
      await db.emailBillingTemplate.create({ data: { tenantId, ...template, isDefault: false, createdAt: now, updatedAt: now } });
      inserted = true;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  await db.appSetting.create({ data: { tenantId, key: FIRST_NOTICE_BACKFILL_KEY, value: "1" } });
  return inserted;
}

const EMAIL_BILLING_NAME_TO_CENTRAL_ID: Record<string, string> = {
  [FIRST_NOTICE_TEMPLATE_NAME.toLowerCase()]: "col_email_first_notice",
  "friendly reminder": "col_email_friendly_reminder",
  "overdue notice": "col_email_overdue_notice",
  "final notice": "col_email_final_notice",
};

async function applyCentralOverrideToEmailTemplate(
  tenantId: string,
  row: EmailBillingTemplateRecord,
): Promise<EmailBillingTemplateRecord> {
  const centralId = EMAIL_BILLING_NAME_TO_CENTRAL_ID[(row.name ?? "").trim().toLowerCase()];
  if (!centralId) return row;
  try {
    const resolved = await resolveEffectiveTemplate(tenantId, centralId);
    if (!resolved) return row;
    if (!resolved.granted) {
      throw new Error("This email template is disabled for your company.");
    }
    if (!resolved.hasOverride) return row;
    const def = resolved.effectiveDefinition;
    return {
      ...row,
      subject: typeof def.subject === "string" && def.subject.trim() ? def.subject : row.subject,
      body: typeof def.bodyText === "string" && def.bodyText.trim() ? def.bodyText : row.body,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes("disabled for your company")) throw err;
    return row;
  }
}

/** Sales bill emails the platform granted to this company. The sender picks them by bill type, not from this list. */
const SALES_BILL_EMAIL_TEMPLATE_IDS = ["doc_email_bill_electricity", "doc_email_bill_rental"] as const;

export async function listSalesBillEmailTemplates(tenantId: string): Promise<SalesBillEmailTemplateRecord[]> {
  let matrix: Awaited<ReturnType<typeof getTenantTemplateMatrix>> = [];
  try {
    matrix = await getTenantTemplateMatrix(tenantId);
  } catch {
    return [];
  }
  const out: SalesBillEmailTemplateRecord[] = [];
  for (const id of SALES_BILL_EMAIL_TEMPLATE_IDS) {
    const entry = matrix.find((m) => m.template.id === id);
    if (!entry?.granted) continue;
    const def = entry.effectiveDefinition;
    out.push({
      id,
      name: entry.template.name,
      description: entry.template.description,
      subject: typeof def.subject === "string" ? def.subject : "",
      body: typeof def.bodyText === "string" ? def.bodyText : "",
    });
  }
  return out;
}

export async function listEmailTemplates(tenantId: string): Promise<EmailBillingTemplateRecord[]> {
  let matrixById = new Map<
    string,
    { granted: boolean; hasOverride: boolean; subject?: string; bodyText?: string }
  >();
  try {
    const matrix = await getTenantTemplateMatrix(tenantId);
    matrixById = new Map(
      matrix.map((m) => [
        m.template.id,
        {
          granted: m.granted,
          hasOverride: m.hasOverride,
          subject:
            typeof m.effectiveDefinition.subject === "string"
              ? m.effectiveDefinition.subject
              : undefined,
          bodyText:
            typeof m.effectiveDefinition.bodyText === "string"
              ? m.effectiveDefinition.bodyText
              : undefined,
        },
      ]),
    );
  } catch {
    // Fallback to DEFAULT_EMAIL_TEMPLATES in isolated unit test environments.
  }

  let rows = await db.emailBillingTemplate.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
  if (!rows.length) {
    const now = nowIso();
    for (const t of DEFAULT_EMAIL_TEMPLATES) {
      const centralId = EMAIL_BILLING_NAME_TO_CENTRAL_ID[t.name.trim().toLowerCase()];
      const central = centralId ? matrixById.get(centralId) : undefined;
      try {
        await db.emailBillingTemplate.create({
          data: {
            tenantId,
            name: t.name,
            subject: central?.subject || t.subject,
            body: central?.bodyText || t.body,
            isDefault: t.isDefault,
            createdAt: now,
            updatedAt: now,
          },
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    rows = await db.emailBillingTemplate.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
  } else if (await backfillFirstNotice(tenantId)) {
    rows = await db.emailBillingTemplate.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
  }

  const filtered = rows.filter((row) => {
    const centralId = EMAIL_BILLING_NAME_TO_CENTRAL_ID[(row.name ?? "").trim().toLowerCase()];
    if (!centralId || !matrixById.has(centralId)) return true;
    return matrixById.get(centralId)?.granted !== false;
  });

  // First notice leads the list, as it does on WhatsApp Billing; the rest keep creation order.
  return filtered
    .map((row) => {
      const record = toTemplate(row);
      const centralId = EMAIL_BILLING_NAME_TO_CENTRAL_ID[(row.name ?? "").trim().toLowerCase()];
      const central = centralId ? matrixById.get(centralId) : undefined;
      if (central?.hasOverride) {
        return {
          ...record,
          subject: central.subject || record.subject,
          body: central.bodyText || record.body,
        };
      }
      return record;
    })
    .sort((a, b) => Number(b.name === FIRST_NOTICE_TEMPLATE_NAME) - Number(a.name === FIRST_NOTICE_TEMPLATE_NAME));
}

export async function saveEmailTemplate(
  tenantId: string,
  input: { id?: string; name: string; subject: string; body: string; isDefault: boolean },
): Promise<void> {
  const name = input.name.trim();
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (!name || name.length > 80) throw new Error("Enter a template name.");
  if (!subject || subject.length > 200) throw new Error("Enter an email subject.");
  if (!body || body.length > 5000) throw new Error("Enter the email body.");
  const now = nowIso();
  if (input.isDefault) {
    const current = await db.emailBillingTemplate.findMany({ where: { tenantId, isDefault: true } });
    for (const row of current) {
      if (row.id !== input.id) await db.emailBillingTemplate.update({ where: { id: row.id }, data: { isDefault: false, updatedAt: now } });
    }
  }
  const data = { name, subject, body, isDefault: input.isDefault, updatedAt: now };
  try {
    if (input.id) {
      const existing = await db.emailBillingTemplate.findFirst({ where: { tenantId, id: input.id } });
      if (!existing) throw new Error("Template was not found.");
      await db.emailBillingTemplate.update({ where: { id: input.id }, data });
    } else {
      await db.emailBillingTemplate.create({ data: { ...data, tenantId, createdAt: now } });
    }
  } catch (err) {
    if (isUniqueViolation(err)) throw new Error("A template with this name already exists.");
    throw err;
  }

  const centralId = EMAIL_BILLING_NAME_TO_CENTRAL_ID[name.toLowerCase()];
  if (centralId) {
    try {
      await saveTenantTemplateOverride(tenantId, centralId, {
        subject,
        bodyText: body,
      });
    } catch {
      // Ignore in isolated unit test environments.
    }
  }
}

export async function deleteEmailTemplate(tenantId: string, id: string): Promise<void> {
  const used = await db.emailBillingAutomation.findFirst({ where: { tenantId, templateId: id } });
  if (used) throw new Error("This template is used by an automation. Delete that rule first.");
  const existing = await db.emailBillingTemplate.findFirst({ where: { tenantId, id } });
  if (!existing) throw new Error("Template was not found.");
  await db.emailBillingTemplate.deleteMany({ where: { id } });
}

// ───────────── Sending ─────────────

function varsFor(receivable: Receivable, invoiceNo: string, balance: number, company: string): BillingTemplateVars {
  const overdue = billingAgeDays(receivable.dueDate, new Date(), TIME_ZONE);
  return {
    party_name: receivable.partyName,
    invoice_no: invoiceNo,
    amount: pkr(asNumber(receivable.amountTotal)),
    balance: pkr(balance),
    due_date: receivable.dueDate ? formatPrintDate(receivable.dueDate.slice(0, 10)) : "Not available",
    days_overdue: String(overdue),
    company_name: company,
    payment_instructions: "",
  };
}

export async function previewEmailBody(
  tenantId: string,
  receivableId: string,
  templateId: string,
): Promise<EmailBillingPreview> {
  const [receivable, template, company] = await Promise.all([
    db.receivable.findFirst({ where: { tenantId, id: receivableId, deletedAt: null } }),
    db.emailBillingTemplate.findFirst({ where: { tenantId, id: templateId } }),
    companyName(tenantId),
  ]);
  if (!receivable) throw new Error("Invoice was not found.");
  if (!template) throw new Error("Choose a template.");
  const effectiveTemplate = await applyCentralOverrideToEmailTemplate(tenantId, toTemplate(template));
  const document = await resolveBillingDocument(tenantId, receivable.id, receivable.referenceNo, receivable.partyName);
  const balance = outstandingOf({ amountTotal: asNumber(receivable.amountTotal), amountPaid: asNumber(receivable.amountPaid) });
  const vars = varsFor(receivable, document.documentNumber, balance, company);
  return {
    subject: renderEmailTemplate(effectiveTemplate.subject, vars),
    body: renderEmailTemplate(effectiveTemplate.body, vars),
    attachmentName: document.filename,
  };
}

export type EmailSendInput = {
  tenantId: string;
  receivableId: string;
  templateId: string;
  cycleKey: string;
  trigger: "manual" | "automation" | "retry";
  triggeredBy: string;
  createdBy?: string | null;
  automationId?: string | null;
  automationName?: string;
  /** Comma separated override. Empty uses the party's saved email. */
  to?: string;
  cc?: string;
  /** `cc` is the final list the sender chose, so the company default CC is not added again. */
  ccExplicit?: boolean;
  subject?: string;
  body?: string;
  /** Manual sends by a user who may generate invoices: a missing collection invoice is created before sending. */
  generateInvoiceAs?: InvoiceActor | null;
};

const UNAVAILABLE_USAGE: EmailDailyUsage = {
  manual: { used: 0, limit: null, unlimited: true },
  automation: { used: 0, limit: null, unlimited: true },
  pooled: null,
  mode: "off",
  resetsAt: "",
  available: false,
};

/**
 * Today's company email allowance for the manual and automation lanes. Reads the same quota
 * the gateway enforces (email control center), so billing never shows a limit the sends ignore.
 */
export async function emailDailyUsage(tenantId: string): Promise<EmailDailyUsage> {
  try {
    const summary = await getUsageSummary(tenantId, new Date());
    const lane = (name: "manual" | "automation") => {
      const row = summary.lanes[name];
      return { used: row.used + row.reserved, limit: row.limit, unlimited: row.unlimited };
    };
    const pool = summary.pooled
      ? { used: summary.pooled.used + summary.pooled.reserved, limit: summary.pooled.limit, unlimited: summary.pooled.unlimited }
      : null;
    return {
      manual: lane("manual"),
      automation: lane("automation"),
      pooled: pool,
      mode: summary.mode,
      resetsAt: summary.resetsAt.toISOString(),
      available: true,
    };
  } catch (err) {
    if (isMissingSchema(err)) return UNAVAILABLE_USAGE;
    console.error("[email-billing] usage unavailable", redact(err instanceof Error ? err.message : String(err)));
    return UNAVAILABLE_USAGE;
  }
}

const inFlight = new Map<string, Promise<EmailBillingSendResult>>();

export function sendEmailReminder(input: EmailSendInput): Promise<EmailBillingSendResult> {
  const key = `${input.tenantId}:${input.receivableId}:${input.cycleKey}`;
  const running = inFlight.get(key);
  if (running) return running;
  const work = sendEmailReminderWork(input).finally(() => inFlight.delete(key));
  inFlight.set(key, work);
  return work;
}

function abandoned(row: { status?: string; providerMessageId?: string; createdAt?: string } | null | undefined): boolean {
  if (!row || row.status !== "queued" || row.providerMessageId) return false;
  const created = row.createdAt ? new Date(row.createdAt).getTime() : 0;
  return Date.now() - created > QUEUED_LEASE_MS;
}

async function sendEmailReminderWork(input: EmailSendInput): Promise<EmailBillingSendResult> {
  const receivable = await db.receivable.findFirst({ where: { tenantId: input.tenantId, id: input.receivableId } });
  if (!receivable || receivable.deletedAt) return { status: "skipped", error: "Invoice was not found." };
  if (CLOSED.has(receivable.status)) return { status: "skipped", error: "This invoice is closed." };
  const balance = outstandingOf({ amountTotal: asNumber(receivable.amountTotal), amountPaid: asNumber(receivable.amountPaid) });
  if (balance <= 0.005) return { status: "skipped", error: "Nothing left to collect." };
  if (receivable.doNotMessage) return { status: "skipped", error: "This party opted out." };
  const awaitingFbr = (await awaitingFbrByReceivable([receivable.id])).get(receivable.id);
  if (awaitingFbr) return { status: "skipped", error: `Awaiting FBR: ${awaitingFbr.reason}` };

  const manual = parseRecipientList(input.to ?? "");
  const saved = (receivable.contactEmail ?? "").trim();
  // With nothing typed, the invoice goes to the receivable's contact plus the client's other saved emails.
  const partyRow = !manual.length && receivable.partyId ? await db.party.findFirst({ where: { id: receivable.partyId } }) : null;
  const to = manual.length ? manual : mergeAddressLists(isValidEmail(saved) ? [saved] : [], partyEmailList(partyRow));
  if (!to.length) return { status: "skipped", error: "No email address." };
  // Company default CC and BCC are added by the gateway; only the typed CC is passed here.
  const cc = parseRecipientList(input.cc ?? "");
  const defaults = await loadCompanyMailDefaults(input.tenantId);

  const [template, firstDocument, company, firstNumbers] = await Promise.all([
    db.emailBillingTemplate.findFirst({ where: { tenantId: input.tenantId, id: input.templateId } }),
    resolveBillingDocument(input.tenantId, receivable.id, receivable.referenceNo, receivable.partyName),
    companyName(input.tenantId),
    invoiceNos(input.tenantId, [receivable.id]),
  ]);
  let document = firstDocument;
  let numbers = firstNumbers;
  if (!numbers.has(receivable.id) && input.generateInvoiceAs && input.trigger === "manual") {
    // Generate-inside-send: create the invoice, then read the document and number again.
    const ensured = await ensureCollectionInvoices({ actor: input.generateInvoiceAs, receivableIds: [receivable.id] });
    const failure = ensured.failures.get(receivable.id);
    if (failure) return { status: "skipped", error: failure };
    [document, numbers] = await Promise.all([
      resolveBillingDocument(input.tenantId, receivable.id, receivable.referenceNo, receivable.partyName),
      invoiceNos(input.tenantId, [receivable.id]),
    ]);
  }
  if (!numbers.has(receivable.id)) return { status: "skipped", error: "Generate the collection invoice on Pending Cash List first." };
  if (!template) return { status: "failed", error: "Choose an email template." };
  const effectiveTemplate = await applyCentralOverrideToEmailTemplate(input.tenantId, toTemplate(template));

  const vars = varsFor(receivable, document.documentNumber, balance, company);
  const subject = (input.subject?.trim() || renderEmailTemplate(effectiveTemplate.subject, vars)).slice(0, 200);
  const typedBody = input.body?.trim() || renderEmailTemplate(effectiveTemplate.body, vars);
  const bodyText = withSignatureText(typedBody, defaults?.signature);

  let existing: EmailBillingMessage | null = null;
  try {
    existing = await db.emailBillingMessage.findFirst({
      where: { tenantId: input.tenantId, receivableId: input.receivableId, cycleKey: input.cycleKey },
    });
  } catch (err) {
    if (isMissingSchema(err)) return { status: "failed", error: "Email billing is not available on this database yet." };
    throw err;
  }

  const queuedData = {
    status: "queued", error: "", email: to.join(", "), cc: cc.join(", "), subject, templateId: template.id,
    automationId: input.automationId ?? null, trigger: input.trigger,
    triggeredBy: input.trigger === "automation" ? `Automation: ${input.automationName ?? "Rule"}` : input.triggeredBy,
    partyName: receivable.partyName, invoiceNo: document.documentNumber, balanceAmount: balance,
  };

  // The daily allowance is enforced by the gateway (manual or automation lane). A blocked send
  // comes back as EMAIL_QUOTA_BLOCKED and is recorded as a failed, retryable row below.

  let messageId = "";
  if (existing) {
    // A row whose outcome is unknown may already have reached the party. Never send it again
    // automatically, from a manual send or from a lease reclaim; the user checks the email log.
    if (isUnknownOutcome(existing.error)) {
      return { status: "skipped", error: UNKNOWN_OUTCOME_MESSAGE };
    }
    if (existing.status === "queued" && abandoned(existing)) {
      await runUnscoped(() => db.emailBillingMessage.update({
        where: { id: existing!.id },
        data: { status: "failed", error: UNKNOWN_OUTCOME_MESSAGE },
      }));
      return { status: "skipped", error: UNKNOWN_OUTCOME_MESSAGE };
    }
    const retryable = shouldEnqueueReminder(existing.status);
    if (!retryable) return { status: "skipped", error: "A reminder was already sent for this cycle." };
    const claimed = await runUnscoped(() => db.emailBillingMessage.updateManyReturning({
      where: { tenantId: input.tenantId, id: existing!.id, status: existing!.status },
      data: queuedData,
    }));
    if (!claimed.length) return { status: "skipped", error: "This reminder is already being processed." };
    messageId = existing.id;
  } else {
    try {
      const created = await db.emailBillingMessage.create({
        data: {
          tenantId: input.tenantId, receivableId: input.receivableId, providerMessageId: "",
          cycleKey: input.cycleKey, createdBy: input.createdBy ?? null, createdAt: nowIso(), sentAt: null, ...queuedData,
        },
      });
      messageId = created.id;
    } catch (err) {
      if (isUniqueViolation(err)) return { status: "skipped", error: "A reminder was already sent for this cycle." };
      throw err;
    }
  }

  const fail = async (error: string, emailMessageId?: string): Promise<EmailBillingSendResult> => {
    await runUnscoped(() => db.emailBillingMessage.update({
      where: { id: messageId },
      data: { status: "failed", error: redact(error), ...(emailMessageId ? { emailMessageId } : {}) },
    }));
    return { status: "failed", error };
  };

  const pdf = await loadBillingDocumentPdf({
    tenantId: input.tenantId,
    receivableId: receivable.id,
    partyName: receivable.partyName,
    documentNumber: document.documentNumber,
    documentDate: receivable.invoiceDate ?? "",
    companyName: company,
    totalAmount: pkr(asNumber(receivable.amountTotal)),
    dueDate: receivable.dueDate ?? "",
    balanceAmount: pkr(balance),
    document,
  });
  if (!pdf.ok) return fail(pdf.error);

  const html = wrapTransactionalEmailHtml({ title: subject, headline: subject, preheader: subject, bodyHtml: emailBodyToHtml(bodyText) });
  // Automation runs on its own lane; a manual send or a retry is a user action (manual lane).
  // Idempotency is the EmailBillingMessage row claim above (one row per receivable and cycle).
  const result = await sendCompanyEmail({
    tenantId: input.tenantId,
    lane: input.trigger === "automation" ? "automation" : "manual",
    purpose: "billing_reminder",
    to,
    cc,
    ccMode: input.ccExplicit ? "explicit" : "defaults",
    subject,
    text: bodyText,
    html,
    attachments: toEmailAttachments([{ filename: pdf.filename, content: pdf.content, contentType: "application/pdf" }]),
    domain: { domainType: "receivable", domainId: receivable.id },
    sentByUserId: input.trigger === "automation" ? undefined : input.createdBy ?? undefined,
  });
  if (!result.ok) return fail(result.message || "Email could not be sent.", result.messageId ?? undefined);
  const sentAt = nowIso();
  await runUnscoped(() => db.emailBillingMessage.update({
    where: { id: messageId },
    data: { status: "sent", error: "", providerMessageId: result.providerMessageId, emailMessageId: result.messageId, sentAt },
  }));
  // Advance pending/invoiced receivables to "sent" so they move into the Sent column on Collection Board.
  if (receivable.status === "pending" || receivable.status === "invoiced") {
    try {
      await runUnscoped(() => db.receivable.update({
        where: { id: receivable.id },
        data: { status: "sent", updatedAt: sentAt },
      }));
      await runUnscoped(() => db.receivableStatusHistory.create({
        data: {
          tenantId: receivable.tenantId,
          receivableId: receivable.id,
          fromStatus: receivable.status,
          toStatus: "sent",
          changedBy: input.createdBy ?? "",
          changedByName: input.triggeredBy || "Email billing",
          changedAt: sentAt,
          reason: "Auto-advanced after email billing send",
          via: "system",
        },
      }));
    } catch (err) {
      console.error("[collections] failed to advance receivable status after email billing send", receivable.id, err);
    }
  }
  // Keep a copy in the company's Collections billing mailbox. Best effort: the email already went out.
  try {
    await recordBillingSentCopy({
      tenantId: input.tenantId,
      emailBillingMessageId: messageId,
      receivableId: receivable.id,
      to,
      cc,
      subject,
      text: bodyText,
      html,
      sentAt: nowIso(),
      fromName: company || null,
      fromEmail: result.fromEmail ?? "",
      rfcMessageId: result.rfcMessageId ?? "",
      attachments: [{ filename: pdf.filename, content: pdf.content, contentType: "application/pdf" }],
    });
  } catch (err) {
    console.error("[collections] billing mailbox copy failed", messageId, err);
  }
  return { status: "sent" };
}

export { manualCycleKey };

export async function retryEmailMessage(tenantId: string, id: string, actor: string, createdBy: string | null): Promise<EmailBillingSendResult> {
  const message = await db.emailBillingMessage.findFirst({ where: { tenantId, id } });
  if (!message || !message.receivableId) throw new Error("Message was not found.");
  if (message.status !== "failed") throw new Error("Only failed emails can be retried.");
  if (isUnknownOutcome(message.error)) throw new Error(UNKNOWN_OUTCOME_MESSAGE);
  // The original template may have been deleted since; fall back to the company's default.
  let templateId = message.templateId ?? "";
  const original = templateId ? await db.emailBillingTemplate.findFirst({ where: { tenantId, id: templateId } }) : null;
  if (!original) {
    const fallback = await db.emailBillingTemplate.findFirst({ where: { tenantId, isDefault: true } });
    if (!fallback) throw new Error("Choose an email template before retrying.");
    templateId = fallback.id;
  }
  return sendEmailReminder({
    tenantId, receivableId: message.receivableId, templateId, cycleKey: message.cycleKey,
    trigger: "retry", triggeredBy: actor, createdBy, to: message.email, cc: message.cc, ccExplicit: !message.automationId && Boolean(message.cc.trim()), automationId: message.automationId,
  });
}

// ───────────── History ─────────────

function karachiDayStart(day: string): string { return new Date(`${day}T00:00:00+05:00`).toISOString(); }
function karachiDayEnd(day: string): string { return new Date(`${day}T23:59:59.999+05:00`).toISOString(); }

export async function listEmailLog(
  tenantId: string,
  raw: { from?: string; to?: string; status?: string; q?: string; page?: number; pageSize?: number },
): Promise<EmailBillingLogResult> {
  const empty = { sentToday: 0, failed: 0, amountReminded: 0 };
  const where: { tenantId: string; status?: string; createdAt?: { gte?: string; lte?: string } } = { tenantId };
  if (raw.status) where.status = raw.status;
  const from = (raw.from ?? "").slice(0, 10);
  const to = (raw.to ?? "").slice(0, 10);
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = karachiDayStart(from);
    if (to) where.createdAt.lte = karachiDayEnd(to);
  }
  const pageSize = Math.min(Math.max(raw.pageSize ?? 25, 1), 100);
  const page = Math.max(raw.page ?? 1, 1);
  const start = (page - 1) * pageSize;
  const term = (raw.q ?? "").replace(/[%_\\,()]/g, "").trim().slice(0, 80);
  const search = term ? { columns: ["partyName", "invoiceNo", "email", "subject"], term } : undefined;
  const CLIENT_LOG_CAP = 1000;
  const wantClientRows = !term && page === 1;
  const fetchRange = wantClientRows ? { from: 0, to: CLIENT_LOG_CAP - 1 } : { from: start, to: start + pageSize - 1 };
  try {
    const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
    const todayStart = karachiDayStart(todayKey);
    const [total, messages, today] = await Promise.all([
      db.emailBillingMessage.count({ where, search }),
      db.emailBillingMessage.findMany({ where, search, orderBy: { createdAt: "desc" }, range: fetchRange }),
      db.emailBillingMessage.findMany({
        where: { tenantId, createdAt: { gte: todayStart } },
        select: "id,status,balanceAmount",
        take: 2000,
      }),
    ]);
    // Missing ledger metadata must not hide the billing history itself.
    const deliveryRoutes = await loadEmailBillingDeliveryRoutes(tenantId, messages.map((m) => m.emailMessageId ?? "")).catch(() => new Map());
    const mapped: EmailBillingLogRow[] = messages.map((m) => ({
      delivery: deliveryRoutes.get(m.emailMessageId ?? ""),
      id: m.id,
      createdAt: m.createdAt,
      sentAt: m.sentAt,
      partyName: m.partyName,
      invoiceNo: m.invoiceNo,
      email: m.email,
      subject: m.subject,
      status: deliveryStatus(m),
      error: m.error,
      retryable: m.status === "failed" && m.trigger !== "invoice" && !isUnknownOutcome(m.error),
      triggeredBy: m.triggeredBy,
      receivableId: m.receivableId,
    }));
    const allRows = wantClientRows && total <= CLIENT_LOG_CAP ? mapped : undefined;
    const rows = allRows ? allRows.slice(0, pageSize) : mapped.slice(0, pageSize);
    return {
      rows,
      ...(allRows ? { allRows } : {}),
      total,
      schemaReady: true,
      summary: {
        sentToday: today.filter((m) => m.status === "sent").length,
        failed: today.filter((m) => m.status === "failed").length,
        amountReminded: today.filter((m) => m.status === "sent").reduce((s, m) => s + asNumber(m.balanceAmount), 0),
      },
    };
  } catch (err) {
    if (isMissingSchema(err)) return { rows: [], total: 0, summary: empty, schemaReady: false };
    throw err;
  }
}

// ───────────── Automations ─────────────

function parseIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length < 80).slice(0, BILLING_AUTOMATION_LIMIT) : [];
  } catch {
    return [];
  }
}

function toAutomation(row: EmailBillingAutomation): EmailBillingAutomationRecord {
  let filters = defaultBillingFilters();
  try { filters = sanitizeBillingFilters(JSON.parse(row.filtersJson) as Partial<BillingFilters>); } catch { /* defaults */ }
  const frequency: BillingFrequency = row.frequency === "monthly" || row.frequency === "quarterly" ? row.frequency : "weekly";
  return {
    id: row.id, name: row.name, frequency, weekday: row.weekday ?? 1, dayOfMonth: row.dayOfMonth ?? 1,
    timeOfDay: row.timeOfDay, timezone: row.timezone || TIME_ZONE,
    audience: row.audience === "selected" ? "selected" : "filters",
    receivableIds: parseIds(row.receivableIds), filters, templateId: row.templateId,
    isActive: row.isActive, lastRunAt: row.lastRunAt, nextRunAt: row.nextRunAt,
  };
}

export async function listEmailAutomations(tenantId: string): Promise<EmailBillingAutomationRecord[]> {
  try {
    const rows = await db.emailBillingAutomation.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
    return rows.map(toAutomation);
  } catch (err) {
    if (isMissingSchema(err)) return [];
    throw err;
  }
}

function scheduleFrom(input: { frequency: string; weekday: number; dayOfMonth: number; timeOfDay: string; timezone: string }): BillingSchedule {
  if (input.frequency !== "weekly" && input.frequency !== "monthly" && input.frequency !== "quarterly") throw new Error("Choose weekly, monthly, or quarterly.");
  if (!parseTimeOfDay(input.timeOfDay)) throw new Error("Enter a time as HH:mm.");
  if (!isValidTimeZone(input.timezone)) throw new Error("Enter a valid timezone.");
  const weekday = Math.floor(Number(input.weekday));
  const dayOfMonth = Math.floor(Number(input.dayOfMonth));
  if (input.frequency === "weekly" && (weekday < 0 || weekday > 6)) throw new Error("Choose a weekday.");
  if (input.frequency !== "weekly" && (dayOfMonth < 1 || dayOfMonth > 28)) throw new Error("Choose a day from 1 to 28.");
  return { frequency: input.frequency, weekday, dayOfMonth, timeOfDay: input.timeOfDay, timeZone: input.timezone };
}

export async function saveEmailAutomation(
  tenantId: string,
  createdBy: string | null,
  input: {
    id?: string; name: string; frequency: string; weekday: number; dayOfMonth: number; timeOfDay: string; timezone: string;
    audience: string; receivableIds: string[]; filters: Partial<BillingFilters>; templateId: string; isActive: boolean;
  },
): Promise<void> {
  const name = input.name.trim();
  if (!name || name.length > 80) throw new Error("Enter a name for this automation.");
  const schedule = scheduleFrom(input);
  const template = await db.emailBillingTemplate.findFirst({ where: { tenantId, id: input.templateId } });
  if (!template) throw new Error("Choose an email template.");
  const audience = input.audience === "selected" ? "selected" : "filters";
  const ids = [...new Set(input.receivableIds)].slice(0, BILLING_AUTOMATION_LIMIT);
  if (audience === "selected" && !ids.length) throw new Error("Select at least one invoice.");
  const now = nowIso();
  const data = {
    name, frequency: schedule.frequency, weekday: schedule.weekday, dayOfMonth: schedule.dayOfMonth,
    timeOfDay: schedule.timeOfDay, timezone: schedule.timeZone, audience,
    receivableIds: JSON.stringify(audience === "selected" ? ids : []),
    filtersJson: JSON.stringify(sanitizeBillingFilters(input.filters)),
    templateId: template.id, isActive: input.isActive,
    nextRunAt: input.isActive ? nextRunAt(schedule, new Date()).toISOString() : null,
    updatedAt: now,
  };
  if (input.id) {
    const existing = await db.emailBillingAutomation.findFirst({ where: { tenantId, id: input.id } });
    if (!existing) throw new Error("Automation was not found.");
    await db.emailBillingAutomation.update({ where: { id: input.id }, data });
    return;
  }
  await db.emailBillingAutomation.create({ data: { ...data, tenantId, createdBy, lastRunAt: null, createdAt: now } });
}

export async function setEmailAutomationActive(tenantId: string, id: string, isActive: boolean): Promise<void> {
  const row = await db.emailBillingAutomation.findFirst({ where: { tenantId, id } });
  if (!row) throw new Error("Automation was not found.");
  const record = toAutomation(row);
  const next = isActive
    ? nextRunAt({ frequency: record.frequency, weekday: record.weekday, dayOfMonth: record.dayOfMonth, timeOfDay: record.timeOfDay, timeZone: record.timezone }, new Date()).toISOString()
    : null;
  await db.emailBillingAutomation.update({ where: { id }, data: { isActive, nextRunAt: next, updatedAt: nowIso() } });
}

export async function deleteEmailAutomation(tenantId: string, id: string): Promise<void> {
  const row = await db.emailBillingAutomation.findFirst({ where: { tenantId, id } });
  if (!row) throw new Error("Automation was not found.");
  await db.emailBillingAutomation.deleteMany({ where: { id } });
}

async function executeAutomation(row: EmailBillingAutomation, actor: string, createdBy: string | null) {
  const automation = toAutomation(row);
  let ids: string[];
  if (automation.audience === "selected") {
    ids = (await refreshEmailSelection(row.tenantId, automation.receivableIds)).filter((r) => r.hasCollectionInvoice).map((r) => r.id);
  } else {
    // Automations live on the Monthly tab, so their filter audience is monthly invoices.
    const { rows } = await filtered(row.tenantId, automation.filters, "monthly");
    // Unattended runs never create invoices, so they only take rows that already have one.
    ids = rows.filter((r) => r.selectable && r.emailOk && r.hasCollectionInvoice).map((r) => r.id);
  }
  const cycleKey = automationCycleKey(row.id, automation.frequency, new Date(), automation.timezone);
  const attempted = await db.emailBillingMessage.findMany({
    where: { tenantId: row.tenantId, automationId: row.id, cycleKey },
    select: "receivableId",
    take: 5000,
  });
  const done = new Set(attempted.map((m) => m.receivableId));
  const pending = ids.filter((id) => !done.has(id));
  const incomplete = pending.length > AUTOMATION_BATCH;
  let sent = 0, failed = 0, skipped = 0, processed = 0;
  for (const receivableId of pending.slice(0, AUTOMATION_BATCH)) {
    const live = await db.emailBillingAutomation.findFirst({ where: { tenantId: row.tenantId, id: row.id } });
    if (!live) break;
    processed += 1;
    const result = await sendEmailReminder({
      tenantId: row.tenantId, receivableId, templateId: automation.templateId, cycleKey, trigger: "automation",
      automationId: row.id, automationName: automation.name, triggeredBy: actor, createdBy,
    });
    if (result.status === "sent") sent += 1; else if (result.status === "failed") failed += 1; else skipped += 1;
    if (processed < pending.length && processed < AUTOMATION_BATCH) await sleep(EMAIL_SEND_GAP_MS);
  }
  const schedule: BillingSchedule = {
    frequency: automation.frequency, weekday: automation.weekday, dayOfMonth: automation.dayOfMonth,
    timeOfDay: automation.timeOfDay, timeZone: automation.timezone,
  };
  await runUnscoped(() => db.emailBillingAutomation.update({
    where: { id: row.id },
    data: incomplete
      ? { nextRunAt: nowIso(), updatedAt: nowIso() }
      : { lastRunAt: nowIso(), nextRunAt: row.isActive ? nextRunAt(schedule, new Date(Date.now() + 1000)).toISOString() : row.nextRunAt, updatedAt: nowIso() },
  }));
  return { sent, failed, skipped, incomplete };
}

export async function runEmailAutomationNow(tenantId: string, id: string, actor: string, createdBy: string | null) {
  const row = await db.emailBillingAutomation.findFirst({ where: { tenantId, id } });
  if (!row) throw new Error("Automation was not found.");
  return executeAutomation(row, actor, createdBy);
}

export async function runDueEmailAutomations(now = new Date()) {
  const rows = await runUnscoped(() => db.emailBillingAutomation.findMany({ where: { isActive: true } }));
  let ran = 0, sent = 0, failed = 0, skipped = 0;
  for (const row of rows) {
    if (row.nextRunAt && new Date(row.nextRunAt).getTime() > now.getTime()) continue;
    try {
      const result = await executeAutomation(row, "Scheduler", null);
      ran += 1; sent += result.sent; failed += result.failed; skipped += result.skipped;
    } catch {
      failed += 1;
    }
  }
  return { ran, sent, failed, skipped };
}

/** The addresses each selected invoice can be emailed to: the receivable's contact, then the client's saved emails. */
export async function emailRecipientOptions(tenantId: string, receivableIds: string[]): Promise<Record<string, string[]>> {
  const ids = [...new Set(receivableIds.map((id) => id.trim()).filter(Boolean))].slice(0, BILLING_SELECTION_LIMIT);
  const out: Record<string, string[]> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const receivables = await db.receivable.findMany({ where: { tenantId, id: { in: ids.slice(i, i + 200) } }, select: "id,partyId,contactEmail" });
    const partyIds = [...new Set(receivables.map((r) => r.partyId).filter((id): id is string => Boolean(id)))];
    const parties = partyIds.length ? await db.party.findMany({ where: { id: { in: partyIds } } }) : [];
    const byId = new Map(parties.map((p) => [p.id, p]));
    for (const r of receivables) {
      out[r.id] = mergeAddressLists([r.contactEmail ?? ""], partyEmailList(r.partyId ? byId.get(r.partyId) : null)).filter(isValidEmail);
    }
  }
  return out;
}
