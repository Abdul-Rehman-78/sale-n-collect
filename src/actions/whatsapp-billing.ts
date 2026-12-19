"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import type { BillingFilters, BillingSelectBy } from "@/lib/collections/whatsapp-billing/filters";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import { loadWhatsAppNoticeGrants } from "@/lib/collections/whatsapp-billing/notice-grants";
import { billingNoticeType } from "@/lib/collections/whatsapp-billing/render";
import {
  deleteBillingAutomationRecord,
  deleteBillingTemplateRecord,
  listBillingAudienceNames,
  listBillingAutomations,
  billingLogStats,
  listBillingLog,
  listBillingSelectionWindow,
  listBillingTemplateRecords,
  loadBillingApprovedTemplate,
  loadBillingFirstNoticeTemplate,
  loadBillingDocumentPdfTemplate,
  billingRemindTarget,
  listBillingWorkspace,
  previewBillingBody,
  retryBillingMessage,
  retryBillingMessageToNumber,
  runBillingAutomationNow,
  saveBillingAutomationRecord,
  saveBillingTemplateRecord,
  sendBillingReminder,
  sendBillingReminderBatch,
  sendBillingTestMessage,
  updateBillingContact,
  refreshBillingSelection,
  moveBillingReceivablesToMonthly,
  setBillingAutomationActive,
  clearBillingQueueCache,
} from "@/lib/collections/whatsapp-billing/service";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import { transitionReceivable } from "@/actions/collections";
import { listSendableInvoiceTemplates } from "@/lib/collections/print-data";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";

const VIEW = "collections.whatsapp.view" as PermissionKey;
const RECEIVABLES = "collections.receivables.view" as PermissionKey;
const SEND = "collections.whatsapp.send" as PermissionKey;
const AUTOMATE = "collections.whatsapp.automate" as PermissionKey;
const CONFIRM_PAYMENT = "collections.payment.confirm" as PermissionKey;
const GENERATE_INVOICE = "collections.invoice.generate" as PermissionKey;
async function ctx(key: PermissionKey) {
  const session = await requireSessionPermissions();
  guardPermission(RECEIVABLES, session.permissions);
  guardPermission(key, session.permissions);
  const tenantId = await requireTenantId("WhatsApp billing");
  return {
    tenantId,
    userId: session.user.id,
    actor: session.user.name?.trim() || session.user.email,
    permissions: session.permissions,
    /** Set when this user may generate invoices: a send then creates a missing collection invoice first. */
    generateInvoiceAs: hasPermission(GENERATE_INVOICE, session.permissions)
      ? { id: session.user.id, name: session.user.name?.trim() || session.user.email }
      : null,
  };
}

function refresh() {
  revalidatePath("/collections/whatsapp");
}

async function loadWhatsAppBillingImpl(filters: Partial<BillingFilters>) {
  const { tenantId } = await ctx(VIEW);
  return listBillingWorkspace(tenantId, filters);
}

export async function loadWhatsAppBillingMonthly(filters: Partial<BillingFilters>) {
  const { tenantId } = await ctx(VIEW);
  return listBillingWorkspace(tenantId, filters, "monthly");
}

export async function prepareWhatsAppBillingRemind(receivableId: string) {
  const { tenantId } = await ctx(SEND);
  return billingRemindTarget(tenantId, receivableId);
}

export async function loadWhatsAppBillingSelection(ids: string[]) {
  const { tenantId } = await ctx(VIEW);
  return refreshBillingSelection(tenantId, ids);
}

export async function moveWhatsAppBillingToMonthly(ids: string[]) {
  const { tenantId } = await ctx(SEND);
  const result = await moveBillingReceivablesToMonthly(tenantId, ids);
  refresh();
  return result;
}

export async function loadWhatsAppBillingSelectionWindow(
  filters: Partial<BillingFilters>,
  selectBy: BillingSelectBy,
  scope: "open" | "monthly" = "open",
) {
  const { tenantId } = await ctx(VIEW);
  return listBillingSelectionWindow(tenantId, filters, selectBy, scope);
}

