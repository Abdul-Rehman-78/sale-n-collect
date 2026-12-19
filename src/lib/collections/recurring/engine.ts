import "server-only";

/**
 * Recurring billing engine: the pieces both the Collections screens (server actions) and the daily scheduler use.
 * This file is deliberately NOT a "use server" module. Every export of a "use server" file becomes a public
 * server action, so anything the scheduler needs and users must not be able to call lives here instead.
 */

import { revalidatePath } from "next/cache";
import { invalidateCollectionsCaches } from "@/lib/collections/cache-invalidation";
import { BOARD_RECURRING_COLUMN } from "@/lib/collections/board";
import { dispatchCollectionInvoice } from "@/lib/collections/dispatch";
import { roundPkr } from "@/lib/collections/merge-invoices";
import {
  nextCollectionInvoiceNo,
  nextReceivableReference,
} from "@/lib/collections/numbering";
import { resolveDefaultCollectionTemplate } from "@/lib/collections/print-data";
import { cleanRecurringPlanTemplateId, systemTemplateById } from "@/lib/collections/templates";
import {
  formatBillingPeriodLabel,
  servicePeriodText,
} from "@/lib/collections/recurring/schedule";
import {
  DEFAULT_RECURRING_WHATSAPP_NOTICE,
  loadRecurringWhatsAppNotice,
  recurringTemplateChoice,
  recurringTemplateChoiceForAny,
} from "@/lib/collections/recurring/whatsapp-template";
import {
  normalizePreviousBalanceItems,
  sumPreviousBalanceItems,
} from "@/lib/collections/previous-balance";
import { db } from "@/lib/db";
import { loadWhatsAppNoticeGrants } from "@/lib/collections/whatsapp-billing/notice-grants";
import { normalizeToList } from "@/lib/document-email/recipients";
import {
  buildDefaultEmailDraft,
  sendDocumentEmailNow,
} from "@/lib/document-email/send-document-email";
import { nowIso } from "@/lib/format";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { sendPartyWhatsAppDocuments } from "@/lib/whatsapp/party-document-send";
import type {
  Party,
  Receivable,
  RecurringBillingRun,
  RecurringChannelOutcome,
  RecurringPlan,
  RecurringPlanService,
} from "@/types/database";

const REVALIDATE_PATHS = [
  "/collections/recurring",
  "/collections/board",
  "/collections/receivables",
  "/collections/whatsapp",
  "/collections/email",
  "/docs/sale_invoice",
] as const;

export function revalidateRecurringPaths() {
  invalidateCollectionsCaches();
  for (const path of REVALIDATE_PATHS) revalidatePath(path);
}

export function isUniqueRunConflict(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /23505|duplicate key|RecurringBillingRun_plan_month_unique/i.test(
    text,
  );
}

