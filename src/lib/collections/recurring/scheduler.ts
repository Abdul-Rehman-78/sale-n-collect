import "server-only";

import {
  acquireBillingRunLock,
  createRecurringCollectionInvoice,
  normalizePlan,
  normalizeRun,
  revalidateRecurringPaths,
  sendRecurringCollectionChannel,
  sendRecurringSaleEmail,
  sendRecurringSaleWhatsApp,
  type RecurringChannelResult,
} from "@/lib/collections/recurring/engine";
import { recordRecurringDeliveries } from "@/lib/collections/recurring/delivery-log";
import { pendingDeliveryChannels } from "@/lib/collections/recurring/delivery";
import { documentAwaitingFbr } from "@/lib/collections/recurring/fbr-gate";
import {
  currentBusinessDateIso,
  effectiveBillingDateForMonth,
  formatBillingPeriodLabel,
} from "@/lib/collections/recurring/schedule";
import { detectPlanHealthIssues } from "@/lib/collections/recurring/validation";
import { resolveDefaultCollectionTemplate } from "@/lib/collections/print-data";
import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import { audit } from "@/lib/posting";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { partyEmailList } from "@/lib/party-emails";
import { runAsSystem } from "@/lib/system-context";
import type { RecurringChannelOutcome } from "@/types/database";

/**
 * The daily recurring-billing job. The database decides what is due (recurring_billing_due) so an idle day never
 * reaches this code. Each item is re-checked here with the TypeScript schedule rules, then done inside a system
 * run pinned to that item's company.
 *
 *  - generate: a collection plan with no invoice yet this month. Creates the receivable and collection invoice,
 *    then sends it on the channels the plan uses.
 *  - send: an already generated run whose channel has not gone out. For sale-invoice plans this is the ONLY thing
 *    the scheduler does. It never creates, posts or fiscalizes a sale invoice.
 */

export const SCHEDULER_ACTOR_KEY = "recurring-scheduler";
export const SCHEDULER_ACTOR_NAME = "Recurring scheduler";
export const MAX_SEND_ATTEMPTS = 3;
export const DEFAULT_TICK_LIMIT = 25;
/** Leave headroom under the route's 300s limit; unfinished items stay due for the next 10-minute slot. */
export const DEFAULT_TICK_DEADLINE_MS = 240_000;

export type DueItem = {
  kind: "generate" | "send";
  tenant_id: string;
  plan_id: string;
  run_id: string | null;
  billing_month: string;
  billing_date: string;
};

export type TickItemOutcome = {
  kind: DueItem["kind"];
  tenantId: string;
  planId: string;
  runId: string | null;
  status: "generated" | "sent" | "skipped" | "failed" | "deferred";
  message: string;
};

export type TickResult = {
  today: string;
  dryRun: boolean;
  candidates: number;
  generated: number;
  sent: number;
  skipped: number;
  failed: number;
  deferred: number;
  items: TickItemOutcome[];
};

export type TickOptions = {
  limit?: number;
  dryRun?: boolean;
  deadlineMs?: number;
  now?: Date;
};

async function loadDueItems(today: string, limit: number): Promise<DueItem[]> {
  return meterCpu("recurring:tick.due", async (handle) => {
    const { data, error } = await getSupabaseServiceRole().rpc("recurring_billing_due", {
      p_today: today,
      p_limit: limit,
    });
    if (error) throw new Error(`recurring_billing_due failed: ${error.message}`);
    const rows = (data ?? []) as DueItem[];
    handle.meta.rows = rows.length;
    return rows;
  });
}

/**
 * Metered as `recurring:tick`. Its `meta` carries the counts, so an audit can see CPU per item and how a tick split
 * between generating, sending, skipping and failing. No customer names or contacts go into `meta`.
 */
export async function runRecurringSchedulerTick(options: TickOptions = {}): Promise<TickResult> {
  return meterCpu("recurring:tick", async (handle) => {
    const result = await runTick(options);
    handle.meta.dryRun = result.dryRun;
    handle.meta.candidates = result.candidates;
    handle.meta.generated = result.generated;
    handle.meta.sent = result.sent;
    handle.meta.skipped = result.skipped;
    handle.meta.failed = result.failed;
    handle.meta.deferred = result.deferred;
    return result;
  });
}