export async function loadWhatsAppBillingAudienceNames() {
  const { tenantId } = await ctx(VIEW);
  return listBillingAudienceNames(tenantId);
}

export async function setWhatsAppBillingAutomationActive(id: string, isActive: boolean) {
  const { tenantId, actor } = await ctx(AUTOMATE);
  await setBillingAutomationActive(tenantId, id, isActive, actor);
  refresh();
}

async function sendWhatsAppBillingOneImpl(input: {
  receivableId: string;
  templateId: string;
  cycleKey: string;
  invoiceTemplateId?: string;
  destination?: "parent" | "member";
  expectedParentId?: string | null;
}) {
  const { tenantId, userId, actor, generateInvoiceAs } = await ctx(SEND);
  const result = await sendBillingReminder({
    generateInvoiceAs,
    tenantId,
    receivableId: input.receivableId,
    templateId: input.templateId,
    cycleKey: manualCycleKey(new Date()),
    trigger: "manual",
    triggeredBy: actor,
    createdBy: userId,
    invoiceTemplateId: input.invoiceTemplateId,
    destination: input.destination,
    expectedParentId: input.expectedParentId,
  });
  return result;
}

async function sendWhatsAppBillingBatchImpl(items: Array<{
  receivableId: string;
  templateId: string;
  invoiceTemplateId?: string;
  destination?: "parent" | "member";
  expectedParentId?: string | null;
}>) {
  const { tenantId, userId, actor, generateInvoiceAs } = await ctx(SEND);
  const capped = items.slice(0, 10);
  const serverCycleKey = manualCycleKey(new Date());
  return sendBillingReminderBatch(
    capped.map((item) => ({
      tenantId,
      generateInvoiceAs,
      receivableId: item.receivableId,
      templateId: item.templateId,
      cycleKey: serverCycleKey,
      trigger: "manual" as const,
      triggeredBy: actor,
      createdBy: userId,
      invoiceTemplateId: item.invoiceTemplateId,
      destination: item.destination,
      expectedParentId: item.expectedParentId,
    })),
  );
}

/** Single-request boot for ReminderComposer: replaces 5-6 parallel server actions on drawer open. */
export async function loadWhatsAppBillingComposerBoot(ids: string[]) {
  const { tenantId } = await ctx(SEND);
  const [rows, templates, approved, firstNotice, grants] = await Promise.all([
    refreshBillingSelection(tenantId, ids),
    listBillingTemplateRecords(tenantId),
    loadBillingApprovedTemplate(tenantId),
    loadBillingFirstNoticeTemplate(tenantId),
    loadWhatsAppNoticeGrants(tenantId),
  ]);
  // Only notices granted to the company are offered in the send dialog.
  const granted = templates.filter((item) => grants[billingNoticeType(item.name) ?? ""] === true);
  return { rows, templates: granted, approved, firstNotice };
}

export async function previewWhatsAppBilling(
  receivableId: string,
  templateId: string,
  invoiceTemplateId?: string,
  destination?: "parent" | "member",
  expectedParentId?: string | null,
) {
  const { tenantId } = await ctx(SEND);
  return previewBillingBody(tenantId, receivableId, templateId, invoiceTemplateId, destination, expectedParentId);
}

export async function listWhatsAppBillingInvoiceTemplates() {
  const { tenantId } = await ctx(SEND);
  return listSendableInvoiceTemplates(tenantId);
}

export async function updateWhatsAppBillingPhone(receivableId: string, phone: string, doNotMessage: boolean) {
  const { tenantId, actor } = await ctx(SEND);
  await updateBillingContact(tenantId, receivableId, phone, doNotMessage, actor);
  refresh();
}