export function parseServiceNames(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed
            .map((item) => (typeof item === "string" ? item.trim() : ""))
            .filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizePlan(row: RecurringPlan): RecurringPlan {
  return {
    ...row,
    serviceNames: parseServiceNames(row.serviceNames),
    subtotal: Number(row.subtotal) || 0,
    taxAmount: Number(row.taxAmount) || 0,
    monthlyAmount: Number(row.monthlyAmount) || 0,
    previousBalance: Number(row.previousBalance) || 0,
    previousBalanceItems: normalizePreviousBalanceItems(row.previousBalanceItems),
    billingDay: Number(row.billingDay) || 1,
    isLastDayOfMonth: Boolean(row.isLastDayOfMonth),
    submitToFbr: Boolean(row.submitToFbr),
    sendEmailOnPost: Boolean(row.sendEmailOnPost),
    sendWhatsAppOnPost: Boolean(row.sendWhatsAppOnPost),
    endDate: row.endDate ? String(row.endDate).slice(0, 10) : null,
    startDate: String(row.startDate).slice(0, 10),
  };
}

export function normalizeService(row: RecurringPlanService): RecurringPlanService {
  return {
    ...row,
    qty: Number(row.qty) || 1,
    rate: Number(row.rate) || 0,
    taxRate: Number(row.taxRate) || 0,
    sortOrder: Number(row.sortOrder) || 0,
  };
}

export function normalizeRun(row: RecurringBillingRun): RecurringBillingRun {
  return {
    ...row,
    amount: Number(row.amount) || 0,
    billingDate: String(row.billingDate).slice(0, 10),
  };
}

export function isUniqueKeyConflict(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /23505|duplicate key|unique constraint/i.test(text);
}

export async function createRecurringCollectionInvoice(args: {
  tenantId: string;
  plan: RecurringPlan;
  party: Party;
  todayIso: string;
  dueDate: string;
  billingMonth: string;
  runId: string;
  actorId: string;
  allocReceivableRef?: () => string;
  allocCollectionInvoiceNo?: () => string;
  defaultTemplate?: { titleKey: string; type: string };
  /** Layout chosen for this run only; overrides the plan's saved template when it is a valid plan template. */
  templateIdOverride?: string;
}): Promise<{
  receivableId: string;
  collectionInvoiceId: string;
  invoiceNo: string;
  amount: number;
}> {
  const periodLabel = formatBillingPeriodLabel(args.billingMonth);
  const periodNote = servicePeriodText(args.billingMonth);
  const serviceList = parseServiceNames(args.plan.serviceNames);
  const serviceSummary = serviceList.join(", ") || "Monthly recurring service";
  const description = [serviceSummary, args.plan.description.trim(), periodNote]
    .filter(Boolean)
    .join(" — ");

  const phone =
    args.party.phone?.trim() && isValidPhone(args.party.phone)
      ? normalizePhone(args.party.phone)
      : "";
  // A plan's own template wins; a plan without one uses the company default.
  const planTemplateId = cleanRecurringPlanTemplateId(args.templateIdOverride || args.plan.templateId);
  const template = planTemplateId
    ? { titleKey: planTemplateId, type: systemTemplateById(planTemplateId).type }
    : (args.defaultTemplate ?? (await resolveDefaultCollectionTemplate(args.tenantId)));
  const now = nowIso();
  // Current charges are the plan rate. A one-time previous balance rides on this invoice only.
  const currentCharges = roundPkr(args.plan.monthlyAmount);
  const previousBalanceItems = normalizePreviousBalanceItems(args.plan.previousBalanceItems);
  const previousBalance =
    previousBalanceItems.length > 0
      ? sumPreviousBalanceItems(previousBalanceItems)
      : Math.max(0, roundPkr(args.plan.previousBalance ?? 0));
  const total = roundPkr(currentCharges + previousBalance);

  let receivable: Receivable | null = null;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const referenceNo = args.allocReceivableRef
      ? args.allocReceivableRef()
      : await nextReceivableReference();
    try {
      receivable = await db.receivable.create({
        data: {
          tenantId: args.tenantId,
          referenceNo,
          partyType: "company",
          partyId: args.party.id,
          partyName: args.party.name,
          contactName: args.party.contactName?.trim() ?? "",
          contactEmail: args.party.email?.trim() ?? "",
          contactPhone: phone,
          description,
          projectRef: "",
          workDate: null,
          invoiceDate: args.todayIso,
          taxId: (args.party.ntn || args.party.cnic || "").trim(),
          dueDate: args.dueDate,
          currency: "PKR",
          amountTotal: total,
          previousBalance,
          previousBalanceItems,
          amountPaid: 0,
          taxRate: 0,
          taxAmount: 0,
          status: "invoiced",
          boardPosition: 0,
          boardStage: BOARD_RECURRING_COLUMN,
          recurringPlanId: args.plan.id,
          recurringRunId: args.runId,
          createdBy: args.actorId,
          source: "recurring",
          notes: "",
          tags: "",
          cadence: "once",
          createdAt: now,
          updatedAt: now,
        },
      });
      break;
    } catch (error) {
      if (attempt < 14 && isUniqueKeyConflict(error)) continue;
      throw error;
    }
  }
  if (!receivable)
    throw new Error("Could not allocate a unique Receivable reference.");

  let invoice: { id: string } | null = null;
  let invoiceNo = "";
  try {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      invoiceNo = args.allocCollectionInvoiceNo
        ? args.allocCollectionInvoiceNo()
        : await nextCollectionInvoiceNo();
      try {
        invoice = await db.collectionInvoice.create({
          data: {
            tenantId: args.tenantId,
            invoiceNo,
            receivableId: receivable.id,
            partyId: args.party.id,
            templateId: template.titleKey,
            type: template.type,
            partyName: args.party.name,
            issueDate: args.todayIso,
            dueDate: args.dueDate,
            currency: "PKR",
            subtotal: currentCharges,
            tax: 0,
            previousBalance,
            previousBalanceItems,
            total,
            status: "final",
            version: 1,
            createdBy: args.actorId,
            createdAt: now,
            updatedAt: now,
          },
        });
        break;
      } catch (error) {
        if (attempt < 14 && isUniqueKeyConflict(error)) continue;
        throw error;
      }
    }
    if (!invoice)
      throw new Error("Could not allocate a unique Collection Invoice number.");

    await Promise.all([
      db.collectionInvoiceLine.create({
        data: {
          invoiceId: invoice.id,
          receivableId: receivable.id,
          description: `${serviceSummary}${args.plan.description.trim() ? ` — ${args.plan.description.trim()}` : ""} (${periodNote})`,
          qty: 1,
          rate: currentCharges,
          amount: currentCharges,
        },
      }),
      db.receivableStatusHistory.create({
        data: {
          tenantId: args.tenantId,
          receivableId: receivable.id,
          fromStatus: "",
          toStatus: "invoiced",
          changedBy: args.actorId,
          changedByName: "Recurring invoicing",
          changedAt: now,
          reason: `Recurring invoice ${invoiceNo} generated for ${periodLabel}`,
          via: "system",
        },
      }),
    ]);
    // The previous balance applies to this invoice only, so it never repeats on the next month's invoice.
    if (previousBalance > 0 || previousBalanceItems.length > 0) {
      await db.recurringPlan.update({
        where: { id: args.plan.id },
        data: { previousBalance: 0, previousBalanceItems: [], updatedAt: now },
      });
    }
  } catch (error) {
    // Clean up the newly created receivable if invoice creation failed so retries never leave orphans.
    await db.receivableStatusHistory
      .deleteMany({
        where: { receivableId: receivable.id, tenantId: args.tenantId },
      })
      .catch(() => undefined);
    await db.receivable
      .deleteMany({ where: { id: receivable.id, tenantId: args.tenantId } })
      .catch(() => undefined);
    throw error;
  }

  return {
    receivableId: receivable.id,
    collectionInvoiceId: invoice.id,
    invoiceNo,
    amount: total,
  };
}