async function runTick(options: TickOptions): Promise<TickResult> {
  const now = options.now ?? new Date();
  const today = currentBusinessDateIso(now);
  const limit = Math.max(1, Math.min(100, options.limit ?? DEFAULT_TICK_LIMIT));
  const deadline = Date.now() + (options.deadlineMs ?? DEFAULT_TICK_DEADLINE_MS);

  const due = await loadDueItems(today, limit);
  const result: TickResult = {
    today,
    dryRun: options.dryRun === true,
    candidates: due.length,
    generated: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    deferred: 0,
    items: [],
  };

  if (options.dryRun) {
    result.items = due.map((item) => ({
      kind: item.kind,
      tenantId: item.tenant_id,
      planId: item.plan_id,
      runId: item.run_id,
      status: "deferred" as const,
      message: `Would ${item.kind} (billing date ${item.billing_date}).`,
    }));
    return result;
  }

  // Companies one after another, items in order. A company's items share one system run.
  const byTenant = new Map<string, DueItem[]>();
  for (const item of due) {
    const list = byTenant.get(item.tenant_id) ?? [];
    list.push(item);
    byTenant.set(item.tenant_id, list);
  }

  let mutated = false;
  for (const [tenantId, items] of byTenant) {
    await runAsSystem({ tenantId, key: SCHEDULER_ACTOR_KEY, name: SCHEDULER_ACTOR_NAME }, async () => {
      let defaultTemplate: Awaited<ReturnType<typeof resolveDefaultCollectionTemplate>> | undefined;
      for (const item of items) {
        let outcome: TickItemOutcome;
        if (Date.now() > deadline) {
          outcome = tally(item, "deferred", "Out of time for this run; it stays due for the next slot.");
        } else {
          try {
            if (item.kind === "generate" && !defaultTemplate) {
              defaultTemplate = await resolveDefaultCollectionTemplate(tenantId);
            }
            outcome = await meterCpu(`recurring:tick.${item.kind}`, async (handle) => {
              const done =
                item.kind === "generate"
                  ? await generateOne(item, today, defaultTemplate)
                  : await sendOne(item, today);
              handle.meta.status = done.status;
              handle.meta.tenant = tenantId;
              // A fixed code (never the message text, which can carry names) so the next audit can group failures.
              if (done.status === "failed") handle.meta.reason = failureReason(done.message);
              return done;
            });
          } catch (error) {
            console.error(`[recurring-scheduler] ${item.kind} failed`, item.plan_id, error);
            outcome = tally(item, "failed", error instanceof Error ? error.message : "Unexpected error.");
          }
        }
        if (outcome.status === "generated" || outcome.status === "sent" || outcome.status === "failed") mutated = true;
        result[
          outcome.status === "generated"
            ? "generated"
            : outcome.status === "sent"
              ? "sent"
              : outcome.status === "skipped"
                ? "skipped"
                : outcome.status === "deferred"
                  ? "deferred"
                  : "failed"
        ] += 1;
        result.items.push(outcome);
      }
    });
  }

  if (mutated) revalidateRecurringPaths();
  return result;
}

/**
 * Meters the channel sends of one item as `recurring:tick.deliver`. The Chromium render, when a PDF is not already
 * cached, appears under it as `pdf:html` (read the nested row; its Chromium CPU is in childCpuMs).
 */
async function meterDeliver<T>(channels: [boolean, boolean], run: () => Promise<T>): Promise<T> {
  return meterCpu("recurring:tick.deliver", async (handle) => {
    handle.meta.email = channels[0];
    handle.meta.whatsapp = channels[1];
    return run();
  });
}

function tally(item: DueItem, status: TickItemOutcome["status"], message: string, runId?: string | null): TickItemOutcome {
  return {
    kind: item.kind,
    tenantId: item.tenant_id,
    planId: item.plan_id,
    runId: runId ?? item.run_id,
    status,
    message,
  };
}

function channelsLabel(email: RecurringChannelOutcome, whatsapp: RecurringChannelOutcome): string {
  const parts: string[] = [];
  if (email !== "not_applicable") parts.push(`email ${email}`);
  if (whatsapp !== "not_applicable") parts.push(`WhatsApp ${whatsapp}`);
  return parts.join(", ") || "no delivery channel";
}