export async function sendWhatsAppBillingTest(templateId: string, phone: string) {
  const { tenantId, userId, actor } = await ctx(SEND);
  const result = await sendBillingTestMessage({ tenantId, templateId, phone, actor, createdBy: userId });
  refresh();
  return result;
}

export async function loadWhatsAppBillingTemplates() {
  const { tenantId } = await ctx(VIEW);
  return listBillingTemplateRecords(tenantId);
}

export async function loadWhatsAppBillingMessageGrants() {
  const { tenantId } = await ctx(VIEW);
  return loadWhatsAppNoticeGrants(tenantId);
}

export async function loadWhatsAppBillingApprovedTemplate() {
  const { tenantId } = await ctx(VIEW);
  return loadBillingApprovedTemplate(tenantId);
}

export async function loadWhatsAppBillingFirstNoticeTemplate() {
  const { tenantId } = await ctx(VIEW);
  return loadBillingFirstNoticeTemplate(tenantId);
}

export async function loadWhatsAppBillingDocumentPdfTemplate() {
  const { tenantId } = await ctx(VIEW);
  return loadBillingDocumentPdfTemplate(tenantId);
}

export async function saveWhatsAppBillingTemplate(input: {
  id?: string;
  name: string;
  metaTemplateName: string;
  language: string;
  body: string;
  variableKeys: string[];
  paymentInstructions: string;
  isDefault: boolean;
}) {
  const { tenantId } = await ctx(AUTOMATE);
  await saveBillingTemplateRecord(tenantId, input);
  refresh();
}

export async function deleteWhatsAppBillingTemplate(id: string) {
  const { tenantId } = await ctx(AUTOMATE);
  await deleteBillingTemplateRecord(tenantId, id);
  refresh();
}

export async function loadWhatsAppBillingAutomations() {
  const { tenantId } = await ctx(VIEW);
  return listBillingAutomations(tenantId);
}

export async function saveWhatsAppBillingAutomation(input: {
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
}) {
  const { tenantId, userId, actor } = await ctx(AUTOMATE);
  await saveBillingAutomationRecord(tenantId, userId, actor, input);
  refresh();
}

export async function deleteWhatsAppBillingAutomation(id: string) {
  const { tenantId, actor } = await ctx(AUTOMATE);
  await deleteBillingAutomationRecord(tenantId, id, actor);
  refresh();
}

async function runWhatsAppBillingAutomationImpl(id: string) {
  const { tenantId, userId, actor } = await ctx(AUTOMATE);
  const result = await runBillingAutomationNow(tenantId, id, actor, userId);
  refresh();
  return result;
}

export async function loadWhatsAppBillingLogs(input: {
  from?: string;
  to?: string;
  status?: string;
  q?: string;
  templateId?: string;
  source?: string;
  page?: number;
  pageSize?: number;
  exportAll?: boolean;
}) {
  const { tenantId } = await ctx(VIEW);
  return listBillingLog(tenantId, input);
}

/** Summary, per-template breakdown and the 7-day strip for the same filters as the list (status excluded). */
export async function loadWhatsAppBillingLogStats(input: {
  from?: string;
  to?: string;
  q?: string;
  templateId?: string;
  source?: string;
}) {
  const { tenantId } = await ctx(VIEW);
  return billingLogStats(tenantId, input);
}

async function retryWhatsAppBillingMessageImpl(messageId: string, refreshPage: boolean) {
  const { tenantId, userId, actor } = await ctx(SEND);
  const result = await retryBillingMessage(tenantId, messageId, actor, userId);
  if (refreshPage) refresh();
  return result;
}

/**
 * A batch passes `refresh: false` and calls `finishWhatsAppBillingRetries` once at the end: revalidating inside
 * the action re-renders the layout and the billing page in its response, once per message (CPU audit #10).
 */
export async function retryWhatsAppBillingMessage(messageId: string, options: { refresh?: boolean } = {}) {
  const refreshPage = options.refresh !== false;
  return meterCpu("action:whatsapp-billing.retryWhatsAppBillingMessage", (handle) => {
    handle.meta.batch = !refreshPage;
    return retryWhatsAppBillingMessageImpl(messageId, refreshPage);
  });
}

