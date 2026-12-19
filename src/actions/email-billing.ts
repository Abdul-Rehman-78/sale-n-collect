"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import type { BillingFilters, BillingSelectBy } from "@/lib/collections/whatsapp-billing/filters";
import { moveBillingReceivablesToMonthly } from "@/lib/collections/whatsapp-billing/service";
import {
  deleteEmailAutomation,
  deleteEmailTemplate,
  listEmailAutomations,
  listEmailBilling,
  listEmailLog,
  listEmailSelectionWindow,
  listEmailTemplates,
  listSalesBillEmailTemplates,
  manualCycleKey,
  previewEmailBody,
  refreshEmailSelection,
  retryEmailMessage,
  runEmailAutomationNow,
  saveEmailAutomation,
  saveEmailTemplate,
  sendEmailReminder,
  setEmailOptOut,
  setEmailAutomationActive,
  updateEmailContact,
  EMAIL_SEND_GAP_MS,
  emailDailyUsage,
  emailRecipientOptions,
} from "@/lib/collections/email-billing/service";
import { loadCompanyMailDefaults } from "@/lib/email-center/company-defaults";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import { requireTenantId } from "@/lib/tenant-scope";

const VIEW = "collections.email.view" as PermissionKey;
const RECEIVABLES = "collections.receivables.view" as PermissionKey;
const SEND = "collections.email.send" as PermissionKey;
const AUTOMATE = "collections.email.automate" as PermissionKey;
const GENERATE_INVOICE = "collections.invoice.generate" as PermissionKey;
const MAX_SEND = 200;

async function ctx(key: PermissionKey) {
  const session = await requireSessionPermissions();
  guardPermission(RECEIVABLES, session.permissions);
  guardPermission(key, session.permissions);
  const tenantId = await requireTenantId("Email billing");
  const actor = session.user.name?.trim() || session.user.email;
  return {
    tenantId,
    userId: session.user.id,
    actor,
    /** Set when this user may generate invoices: a send then creates a missing collection invoice first. */
    generateInvoiceAs: hasPermission(GENERATE_INVOICE, session.permissions) ? { id: session.user.id, name: actor } : null,
  };
}

function refresh() {
  revalidatePath("/collections/email");
  revalidatePath("/collections/board");
  revalidatePath("/collections/receivables");
}

export async function loadEmailBilling(filters: Partial<BillingFilters>) {
  const { tenantId } = await ctx(VIEW);
  return listEmailBilling(tenantId, filters, "open");
}

export async function loadEmailBillingMonthly(filters: Partial<BillingFilters>) {
  const { tenantId } = await ctx(VIEW);
  return listEmailBilling(tenantId, filters, "monthly");
}

export async function loadEmailBillingSelectionWindow(filters: Partial<BillingFilters>, by: BillingSelectBy, scope: "open" | "monthly" = "open") {
  const { tenantId } = await ctx(VIEW);
  return listEmailSelectionWindow(tenantId, filters, by, scope);
}

export async function loadEmailBillingSelection(ids: string[]) {
  const { tenantId } = await ctx(VIEW);
  return refreshEmailSelection(tenantId, ids);
}

export async function loadEmailBillingUsage() {
  const { tenantId } = await ctx(VIEW);
  return emailDailyUsage(tenantId);
}

export async function loadEmailBillingTemplates() {
  const { tenantId } = await ctx(VIEW);
  return listEmailTemplates(tenantId);
}

export async function loadSalesBillEmailTemplates() {
  const { tenantId } = await ctx(VIEW);
  return listSalesBillEmailTemplates(tenantId);
}

export async function saveEmailBillingTemplate(input: { id?: string; name: string; subject: string; body: string; isDefault: boolean }) {
  const { tenantId } = await ctx(AUTOMATE);
  await saveEmailTemplate(tenantId, input);
  refresh();
}

export async function deleteEmailBillingTemplate(id: string) {
  const { tenantId } = await ctx(AUTOMATE);
  await deleteEmailTemplate(tenantId, id);
  refresh();
}

export async function previewEmailBilling(receivableId: string, templateId: string) {
  const { tenantId } = await ctx(SEND);
  return previewEmailBody(tenantId, receivableId, templateId);
}

export async function saveEmailBillingContact(receivableId: string, email: string) {
  const { tenantId } = await ctx(SEND);
  await updateEmailContact(tenantId, receivableId, email);
  refresh();
}