/** Records a run row that blocks nothing (the unique index only covers generating/generated) but counts as an attempt. */
async function recordNonRun(
  status: "skipped" | "failed",
  args: {
    tenantId: string;
    plan: { id: string; invoiceMode: "sale_invoice" | "collection_receivable"; monthlyAmount: number };
    billingMonth: string;
    billingDate: string;
    reason: string;
  },
): Promise<void> {
  await db.recurringBillingRun.create({
    data: {
      id: crypto.randomUUID(),
      tenantId: args.tenantId,
      planId: args.plan.id,
      billingMonth: args.billingMonth,
      billingDate: args.billingDate,
      invoiceMode: args.plan.invoiceMode,
      status,
      amount: args.plan.monthlyAmount,
      errorMessage: args.reason,
      triggeredBy: `system:${SCHEDULER_ACTOR_KEY}`,
      triggeredByName: SCHEDULER_ACTOR_NAME,
      triggeredAt: nowIso(),
    },
  });
}

async function generateOne(
  item: DueItem,
  today: string,
  defaultTemplate: Awaited<ReturnType<typeof resolveDefaultCollectionTemplate>> | undefined,
): Promise<TickItemOutcome> {
  const tenantId = item.tenant_id;
  const billingMonth = today.slice(0, 7);
  const rawPlan = await db.recurringPlan.findFirst({ where: { id: item.plan_id, tenantId } });
  if (!rawPlan) return tally(item, "skipped", "Plan no longer exists.");
  const plan = normalizePlan(rawPlan);
  if (plan.status !== "active") return tally(item, "skipped", `Plan is ${plan.status}.`);
  // The scheduler never generates a sale invoice, whatever the database says.
  if (plan.invoiceMode !== "collection_receivable") {
    return tally(item, "skipped", "Sale-invoice plans are not generated automatically.");
  }

  // The TypeScript rules are the authority; the SQL gate is only a cheap pre-filter.
  const effectiveDate = effectiveBillingDateForMonth(plan, billingMonth);
  if (!effectiveDate || effectiveDate > today) {
    return tally(item, "skipped", `Not due yet for ${formatBillingPeriodLabel(billingMonth)}.`);
  }

  const party = plan.partyId
    ? await db.party.findFirst({ where: { id: plan.partyId, tenantId, kind: "customer" } })
    : null;
  const issues = detectPlanHealthIssues({
    plan: { partyId: plan.partyId, invoiceMode: plan.invoiceMode, serviceNames: plan.serviceNames },
    services: [],
    existingPartyIds: party ? new Set([party.id]) : new Set(),
    existingServiceItemIds: new Set(),
  });
  if (issues.length || !party) {
    const reason = issues.join(" ") || "Customer or service is missing.";
    await recordNonRun("skipped", { tenantId, plan, billingMonth, billingDate: effectiveDate, reason });
    await audit("recurring_plan", plan.id, "skipped", {
      actorId: `system:${SCHEDULER_ACTOR_KEY}`,
      actorName: SCHEDULER_ACTOR_NAME,
      billingMonth,
      reason,
    });
    return tally(item, "skipped", reason);
  }

  const lock = await acquireBillingRunLock({
    tenantId,
    plan,
    billingMonth,
    billingDate: effectiveDate,
    triggeredBy: `system:${SCHEDULER_ACTOR_KEY}`,
    triggeredByName: SCHEDULER_ACTOR_NAME,
  });
  if (!lock.acquired) {
    return tally(item, "skipped", "Already generated for this month.", lock.existing?.id ?? null);
  }
  const runId = lock.runId;
  const actor = { id: `system:${SCHEDULER_ACTOR_KEY}`, name: SCHEDULER_ACTOR_NAME };

  try {
    const created = await createRecurringCollectionInvoice({
      tenantId,
      plan,
      party,
      todayIso: today,
      dueDate: effectiveDate,
      billingMonth,
      runId,
      actorId: actor.id,
      defaultTemplate,
    });

    let emailOutcome: RecurringChannelOutcome = "not_applicable";
    let emailMessage = "";
    let whatsappOutcome: RecurringChannelOutcome = "not_applicable";
    let whatsappMessage = "";
    const sending = plan.sendEmailOnPost || plan.sendWhatsAppOnPost;
    if (sending) {
      const [emailRes, waRes] = await meterDeliver(
        [plan.sendEmailOnPost, plan.sendWhatsAppOnPost],
        () =>
          Promise.all([
            plan.sendEmailOnPost
              ? sendRecurringCollectionChannel({
                  invoiceId: created.collectionInvoiceId,
                  channel: "email",
                  sentBy: actor,
                  lane: "automation",
                })
              : Promise.resolve(null),
            plan.sendWhatsAppOnPost
              ? sendRecurringCollectionChannel({
                  invoiceId: created.collectionInvoiceId,
                  channel: "whatsapp",
                  sentBy: actor,
                })
              : Promise.resolve(null),
          ]),
      );
      if (emailRes) ({ outcome: emailOutcome, message: emailMessage } = emailRes);
      if (waRes) ({ outcome: whatsappOutcome, message: whatsappMessage } = waRes);
      await recordRecurringDeliveries(
        tenantId,
        {
          runId,
          planId: plan.id,
          partyName: party.name,
          invoiceMode: plan.invoiceMode,
          billingMonth,
          documentNo: created.invoiceNo,
          trigger: "scheduler",
          actorName: actor.name,
          attempt: 1,
        },
        [
          { channel: "email", result: emailRes, recipient: party.email ?? "" },
          { channel: "whatsapp", result: waRes, recipient: party.phone ?? "" },
        ],
      );
    }

    await Promise.all([
      db.recurringBillingRun.update({
        where: { id: runId },
        data: {
          status: "generated",
          documentNo: created.invoiceNo,
          receivableId: created.receivableId,
          collectionInvoiceId: created.collectionInvoiceId,
          amount: created.amount,
          emailOutcome,
          emailMessage,
          whatsappOutcome,
          whatsappMessage,
          sendAttempts: sending ? 1 : 0,
          lastAttemptAt: sending ? nowIso() : null,
          errorMessage: "",
        },
      }),
      audit("recurring_plan", plan.id, "generated", {
        actorId: actor.id,
        actorName: actor.name,
        billingMonth,
        scheduled: true,
        invoiceMode: plan.invoiceMode,
        documentNo: created.invoiceNo,
        receivableId: created.receivableId,
        amount: created.amount,
        emailOutcome,
        whatsappOutcome,
      }),
    ]);
    return tally(
      item,
      "generated",
      `${created.invoiceNo} generated for ${formatBillingPeriodLabel(billingMonth)}; ${channelsLabel(emailOutcome, whatsappOutcome)}.`,
      runId,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate recurring invoice.";
    await Promise.all([
      db.recurringBillingRun.update({ where: { id: runId }, data: { status: "failed", errorMessage: message } }),
      audit("recurring_plan", plan.id, "generation_failed", {
        actorId: actor.id,
        actorName: actor.name,
        billingMonth,
        scheduled: true,
        error: message,
      }),
    ]);
    return tally(item, "failed", message, runId);
  }
}

/** Short, fixed failure code for the meter. */
function failureReason(message: string | undefined): string {
  const text = (message ?? "").toLowerCase();
  if (/23505|duplicate key|unique constraint/.test(text)) return "unique-conflict";
  if (/lock/.test(text)) return "lock";
  if (/plan/.test(text)) return "plan";
  if (/party|customer/.test(text)) return "party";
  if (/render|pdf/.test(text)) return "render";
  return "other";
}

async function sendOne(item: DueItem, today: string): Promise<TickItemOutcome> {
  const tenantId = item.tenant_id;
  if (!item.run_id) return tally(item, "skipped", "No run to send.");
  const rawRun = await db.recurringBillingRun.findFirst({ where: { id: item.run_id, tenantId } });
  if (!rawRun) return tally(item, "skipped", "Run no longer exists.");
  const run = normalizeRun(rawRun);
  if (run.status !== "generated") return tally(item, "skipped", "Run is not generated.");
  if ((run.sendAttempts ?? 0) >= MAX_SEND_ATTEMPTS) {
    return tally(item, "skipped", `Already tried ${MAX_SEND_ATTEMPTS} times; resend from the Invoices tab.`);
  }

  const rawPlan = await db.recurringPlan.findFirst({ where: { id: run.planId, tenantId } });
  if (!rawPlan) return tally(item, "skipped", "Plan no longer exists.");
  const plan = normalizePlan(rawPlan);
  if (plan.status !== "active") return tally(item, "skipped", `Plan is ${plan.status}.`);

  const pending = pendingDeliveryChannels(plan, run, today);
  if (!pending.email && !pending.whatsapp) return tally(item, "skipped", "Nothing left to send.");

  const party = await db.party.findFirst({ where: { id: plan.partyId, tenantId } });
  if (!party) return tally(item, "skipped", "Customer was not found.");

  // Sale invoices: only a posted invoice FBR has accepted may go out. Never fiscalize here.
  if (run.invoiceMode === "sale_invoice") {
    if (!run.documentId) return tally(item, "skipped", "No sale invoice is linked to this run.");
    const doc = await db.document.findFirst({
      where: { id: run.documentId },
      select: "id,status,cancelled,fbrStatus",
    });
    if (!doc || doc.cancelled) return tally(item, "skipped", "The sale invoice no longer exists or was cancelled.");
    if (doc.status !== "posted") return tally(item, "skipped", "The sale invoice is not posted.");
    if ((plan.submitToFbr && doc.fbrStatus !== "fiscalized") || (await documentAwaitingFbr(run.documentId))) {
      return tally(item, "skipped", "Waiting for FBR to accept the invoice.");
    }
  } else if (!run.collectionInvoiceId) {
    return tally(item, "skipped", "No collection invoice is linked to this run.");
  }

  // Claim this attempt. Two overlapping ticks cannot both pass: the attempt counter is compared and swapped.
  const attempt = (run.sendAttempts ?? 0) + 1;
  const claimed = await db.recurringBillingRun.updateManyReturning({
    where: { id: run.id, tenantId, status: "generated", sendAttempts: run.sendAttempts ?? 0 },
    data: { sendAttempts: attempt, lastAttemptAt: nowIso() },
  });
  if (claimed.length === 0) return tally(item, "skipped", "Another run is already sending this invoice.");

  const actor = { id: `system:${SCHEDULER_ACTOR_KEY}`, name: SCHEDULER_ACTOR_NAME };
  const none = null;
  let emailRes: RecurringChannelResult | null = null;
  let waRes: RecurringChannelResult | null = null;

  if (run.invoiceMode === "sale_invoice") {
    const documentId = run.documentId as string;
    [emailRes, waRes] = await meterDeliver([pending.email, pending.whatsapp], () =>
      Promise.all([
        pending.email
          ? sendRecurringSaleEmail({
              tenantId,
              documentId,
              to: partyEmailList(party).join(", "),
              userId: actor.id,
              scheduled: { eventKey: `scheduler:${run.id}:${attempt}` },
            })
          : Promise.resolve(none),
        pending.whatsapp
          ? sendRecurringSaleWhatsApp({ tenantId, documentId, partyId: party.id, phone: party.phone ?? "" })
          : Promise.resolve(none),
      ]),
    );
  } else {
    const invoiceId = run.collectionInvoiceId as string;
    [emailRes, waRes] = await meterDeliver([pending.email, pending.whatsapp], () =>
      Promise.all([
        pending.email
          ? sendRecurringCollectionChannel({ invoiceId, channel: "email", sentBy: actor, lane: "automation" })
          : Promise.resolve(none),
        pending.whatsapp
          ? sendRecurringCollectionChannel({ invoiceId, channel: "whatsapp", sentBy: actor })
          : Promise.resolve(none),
      ]),
    );
  }

  await recordRecurringDeliveries(
    tenantId,
    {
      runId: run.id,
      planId: plan.id,
      partyName: party.name,
      invoiceMode: run.invoiceMode,
      billingMonth: run.billingMonth,
      documentNo: run.documentNo,
      trigger: "scheduler",
      actorName: actor.name,
      attempt,
    },
    [
      { channel: "email", result: emailRes, recipient: party.email ?? "" },
      { channel: "whatsapp", result: waRes, recipient: party.phone ?? "" },
    ],
  );

  await Promise.all([
    db.recurringBillingRun.update({
      where: { id: run.id },
      data: {
        ...(emailRes ? { emailOutcome: emailRes.outcome, emailMessage: emailRes.message } : {}),
        ...(waRes ? { whatsappOutcome: waRes.outcome, whatsappMessage: waRes.message } : {}),
      },
    }),
    audit("recurring_plan", plan.id, "invoice_sent", {
      actorId: actor.id,
      actorName: actor.name,
      scheduled: true,
      attempt,
      runId: run.id,
      billingMonth: run.billingMonth,
      email: emailRes?.outcome ?? null,
      whatsapp: waRes?.outcome ?? null,
    }),
  ]);

  const outcomes = [emailRes?.outcome, waRes?.outcome].filter(Boolean);
  const label = channelsLabel(emailRes?.outcome ?? "not_applicable", waRes?.outcome ?? "not_applicable");
  if (outcomes.length > 0 && outcomes.every((o) => o === "sent")) {
    return tally(item, "sent", `${run.documentNo || run.billingMonth}: ${label}.`, run.id);
  }
  const reason = [emailRes, waRes].find((r) => r && r.outcome !== "sent")?.message ?? label;
  return tally(item, outcomes.includes("failed") ? "failed" : "skipped", `${label}. ${reason}`, run.id);
}