/** Refreshes the billing page after a batch of retries that each skipped their own refresh. */
export async function finishWhatsAppBillingRetries() {
  await ctx(SEND);
  refresh();
}

/**
 * Retries a failed message to a different number (for a recipient that is not on WhatsApp). `saveToContact`
 * also stores the number on the client, or on the parent when the message went to the parent's number, once
 * the send is accepted. Saving the client needs Clients update access; the send itself needs only WhatsApp send.
 */
export async function retryWhatsAppBillingMessageToNumber(input: { messageId: string; phone: string; saveToContact: boolean }) {
  const { tenantId, userId, actor, permissions } = await ctx(SEND);
  const result = await retryBillingMessageToNumber({
    tenantId,
    messageId: input.messageId,
    phone: input.phone,
    saveToContact: input.saveToContact === true,
    canEditClient: hasPermission("maintain.customers.update" as PermissionKey, permissions),
    canEditParent: hasPermission("collections.manage" as PermissionKey, permissions),
    actor,
    createdBy: userId,
  });
  if (result.saved && result.saved !== "none") revalidatePath("/maintain/clients");
  refresh();
  return result;
}

/** Records a collection payment for one billing invoice. Does not send WhatsApp. */
export async function recordWhatsAppBillingPayment(input: {
  receivableId: string;
  amount: number;
  paidOn?: string;
  method?: string;
  reference?: string;
  notes?: string;
}) {
  const { tenantId } = await ctx(CONFIRM_PAYMENT);
  const receivableId = input.receivableId.trim();
  const row = receivableId
    ? await db.receivable.findFirst({ where: { id: receivableId, tenantId } })
    : null;
  if (!row || row.deletedAt || row.tenantId !== tenantId) {
    return { ok: false as const, message: "Receivable not found." };
  }
  const result = await transitionReceivable({
    id: row.id,
    to: "paid",
    via: "api",
    payment: {
      amount: input.amount,
      paidOn: input.paidOn || new Date().toISOString().slice(0, 10),
      method: input.method || "online",
      reference: input.reference,
      notes: input.notes,
    },
  });
  if (result.ok) {
    clearBillingQueueCache(tenantId);
    refresh();
  }
  return result;
}

export async function sendWhatsAppBillingOne(...args: Parameters<typeof sendWhatsAppBillingOneImpl>): ReturnType<typeof sendWhatsAppBillingOneImpl> {
  return meterCpu("action:whatsapp-billing.sendWhatsAppBillingOne", () => sendWhatsAppBillingOneImpl(...args));
}

export async function sendWhatsAppBillingBatch(...args: Parameters<typeof sendWhatsAppBillingBatchImpl>): ReturnType<typeof sendWhatsAppBillingBatchImpl> {
  return meterCpu("action:whatsapp-billing.sendWhatsAppBillingBatch", (handle) => {
    // How many invoices this call carries, so CPU per invoice can be read straight from the samples (CPU audit #6).
    handle.meta.items = Math.min(args[0]?.length ?? 0, 10);
    return sendWhatsAppBillingBatchImpl(...args);
  });
}

export async function runWhatsAppBillingAutomation(...args: Parameters<typeof runWhatsAppBillingAutomationImpl>): ReturnType<typeof runWhatsAppBillingAutomationImpl> {
  return meterCpu("action:whatsapp-billing.runWhatsAppBillingAutomation", () => runWhatsAppBillingAutomationImpl(...args));
}

export async function loadWhatsAppBilling(...args: Parameters<typeof loadWhatsAppBillingImpl>): ReturnType<typeof loadWhatsAppBillingImpl> {
  return meterCpu("action:whatsapp-billing.loadWhatsAppBilling", () => loadWhatsAppBillingImpl(...args));
}