export const STALE_GENERATING_LOCK_MS = 5 * 60 * 1000;

export type RecurringChannelResult = {
  outcome: RecurringChannelOutcome;
  message: string;
};

/** How a scheduled (not user-clicked) send is recorded and counted. */
export type ScheduledSendOptions = {
  /** One key per attempt, so a replay of the same attempt is idempotent and a retry is a new send. */
  eventKey: string;
};

export async function sendRecurringSaleEmail(args: {
  tenantId: string;
  documentId: string;
  to: string;
  userId: string;
  scheduled?: ScheduledSendOptions;
  /** CC chosen in the send dialog. Final when set; scheduled sends omit it and get the company default. */
  cc?: string[];
}): Promise<RecurringChannelResult> {
  // `to` may hold several addresses (the client's saved list), comma separated.
  const toChecked = normalizeToList(args.to);
  const toEmail = toChecked.ok ? toChecked.to.join(", ") : "";
  if (!toChecked.ok) {
    return {
      outcome: "skipped",
      message: "Customer has no valid email address.",
    };
  }
  try {
    const draft = await buildDefaultEmailDraft(
      "sale_invoice",
      args.documentId,
      args.tenantId,
    );
    const emailRes = await sendDocumentEmailNow({
      documentType: "sale_invoice",
      documentId: args.documentId,
      to: toEmail,
      subject: draft.subject,
      bodyHtml: draft.bodyHtml,
      bodyText: draft.bodyText,
      userId: args.userId,
      manualResend: !args.scheduled,
      ...(args.cc
        ? {
            cc: args.cc.filter((a) => !toChecked.ok || !toChecked.to.some((t) => t.toLowerCase() === a.toLowerCase())).join(", "),
            ccExplicit: true,
          }
        : {}),
      ...(args.scheduled
        ? { lane: "automation" as const, eventKey: args.scheduled.eventKey, sentByLabel: "scheduler" }
        : {}),
    });
    return {
      outcome: emailRes.ok
        ? "sent"
        : emailRes.status === "skipped"
          ? "skipped"
          : "failed",
      message: emailRes.message,
    };
  } catch (error) {
    return {
      outcome: "failed",
      message: error instanceof Error ? error.message : "Could not send email.",
    };
  }
}

export async function sendRecurringSaleWhatsApp(args: {
  tenantId: string;
  documentId: string;
  partyId: string;
  phone: string;
}): Promise<RecurringChannelResult> {
  const rawPhone = args.phone.trim();
  if (!rawPhone || !isValidPhone(rawPhone)) {
    return {
      outcome: "skipped",
      message: "Customer has no valid WhatsApp phone.",
    };
  }
  try {
    const notice = await loadRecurringWhatsAppNotice().catch(() => DEFAULT_RECURRING_WHATSAPP_NOTICE);
    if ((await loadWhatsAppNoticeGrants(args.tenantId))[notice] !== true) {
      return { outcome: "skipped", message: "The recurring WhatsApp message is not enabled for this company. Choose another on Recurring Invoicing." };
    }
    const waRes = await sendPartyWhatsAppDocuments({
      tenantId: args.tenantId,
      partyId: args.partyId,
      phone: rawPhone,
      documentIds: [args.documentId],
      template: recurringTemplateChoice(notice),
    });
    if (!waRes.ok) return { outcome: "failed", message: waRes.message };
    const rowRes = waRes.results[0];
    const outcome = rowRes?.status ?? "failed";
    return {
      outcome,
      message:
        rowRes?.message ??
        (outcome === "sent"
          ? "Sent via WhatsApp."
          : "WhatsApp dispatch failed."),
    };
  } catch (error) {
    return {
      outcome: "failed",
      message:
        error instanceof Error
          ? error.message
          : "Could not send WhatsApp message.",
    };
  }
}