/** Opt-out is shared with WhatsApp Billing (Receivable.doNotMessage): one opt-out blocks both channels. */
export async function saveEmailBillingOptOut(receivableId: string, optOut: boolean) {
  const { tenantId } = await ctx(SEND);
  await setEmailOptOut(tenantId, receivableId, optOut);
  refresh();
  revalidatePath("/collections/whatsapp");
}

export type EmailBillingSendItem = { receivableId: string; to: string; cc: string; subject?: string; body?: string };

/** Sends one email per item. Each item may override the To and CC. */
async function sendEmailBillingRemindersImpl(templateId: string, items: EmailBillingSendItem[]) {
  const { tenantId, userId, actor, generateInvoiceAs } = await ctx(SEND);
  if (!items.length) throw new Error("Select at least one invoice.");
  if (items.length > MAX_SEND) throw new Error(`Send up to ${MAX_SEND} emails at a time.`);
  const cycleKey = manualCycleKey(new Date());
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const [index, item] of items.entries()) {
    const result = await sendEmailReminder({
      tenantId, receivableId: item.receivableId, templateId, cycleKey, trigger: "manual",
      triggeredBy: actor, createdBy: userId, generateInvoiceAs, to: item.to, cc: item.cc, ccExplicit: true, subject: item.subject, body: item.body,
    });
    if (result.status === "sent") sent += 1;
    else if (result.status === "failed") { failed += 1; if (result.error) errors.push(result.error); }
    else { skipped += 1; if (result.error) errors.push(result.error); }
    if (index < items.length - 1) await new Promise((resolve) => setTimeout(resolve, EMAIL_SEND_GAP_MS));
  }
  refresh();
  return { sent, skipped, failed, errors: [...new Set(errors)].slice(0, 3) };
}

/** The company's default CC, which the composer pre-fills. The sender can change it per email. */
export async function getEmailBillingDefaultCc(): Promise<string[]> {
  const { tenantId } = await ctx(SEND);
  const defaults = await loadCompanyMailDefaults(tenantId);
  return [...(defaults?.defaultCc ?? [])];
}

/** Saved emails per selected invoice, so the composer can offer every address of the client. */
export async function getEmailBillingRecipientOptions(ids: string[]): Promise<Record<string, string[]>> {
  const { tenantId } = await ctx(SEND);
  return emailRecipientOptions(tenantId, ids);
}

export async function retryEmailBillingMessage(id: string) {
  const { tenantId, userId, actor } = await ctx(SEND);
  const result = await retryEmailMessage(tenantId, id, actor, userId);
  refresh();
  return result;
}

export async function moveEmailBillingToMonthly(ids: string[]) {
  const { tenantId } = await ctx(SEND);
  const result = await moveBillingReceivablesToMonthly(tenantId, ids);
  refresh();
  revalidatePath("/collections/whatsapp");
  return result;
}

export async function loadEmailBillingLog(filters: { from?: string; to?: string; status?: string; q?: string; page?: number; pageSize?: number }) {
  const { tenantId } = await ctx(VIEW);
  return listEmailLog(tenantId, filters);
}

export async function loadEmailBillingAutomations() {
  const { tenantId } = await ctx(VIEW);
  return listEmailAutomations(tenantId);
}

export async function saveEmailBillingAutomation(input: Parameters<typeof saveEmailAutomation>[2]) {
  const { tenantId, userId } = await ctx(AUTOMATE);
  await saveEmailAutomation(tenantId, userId, input);
  refresh();
}

export async function toggleEmailBillingAutomation(id: string, isActive: boolean) {
  const { tenantId } = await ctx(AUTOMATE);
  await setEmailAutomationActive(tenantId, id, isActive);
  refresh();
}

export async function deleteEmailBillingAutomation(id: string) {
  const { tenantId } = await ctx(AUTOMATE);
  await deleteEmailAutomation(tenantId, id);
  refresh();
}

async function runEmailBillingAutomationImpl(id: string) {
  const { tenantId, userId, actor } = await ctx(AUTOMATE);
  const result = await runEmailAutomationNow(tenantId, id, actor, userId);
  refresh();
  return result;
}

export async function sendEmailBillingReminders(...args: Parameters<typeof sendEmailBillingRemindersImpl>): ReturnType<typeof sendEmailBillingRemindersImpl> {
  return meterCpu("action:email-billing.sendEmailBillingReminders", () => sendEmailBillingRemindersImpl(...args));
}

export async function runEmailBillingAutomation(...args: Parameters<typeof runEmailBillingAutomationImpl>): ReturnType<typeof runEmailBillingAutomationImpl> {
  return meterCpu("action:email-billing.runEmailBillingAutomation", () => runEmailBillingAutomationImpl(...args));
}