export async function sendRecurringCollectionChannel(args: {
  invoiceId: string;
  channel: "email" | "whatsapp";
  sentBy: { id: string; name: string };
  recipientOverride?: string;
  /** Email only. CC chosen in the send dialog; final when set. */
  cc?: string[];
  /** Scheduled sends use the automation quota lane; a user's click stays on the manual lane. */
  lane?: "manual" | "automation";
}): Promise<RecurringChannelResult> {
  try {
    let whatsappTemplate: ReturnType<typeof recurringTemplateChoiceForAny> | undefined;
    if (args.channel === "whatsapp") {
      const notice = await loadRecurringWhatsAppNotice().catch(() => DEFAULT_RECURRING_WHATSAPP_NOTICE);
      const invoice = await db.collectionInvoice.findFirst({ where: { id: args.invoiceId } });
      if (!invoice || (await loadWhatsAppNoticeGrants(invoice.tenantId))[notice] !== true) {
        return { outcome: "skipped", message: "The recurring WhatsApp message is not enabled for this company. Choose another on Recurring Invoicing." };
      }
      whatsappTemplate = recurringTemplateChoiceForAny(notice);
    }
    const res = await dispatchCollectionInvoice({
      invoiceId: args.invoiceId,
      channel: args.channel,
      sentBy: args.sentBy,
      recipientOverride: args.recipientOverride,
      ...(args.channel === "email" && args.cc ? { cc: args.cc } : {}),
      whatsappTemplate,
      lane: args.lane,
    });
    if (res.ok) return { outcome: "sent", message: res.message };
    const skipped =
      args.channel === "email"
        ? /no\s+email|no\s+valid\s+email/i.test(res.message)
        : /no\s+valid.*whatsapp|no\s+.*phone|missing.*phone/i.test(res.message);
    return { outcome: skipped ? "skipped" : "failed", message: res.message };
  } catch (error) {
    return {
      outcome: "failed",
      message:
        error instanceof Error
          ? error.message
          : args.channel === "email"
            ? "Could not send email."
            : "Could not send WhatsApp message.",
    };
  }
}

export type BillingRunLock =
  | { acquired: true; runId: string }
  | { acquired: false; existing: RecurringBillingRun | null };

/**
 * Takes the per-plan per-month lock row. The partial unique index on (tenantId, planId, billingMonth) where status
 * is generating or generated makes this atomic: a second caller (a user's click, or the scheduler) loses and
 * gets the existing run back. A 'generating' lock older than STALE_GENERATING_LOCK_MS is treated as a crashed
 * run: it is marked failed and the lock is retaken.
 */
export async function acquireBillingRunLock(args: {
  tenantId: string;
  plan: Pick<RecurringPlan, "id" | "invoiceMode" | "monthlyAmount">;
  billingMonth: string;
  billingDate: string;
  triggeredBy: string;
  triggeredByName: string;
}): Promise<BillingRunLock> {
  const { tenantId, plan, billingMonth } = args;
  const runId = crypto.randomUUID();
  const createLockRow = () =>
    db.recurringBillingRun.create({
      data: {
        id: runId,
        tenantId,
        planId: plan.id,
        billingMonth,
        billingDate: args.billingDate,
        invoiceMode: plan.invoiceMode,
        status: "generating",
        amount: plan.monthlyAmount,
        triggeredBy: args.triggeredBy,
        triggeredByName: args.triggeredByName,
        triggeredAt: nowIso(),
      },
    });
  const findLive = () =>
    db.recurringBillingRun
      .findFirst({
        where: {
          planId: plan.id,
          tenantId,
          billingMonth,
          status: { in: ["generating", "generated"] },
        },
      })
      .catch(() => null);

  try {
    await createLockRow();
    return { acquired: true, runId };
  } catch (error) {
    if (!isUniqueRunConflict(error)) throw error;
    const existing = await findLive();
    const staleLock =
      existing?.status === "generating" &&
      Number.isFinite(Date.parse(existing.triggeredAt)) &&
      Date.now() - Date.parse(existing.triggeredAt) > STALE_GENERATING_LOCK_MS;

    if (staleLock && existing) {
      const cleared = await db.recurringBillingRun
        .updateManyReturning({
          where: { id: existing.id, tenantId, status: "generating" },
          data: {
            status: "failed",
            errorMessage: "Previous generation timed out before completing.",
          },
        })
        .catch(() => []);
      if (cleared.length > 0) {
        try {
          await createLockRow();
          return { acquired: true, runId };
        } catch (retryErr) {
          if (!isUniqueRunConflict(retryErr)) throw retryErr;
        }
      }
    }
    return { acquired: false, existing: existing ?? (await findLive()) };
  }
}
