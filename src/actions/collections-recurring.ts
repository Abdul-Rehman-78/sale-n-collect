"use server";

import { normalizeCcList } from "@/lib/document-email/recipients";
import { revalidatePath } from "next/cache";
import { documentHref } from "@/lib/document-routes";
import { loadReceivableSettingsForEntry } from "@/actions/collection-receivable-settings";
import { BOARD_RECURRING_COLUMN } from "@/lib/collections/board";
import { roundPkr } from "@/lib/collections/merge-invoices";
import { ensureCollectionClientParty } from "@/lib/collections/party-sync";
import { resolveDefaultCollectionTemplate } from "@/lib/collections/print-data";
import { cleanRecurringPlanTemplateId } from "@/lib/collections/templates";
import {
  formatCollectionInvoiceNo,
  maxReferenceSequence,
} from "@/lib/collections/reference-sequence";
import { loadCollectionsSettings } from "@/lib/collections/settings";
import { chunkArray, findAllPaged } from "@/lib/collections/recurring/db-paged";
import { loadCollectionsSequenceMax } from "@/lib/collections/numbering";
import {
  acquireBillingRunLock,
  createRecurringCollectionInvoice,
  normalizePlan,
  normalizeRun,
  normalizeService,
  revalidateRecurringPaths,
  sendRecurringCollectionChannel,
  sendRecurringSaleEmail,
  sendRecurringSaleWhatsApp,
  type RecurringChannelResult,
} from "@/lib/collections/recurring/engine";
import { recordRecurringDeliveries } from "@/lib/collections/recurring/delivery-log";
import {
  partitionRecurringQueues,
  pendingDeliveryChannels,
} from "@/lib/collections/recurring/delivery";
import { documentAwaitingFbr } from "@/lib/collections/recurring/fbr-gate";
import {
  normalizePreviousBalanceItems,
  validatePreviousBalanceItems,
  type PreviousBalanceItem,
} from "@/lib/collections/previous-balance";
import {
  currentBusinessDateIso,
  effectiveBillingDateForMonth,
  effectiveInvoiceBreakdown,
  evaluatePlanSchedule,
  formatBillingPeriodLabel,
  formatScheduleLabel,
  isWithinEarlyWindow,
  servicePeriodText,
} from "@/lib/collections/recurring/schedule";
import { partyEmailList } from "@/lib/party-emails";
import type {
  GenerateRecurringResult,
  RecurringCatalogServiceOption,
  RecurringBillingChannel,
  RecurringCustomerOption,
  RecurringInvoiceRow,
  RecurringOverviewSummary,
  RecurringPlanAuditItem,
  RecurringPlanHistoryData,
  RecurringPlanHistoryRun,
  RecurringPlanInput,
  RecurringPlanRow,
  RecurringWorkspaceData,
} from "@/lib/collections/recurring/types";
import {
  bulkRecurringFromReceivablesSchema,
  computeSalePlanTotals,
  detectPlanHealthIssues,
  saveRecurringPlanSchema,
} from "@/lib/collections/recurring/validation";
import {
  contactPhoneForSave,
  normalizeTaxId,
  planRecurringBatch,
  type BulkRecurringFromReceivablesInput,
  type BulkRecurringPlansResult,
  type BulkRecurringSkipped,
} from "@/lib/collections/recurring/bulk-from-receivables";
import { linkPostedSalesDocumentWithResult } from "@/lib/collections/sales-link";
import { outstandingOf } from "@/lib/collections/status";
import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { isDocumentNumberConflict } from "@/lib/document-post-plan";
import { DEFAULT_LINE_UOM } from "@/lib/documents";
import { fiscalizeInvoice } from "@/lib/fbr";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { freshInvoicePermissions } from "@/lib/fiscalize-approval";
import { nowIso } from "@/lib/format";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { PREFIX } from "@/lib/nav";
import {
  dedupeParties,
  filterPartiesForDocumentEditor,
} from "@/lib/party-utils";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import { hasPermission } from "@/lib/permissions/require";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { audit, commitDocumentPost, nextNumber } from "@/lib/posting";
import { requireTenantId } from "@/lib/tenant-scope";
import {
  describeRecurringWhatsAppNotice,
  isRecurringWhatsAppNotice,
  listRecurringWhatsAppTemplateOptions,
  loadRecurringWhatsAppNotice,
  saveRecurringWhatsAppNotice,
  type RecurringWhatsAppTemplateOption,
} from "@/lib/collections/recurring/whatsapp-template";
import { loadWhatsAppNoticeGrants } from "@/lib/collections/whatsapp-billing/notice-grants";
import type {
  Document,
  Party,
  Receivable,
  RecurringBillingRun,
  RecurringChannelOutcome,
  RecurringFbrOutcome,
  RecurringPlan,
  RecurringPlanService,
  RecurringPlanStatus,
} from "@/types/database";

function isMissingRecurringSchema(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return (
    /RecurringPlan|RecurringPlanService|RecurringBillingRun/i.test(text) &&
    /PGRST205|42P01|schema cache|does not exist/i.test(text)
  );
}


async function canUserFiscalizeDirect(
  userId: string,
  permissions: Awaited<
    ReturnType<typeof requireSessionPermissions>
  >["permissions"],
): Promise<boolean> {
  if (permissions.isSuperadminBypass) return true;
  const fresh = await freshInvoicePermissions(userId);
  return canApproveSaleInvoices(fresh);
}

function emptyOverviewSummary(
  todayIso: string,
  schemaReady = true,
): RecurringOverviewSummary {
  const currentMonth = todayIso.slice(0, 7);
  return {
    schemaReady,
    currentMonth,
    currentMonthLabel: formatBillingPeriodLabel(currentMonth),
    activeCount: 0,
    pausedCount: 0,
    cancelledCount: 0,
    dueCount: 0,
    dueAmount: 0,
    flaggedDueCount: 0,
    flaggedTotalCount: 0,
    upcoming30Count: 0,
    upcoming7Count: 0,
    upcoming7Amount: 0,
    pendingFbrCount: 0,
    monthlyRecurringTotal: 0,
  };
}

function resolveLiveRunFbrOutcome(
  run: RecurringBillingRun,
  liveDoc: { fbrStatus: string; cancelled: boolean } | undefined,
): RecurringFbrOutcome {
  if (run.invoiceMode !== "sale_invoice" || run.status !== "generated")
    return run.fbrOutcome;
  if (!liveDoc) return run.fbrOutcome;
  if (liveDoc.cancelled) return "not_applicable";
  if (liveDoc.fbrStatus === "fiscalized") return "fiscalized";
  if (liveDoc.fbrStatus === "failed") return "failed";
  return run.fbrOutcome;
}

type BuildWorkspaceBootstrap = {
  rawPlans: RecurringPlan[];
  rawServices: RecurringPlanService[];
  rawRuns: RecurringBillingRun[];
  parties: Party[];
  serviceItems: Array<{
    id: string;
    sku: string;
    name: string;
    hsCode: string;
    uomId: string;
    saleRate: number;
    taxRate: number | null;
  }>;
};

async function fetchWorkspaceCollections(): Promise<BuildWorkspaceBootstrap> {
  const [rawPlans, rawServices, rawRuns, parties, serviceItems] =
    await Promise.all([
      findAllPaged((range) =>
        db.recurringPlan.findMany({ orderBy: { createdAt: "desc" }, range }),
      ),
      findAllPaged((range) =>
        db.recurringPlanService.findMany({
          orderBy: { sortOrder: "asc" },
          range,
        }),
      ),
      findAllPaged((range) =>
        db.recurringBillingRun.findMany({
          orderBy: { triggeredAt: "desc" },
          range,
        }),
      ),
      findAllPaged((range) =>
        db.party.findMany({
          where: { kind: "customer" },
          select: "id,tenantId,kind,name,email,additionalEmails,phone,ntn,cnic,registrationType",
          orderBy: { name: "asc" },
          range,
        }),
      ),
      findAllPaged((range) =>
        db.item.findMany({
          where: { itemType: "service" },
          select: "id,sku,name,hsCode,uomId,saleRate,taxRate",
          orderBy: { name: "asc" },
          range,
        }),
      ),
    ]);
  return { rawPlans, rawServices, rawRuns, parties, serviceItems };
}

async function buildWorkspaceData(
  preloaded?: BuildWorkspaceBootstrap,
): Promise<{
  summary: RecurringOverviewSummary;
  rows: RecurringPlanRow[];
  today: string;
  currentMonth: string;
  currentMonthLabel: string;
  parties: Party[];
  serviceItems: BuildWorkspaceBootstrap["serviceItems"];
}> {
  const today = currentBusinessDateIso();
  const currentMonth = today.slice(0, 7);
  const currentMonthLabel = formatBillingPeriodLabel(currentMonth);

  const { rawPlans, rawServices, rawRuns, parties, serviceItems } =
    preloaded ?? (await fetchWorkspaceCollections());

  const plans = rawPlans.map(normalizePlan);
  const services = rawServices.map(normalizeService);
  const runs = rawRuns.map(normalizeRun);

  // Also check live FBR status on any sale_invoice runs whose outcome was pending_submission or failed.
  const pendingDocIds = [
    ...new Set(
      runs
        .filter(
          (r) =>
            r.status === "generated" &&
            r.invoiceMode === "sale_invoice" &&
            r.documentId &&
            (r.fbrOutcome === "pending_submission" ||
              r.fbrOutcome === "failed"),
        )
        .map((r) => r.documentId!)
        .filter(Boolean),
    ),
  ];
  const liveDocChunks = pendingDocIds.length
    ? await Promise.all(
        chunkArray(pendingDocIds, 100).map((chunk) =>
          db.document.findMany({
            where: { id: { in: chunk } },
            select: "id,status,fbrStatus,cancelled",
          }),
        ),
      )
    : [];
  const docById = new Map(liveDocChunks.flat().map((d) => [d.id, d]));

  const partyById = new Map(parties.map((p) => [p.id, p]));
  const existingPartyIds = new Set(parties.map((p) => p.id));
  const existingServiceItemIds = new Set(serviceItems.map((i) => i.id));

  const servicesByPlan = new Map<string, RecurringPlanService[]>();
  for (const svc of services) {
    const list = servicesByPlan.get(svc.planId) ?? [];
    list.push(svc);
    servicesByPlan.set(svc.planId, list);
  }

  const runsByPlan = new Map<string, RecurringBillingRun[]>();
  const generatedMonthsByPlan = new Map<string, Set<string>>();
  for (const rawRun of runs) {
    const liveDoc = rawRun.documentId
      ? docById.get(rawRun.documentId)
      : undefined;
    const run: RecurringBillingRun = {
      ...rawRun,
      fbrOutcome: resolveLiveRunFbrOutcome(rawRun, liveDoc),
    };
    const list = runsByPlan.get(run.planId) ?? [];
    list.push(run);
    runsByPlan.set(run.planId, list);
    if (run.status === "generated" || run.status === "generating") {
      const set = generatedMonthsByPlan.get(run.planId) ?? new Set<string>();
      set.add(run.billingMonth);
      generatedMonthsByPlan.set(run.planId, set);
    }
  }

  let activeCount = 0;
  let pausedCount = 0;
  let cancelledCount = 0;
  let dueCount = 0;
  let dueAmount = 0;
  let flaggedDueCount = 0;
  let flaggedTotalCount = 0;
  let upcoming30Count = 0;
  let upcoming7Count = 0;
  let upcoming7Amount = 0;
  let monthlyRecurringTotal = 0;

  const rows: RecurringPlanRow[] = plans.map((plan) => {
    const planServices = servicesByPlan.get(plan.id) ?? [];
    const planRuns = runsByPlan.get(plan.id) ?? [];
    const generatedMonths =
      generatedMonthsByPlan.get(plan.id) ?? new Set<string>();
    const schedule = evaluatePlanSchedule(plan, generatedMonths, today);
    const healthIssues = detectPlanHealthIssues({
      plan: {
        partyId: plan.partyId,
        invoiceMode: plan.invoiceMode,
        serviceNames: plan.serviceNames,
      },
      services: planServices.map((s) => ({
        itemId: s.itemId,
        itemName: s.itemName,
      })),
      existingPartyIds,
      existingServiceItemIds,
    });
    const party = partyById.get(plan.partyId);
    const serviceNamesList =
      plan.invoiceMode === "sale_invoice"
        ? planServices.map((s) => s.itemName || s.description).filter(Boolean)
        : plan.serviceNames;
    const serviceSummary = serviceNamesList.length
      ? serviceNamesList.join(", ")
      : "—";

    const hasPendingFbrRun = planRuns.some(
      (r) =>
        r.status === "generated" &&
        r.invoiceMode === "sale_invoice" &&
        Boolean(r.documentId) &&
        (r.fbrOutcome === "pending_submission" || r.fbrOutcome === "failed"),
    );

    if (healthIssues.length > 0) flaggedTotalCount += 1;

    if (plan.status === "active") {
      activeCount += 1;
      monthlyRecurringTotal = roundPkr(
        monthlyRecurringTotal + plan.monthlyAmount,
      );
      const nextBillTotal = effectiveInvoiceBreakdown(plan).total;
      if (schedule.isDueNow) {
        dueCount += 1;
        dueAmount = roundPkr(dueAmount + nextBillTotal);
        if (healthIssues.length) flaggedDueCount += 1;
      }
      if (schedule.dueWithin30Days) {
        upcoming30Count += 1;
      }
      if (schedule.dueWithin7Days) {
        upcoming7Count += 1;
        upcoming7Amount = roundPkr(upcoming7Amount + nextBillTotal);
      }
    } else if (plan.status === "paused") {
      pausedCount += 1;
    } else {
      cancelledCount += 1;
    }

    const lastGeneratedRun =
      planRuns.find((r) => r.status === "generated") ?? null;
    const pendingChannels = pendingDeliveryChannels(
      plan,
      lastGeneratedRun,
      today,
    );
    const pendingRun =
      pendingChannels.email || pendingChannels.whatsapp
        ? lastGeneratedRun
        : null;

    return {
      ...plan,
      partyName: party?.name?.trim() || plan.partyName,
      services: planServices,
      serviceSummary,
      scheduleLabel: formatScheduleLabel(
        plan.billingDay,
        plan.isLastDayOfMonth,
      ),
      isDueNow: schedule.isDueNow,
      dueMonth: schedule.dueMonth,
      dueDate: schedule.dueDate,
      nextBillingDate: schedule.nextBillingDate,
      daysUntilNext: schedule.daysUntilNext,
      dueWithin30Days: schedule.dueWithin30Days,
      dueWithin7Days: schedule.dueWithin7Days,
      healthIssues,
      hasHealthIssues: healthIssues.length > 0,
      hasPendingFbrRun,
      generatedCount: planRuns.filter((r) => r.status === "generated").length,
      lastRun: planRuns[0] ?? null,
      lastGeneratedRun,
      pendingRun,
      pendingChannels,
      customerEmail: party?.email?.trim() ?? "",
      customerEmails: partyEmailList(party),
      customerPhone: party?.phone?.trim() ?? "",
    };
  });

  let pendingFbrCount = 0;
  for (const run of runs) {
    if (
      run.status !== "generated" ||
      run.invoiceMode !== "sale_invoice" ||
      !run.documentId
    )
      continue;
    if (
      run.fbrOutcome === "pending_submission" ||
      run.fbrOutcome === "failed"
    ) {
      const liveDoc = docById.get(run.documentId);
      if (liveDoc && !liveDoc.cancelled && liveDoc.fbrStatus !== "fiscalized") {
        pendingFbrCount += 1;
      }
    }
  }

  return {
    today,
    currentMonth,
    currentMonthLabel,
    parties,
    serviceItems,
    rows,
    summary: {
      schemaReady: true,
      currentMonth,
      currentMonthLabel,
      activeCount,
      pausedCount,
      cancelledCount,
      dueCount,
      dueAmount,
      flaggedDueCount,
      flaggedTotalCount,
      upcoming30Count,
      upcoming7Count,
      upcoming7Amount,
      pendingFbrCount,
      monthlyRecurringTotal,
    },
  };
}

/** Generated recurring invoices with their receivable state (outstanding, due, send outcomes). */
function fbrFixFor(args: {
  message: string;
  partyId: string;
  tenantId: string;
  isSuperadmin: boolean;
  documentId: string | null;
  documentNo: string;
}): RecurringInvoiceRow["fbrFix"] {
  const text = args.message.toLowerCase();
  if (/token|bearer/.test(text)) {
    return args.isSuperadmin
      ? {
          label: "Open FBR settings",
          href: `/superadmin/companies/${encodeURIComponent(args.tenantId)}?tab=fbr`,
          note: "Save the production token, then retry.",
        }
      : {
          label: "Ask your platform admin",
          href: null,
          note: "Only the platform admin can save the company's FBR production token. Then retry.",
        };
  }
  if (/buyer|customer|ntn|cnic|address|province|registration/.test(text)) {
    return {
      label: "Update customer",
      href: `/maintain/clients?id=${encodeURIComponent(args.partyId)}`,
      note: "Fix the customer's details, then retry.",
    };
  }
  if (args.documentId && args.documentNo) {
    return {
      label: "Open invoice",
      href: documentHref("sale_invoice", {
        id: args.documentId,
        number: args.documentNo,
      }),
      note: "Review the invoice, then retry.",
    };
  }
  return null;
}

export async function listRecurringInvoices(
  input: { channel?: RecurringBillingChannel | "all"; limit?: number } = {},
): Promise<RecurringInvoiceRow[]> {
  return meterCpu("action:collections-recurring.invoices", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.view" as PermissionKey,
      ctx.permissions,
    );
    try {
      const tenantId = await requireTenantId("RecurringBillingRun");
      const limit = Math.min(Math.max(Math.trunc(input.limit ?? 300), 1), 1000);
      const channel = input.channel ?? "all";

      const rawPlans = await findAllPaged((range) =>
        db.recurringPlan.findMany({
          select:
            "id,partyId,partyName,sendEmailOnPost,sendWhatsAppOnPost,postingBehavior",
          range,
        }),
      );
      const planById = new Map(rawPlans.map((plan) => [plan.id, plan]));

      let rawRuns: RecurringBillingRun[] = [];
      if (channel === "email" || channel === "whatsapp") {
        const channelPlanIds = rawPlans
          .filter((p) =>
            channel === "email"
              ? Boolean(p.sendEmailOnPost)
              : Boolean(p.sendWhatsAppOnPost),
          )
          .map((p) => p.id);
        if (channelPlanIds.length === 0) return [];
        if (channelPlanIds.length <= 200) {
          rawRuns = await db.recurringBillingRun.findMany({
            where: { status: "generated", planId: { in: channelPlanIds } },
            orderBy: { triggeredAt: "desc" },
            range: { from: 0, to: limit - 1 },
          });
        } else {
          const allowed = new Set(channelPlanIds);
          for (
            let from = 0;
            from < 20_000 && rawRuns.length < limit;
            from += 1000
          ) {
            const page = await db.recurringBillingRun.findMany({
              where: { status: "generated" },
              orderBy: { triggeredAt: "desc" },
              range: { from, to: from + 999 },
            });
            for (const run of page) {
              if (allowed.has(run.planId)) {
                rawRuns.push(run);
                if (rawRuns.length >= limit) break;
              }
            }
            if (page.length < 1000) break;
          }
        }
      } else {
        rawRuns = await db.recurringBillingRun.findMany({
          where: { status: "generated" },
          orderBy: { triggeredAt: "desc" },
          range: { from: 0, to: limit - 1 },
        });
      }

      if (rawRuns.length === 0) return [];

      const receivableIds = [
        ...new Set(
          rawRuns
            .map((run) => run.receivableId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const saleDocIds = [
        ...new Set(
          rawRuns
            .filter(
              (run) => run.invoiceMode === "sale_invoice" && run.documentId,
            )
            .map((run) => run.documentId as string),
        ),
      ];
      const partyIds = [
        ...new Set(
          rawRuns
            .map((run) => planById.get(run.planId)?.partyId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      const [receivableChunks, docChunks, partyChunks] = await Promise.all([
        receivableIds.length
          ? Promise.all(
              chunkArray(receivableIds, 100).map((chunk) =>
                db.receivable.findMany({
                  where: { id: { in: chunk }, deletedAt: null },
                }),
              ),
            )
          : Promise.resolve([] as Receivable[][]),
        saleDocIds.length
          ? Promise.all(
              chunkArray(saleDocIds, 100).map((chunk) =>
                db.document.findMany({
                  where: { id: { in: chunk } },
                  select: "id,status,fbrStatus,cancelled",
                }),
              ),
            )
          : Promise.resolve(
              [] as Array<
                Pick<Document, "id" | "status" | "fbrStatus" | "cancelled">[]
              >,
            ),
        partyIds.length
          ? Promise.all(
              chunkArray(partyIds, 100).map((chunk) =>
                db.party.findMany({
                  where: { id: { in: chunk } },
                  select: "id,email,additionalEmails,phone",
                }),
              ),
            )
          : Promise.resolve(
              [] as Array<Pick<Party, "id" | "email" | "additionalEmails" | "phone">[]>,
            ),
      ]);

      const receivables = new Map<string, Receivable>(
        receivableChunks.flat().map((row) => [row.id, row]),
      );
      const fbrDocById = new Map(docChunks.flat().map((doc) => [doc.id, doc]));
      const partyContactById = new Map(
        partyChunks.flat().map((party) => [party.id, party]),
      );
      const today = currentBusinessDateIso();
      const out: RecurringInvoiceRow[] = [];

      for (const rawRun of rawRuns) {
        const run = normalizeRun(rawRun);
        const plan = planById.get(run.planId);
        const planSendsEmail = Boolean(plan?.sendEmailOnPost);
        const planSendsWhatsApp = Boolean(plan?.sendWhatsAppOnPost);
        const receivable = run.receivableId
          ? receivables.get(run.receivableId)
          : undefined;
        const outstanding = receivable ? outstandingOf(receivable) : 0;
        const open = receivable
          ? receivable.status !== "paid" &&
            receivable.status !== "written_off" &&
            outstanding > 0.005
          : false;
        const partyId = plan?.partyId ?? receivable?.partyId ?? run.planId;
        const contact = partyContactById.get(partyId);
        const fbrDoc = run.documentId
          ? fbrDocById.get(run.documentId)
          : undefined;

        let fbrState: RecurringInvoiceRow["fbrState"] = "none";
        let fbrMessage = "";
        let fbrFix: RecurringInvoiceRow["fbrFix"] = null;
        if (
          fbrDoc &&
          run.fbrOutcome !== "not_applicable" &&
          !fbrDoc.cancelled
        ) {
          if (fbrDoc.fbrStatus === "fiscalized") {
            fbrState = "fiscalized";
            fbrMessage = run.fbrMessage;
          } else {
            fbrState =
              fbrDoc.fbrStatus === "failed" || run.fbrOutcome === "failed"
                ? "failed"
                : "pending";
            fbrMessage = run.fbrMessage;
            fbrFix = fbrFixFor({
              message: run.fbrMessage,
              partyId,
              tenantId,
              isSuperadmin: ctx.permissions.isSuperadminBypass,
              documentId: run.documentId,
              documentNo: run.documentNo,
            });
          }
        }

        const canSend =
          run.invoiceMode === "collection_receivable"
            ? Boolean(run.collectionInvoiceId)
            : Boolean(
                fbrDoc &&
                !fbrDoc.cancelled &&
                fbrDoc.status === "posted" &&
                fbrState !== "pending" &&
                fbrState !== "failed",
              );

        out.push({
          runId: run.id,
          planId: run.planId,
          partyId,
          partyName: plan?.partyName ?? receivable?.partyName ?? "",
          billingMonth: run.billingMonth,
          documentNo: run.documentNo,
          documentId: run.documentId,
          collectionInvoiceId: run.collectionInvoiceId,
          invoiceMode: run.invoiceMode,
          amount: run.amount,
          receivableId: run.receivableId,
          receivableRef: receivable?.referenceNo ?? "",
          receivableStatus: receivable?.status ?? "",
          outstanding,
          dueDate: receivable?.dueDate ?? null,
          overdue:
            open &&
            Boolean(receivable?.dueDate) &&
            receivable!.dueDate! < today,
          emailOutcome: run.emailOutcome,
          whatsappOutcome: run.whatsappOutcome,
          planSendsEmail,
          planSendsWhatsApp,
          fbrState,
          fbrMessage,
          fbrFix,
          errorMessage: run.errorMessage,
          triggeredAt: run.triggeredAt,
          customerEmail:
            contact?.email?.trim() || receivable?.contactEmail?.trim() || "",
          customerEmails: partyEmailList(contact),
          customerPhone:
            contact?.phone?.trim() || receivable?.contactPhone?.trim() || "",
          documentStatus:
            fbrDoc?.status ??
            (run.invoiceMode === "collection_receivable" ? "final" : null),
          canSend,
        });
      }
      return out;
    } catch (error) {
      if (isMissingRecurringSchema(error)) return [];
      throw error;
    }
  });
}

export async function getRecurringOverviewSummary(): Promise<RecurringOverviewSummary> {
  return meterCpu("action:collections-recurring.overview", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.view" as PermissionKey,
      ctx.permissions,
    );
    const today = currentBusinessDateIso();
    const currentMonth = today.slice(0, 7);
    const currentMonthLabel = formatBillingPeriodLabel(currentMonth);
    try {
      const [rawPlans, rawServices, rawRuns, parties, serviceItems] =
        await Promise.all([
          findAllPaged((range) =>
            db.recurringPlan.findMany({
              select:
                "id,partyId,invoiceMode,serviceNames,monthlyAmount,startDate,endDate,billingDay,isLastDayOfMonth,status",
              range,
            }),
          ),
          findAllPaged((range) =>
            db.recurringPlanService.findMany({
              select: "id,planId,itemId,itemName",
              range,
            }),
          ),
          findAllPaged((range) =>
            db.recurringBillingRun.findMany({
              select:
                "id,planId,billingMonth,status,invoiceMode,documentId,fbrOutcome",
              range,
            }),
          ),
          findAllPaged((range) =>
            db.party.findMany({
              where: { kind: "customer" },
              select: "id",
              range,
            }),
          ),
          findAllPaged((range) =>
            db.item.findMany({
              where: { itemType: "service" },
              select: "id",
              range,
            }),
          ),
        ]);

      const pendingDocIds = [
        ...new Set(
          rawRuns
            .filter(
              (r) =>
                r.status === "generated" &&
                r.invoiceMode === "sale_invoice" &&
                r.documentId &&
                (r.fbrOutcome === "pending_submission" ||
                  r.fbrOutcome === "failed"),
            )
            .map((r) => r.documentId!)
            .filter(Boolean),
        ),
      ];
      const liveDocChunks = pendingDocIds.length
        ? await Promise.all(
            chunkArray(pendingDocIds, 100).map((chunk) =>
              db.document.findMany({
                where: { id: { in: chunk } },
                select: "id,fbrStatus,cancelled",
              }),
            ),
          )
        : [];
      const docById = new Map(liveDocChunks.flat().map((d) => [d.id, d]));

      const existingPartyIds = new Set(parties.map((p) => p.id));
      const existingServiceItemIds = new Set(serviceItems.map((i) => i.id));
      const servicesByPlan = new Map<
        string,
        Array<{ itemId: string; itemName: string }>
      >();
      for (const svc of rawServices) {
        const list = servicesByPlan.get(svc.planId) ?? [];
        list.push({ itemId: svc.itemId, itemName: svc.itemName });
        servicesByPlan.set(svc.planId, list);
      }

      const generatedMonthsByPlan = new Map<string, Set<string>>();
      let pendingFbrCount = 0;
      for (const run of rawRuns) {
        if (run.status === "generated" || run.status === "generating") {
          const set =
            generatedMonthsByPlan.get(run.planId) ?? new Set<string>();
          set.add(run.billingMonth);
          generatedMonthsByPlan.set(run.planId, set);
        }
        if (
          run.status === "generated" &&
          run.invoiceMode === "sale_invoice" &&
          run.documentId
        ) {
          if (
            run.fbrOutcome === "pending_submission" ||
            run.fbrOutcome === "failed"
          ) {
            const liveDoc = docById.get(run.documentId);
            if (
              liveDoc &&
              !liveDoc.cancelled &&
              liveDoc.fbrStatus !== "fiscalized"
            ) {
              pendingFbrCount += 1;
            }
          }
        }
      }

      let activeCount = 0;
      let pausedCount = 0;
      let cancelledCount = 0;
      let dueCount = 0;
      let dueAmount = 0;
      let flaggedDueCount = 0;
      let flaggedTotalCount = 0;
      let upcoming30Count = 0;
      let upcoming7Count = 0;
      let upcoming7Amount = 0;
      let monthlyRecurringTotal = 0;

      for (const rawPlan of rawPlans) {
        const plan = normalizePlan(rawPlan);
        const planServices = servicesByPlan.get(plan.id) ?? [];
        const generatedMonths =
          generatedMonthsByPlan.get(plan.id) ?? new Set<string>();
        const schedule = evaluatePlanSchedule(plan, generatedMonths, today);
        const healthIssues = detectPlanHealthIssues({
          plan: {
            partyId: plan.partyId,
            invoiceMode: plan.invoiceMode,
            serviceNames: plan.serviceNames,
          },
          services: planServices,
          existingPartyIds,
          existingServiceItemIds,
        });
        if (healthIssues.length > 0) flaggedTotalCount += 1;
        if (plan.status === "active") {
          activeCount += 1;
          monthlyRecurringTotal = roundPkr(
            monthlyRecurringTotal + plan.monthlyAmount,
          );
          const nextBillTotal = effectiveInvoiceBreakdown(plan).total;
          if (schedule.isDueNow) {
            dueCount += 1;
            dueAmount = roundPkr(dueAmount + nextBillTotal);
            if (healthIssues.length) flaggedDueCount += 1;
          }
          if (schedule.dueWithin30Days) upcoming30Count += 1;
          if (schedule.dueWithin7Days) {
            upcoming7Count += 1;
            upcoming7Amount = roundPkr(upcoming7Amount + nextBillTotal);
          }
        } else if (plan.status === "paused") {
          pausedCount += 1;
        } else {
          cancelledCount += 1;
        }
      }

      return {
        schemaReady: true,
        currentMonth,
        currentMonthLabel,
        activeCount,
        pausedCount,
        cancelledCount,
        dueCount,
        dueAmount,
        flaggedDueCount,
        flaggedTotalCount,
        upcoming30Count,
        upcoming7Count,
        upcoming7Amount,
        pendingFbrCount,
        monthlyRecurringTotal,
      };
    } catch (error) {
      if (isMissingRecurringSchema(error))
        return emptyOverviewSummary(today, false);
      throw error;
    }
  });
}

function isCleanServiceSuggestion(value: string): boolean {
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 60) return false;
  if (/service period:/i.test(clean) || /\s—\s/.test(clean)) return false;
  if (
    /^TEST DATA\b/i.test(clean) ||
    /^DATE:/i.test(clean) ||
    /^PW Deep Test/i.test(clean)
  )
    return false;
  return true;
}

function buildCleanCollectionServiceSuggestions(args: {
  planServiceNames: string[];
  catalogServiceNames: string[];
  rawSuggestions: string[];
}): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!isCleanServiceSuggestion(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  for (const name of args.planServiceNames) push(name);
  for (const name of args.catalogServiceNames) push(name);
  for (const name of args.rawSuggestions) push(name);
  return out.slice(0, 30);
}

export async function loadRecurringWorkspace(): Promise<RecurringWorkspaceData> {
  return meterCpu("action:collections-recurring.workspace", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.view" as PermissionKey,
      ctx.permissions,
    );

    const capabilities = {
      canManage: hasPermission(
        "collections.recurring.manage" as PermissionKey,
        ctx.permissions,
      ),
      canGenerate: hasPermission(
        "collections.recurring.generate" as PermissionKey,
        ctx.permissions,
      ),
      canFiscalizeDirect: false,
    };

    let collectionSettings = {
      partyTypes: ["company"],
      defaultPartyType: "company",
      services: [] as string[],
    };
    try {
      const [canFiscalizeDirect, loadedSettings, units, bootstrap] =
        await Promise.all([
          canUserFiscalizeDirect(ctx.user.id, ctx.permissions),
          loadReceivableSettingsForEntry().catch(() => ({
            partyTypes: ["company"],
            defaultPartyType: "company",
            services: [] as string[],
          })),
          db.uom.findMany({ orderBy: { code: "asc" } }).catch(() => []),
          fetchWorkspaceCollections(),
        ]);
      capabilities.canFiscalizeDirect = canFiscalizeDirect;
      collectionSettings = loadedSettings;

      const data = await buildWorkspaceData(bootstrap);
      const uomCodeById = new Map(units.map((u) => [u.id, u.code]));
      const filteredParties = dedupeParties(
        filterPartiesForDocumentEditor(
          data.parties,
          ctx.permissions.isSuperadminBypass,
        ),
      );
      const customers: RecurringCustomerOption[] = filteredParties.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email ?? "",
        phone: p.phone ?? "",
        ntn: p.ntn ?? "",
        cnic: p.cnic ?? "",
        registrationType: p.registrationType ?? "Registered",
      }));
      const catalogServices: RecurringCatalogServiceOption[] =
        data.serviceItems.map((item) => ({
          id: item.id,
          sku: item.sku,
          name: item.name,
          hsCode: item.hsCode ?? "",
          uomCode: uomCodeById.get(item.uomId) || DEFAULT_LINE_UOM,
          saleRate: Number(item.saleRate) || 0,
          taxRate: item.taxRate == null ? 18 : Number(item.taxRate),
        }));
      // Only active plans appear in Due Queue / Upcoming; paused and cancelled plans are excluded.
      const { dueQueue, upcoming } = partitionRecurringQueues(
        data.rows,
        data.today,
      );

      const planServiceNames = data.rows.flatMap((row) =>
        row.invoiceMode === "collection_receivable" ? row.serviceNames : [],
      );
      const cleanSuggestions = buildCleanCollectionServiceSuggestions({
        planServiceNames,
        catalogServiceNames: catalogServices.map((s) => s.name),
        rawSuggestions: collectionSettings.services,
      });

      return {
        schemaReady: true,
        today: data.today,
        currentMonth: data.currentMonth,
        currentMonthLabel: data.currentMonthLabel,
        summary: data.summary,
        dueQueue,
        upcoming,
        plans: data.rows,
        customers,
        catalogServices,
        collectionServiceSuggestions: cleanSuggestions,
        capabilities,
      };
    } catch (error) {
      if (!isMissingRecurringSchema(error)) throw error;
      const today = currentBusinessDateIso();
      const currentMonth = today.slice(0, 7);
      return {
        schemaReady: false,
        today,
        currentMonth,
        currentMonthLabel: formatBillingPeriodLabel(currentMonth),
        summary: emptyOverviewSummary(today, false),
        dueQueue: [],
        upcoming: [],
        plans: [],
        customers: [],
        catalogServices: [],
        collectionServiceSuggestions: buildCleanCollectionServiceSuggestions({
          planServiceNames: [],
          catalogServiceNames: [],
          rawSuggestions: collectionSettings.services,
        }),
        capabilities,
      };
    }
  });
}

export async function saveRecurringPlan(
  input: RecurringPlanInput,
): Promise<{ ok: boolean; message: string; id?: string }> {
  return meterCpu("action:collections-recurring.save", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.manage" as PermissionKey,
      ctx.permissions,
    );
    const tenantId = await requireTenantId("RecurringPlan");

    const parsed = saveRecurringPlanSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Check the recurring plan fields.",
      };
    }
    const data = parsed.data;

    // A customer typed on the receivable form is matched to an existing customer or created here, only when the plan is saved.
    let customerId = data.partyId;
    if (!customerId && data.newParty) {
      const linked = await ensureCollectionClientParty({
        tenantId,
        partyName: data.newParty.name,
        taxId: data.newParty.taxId,
        contactPhone: data.newParty.phone,
        contactEmail: data.newParty.email,
        allowEnrich: true,
      });
      if (!linked.partyId) {
        return { ok: false, message: "Enter the customer's name." };
      }
      customerId = linked.partyId;
    }

    const party = await db.party.findFirst({
      where: { id: customerId, tenantId, kind: "customer" },
    });
    if (!party) {
      return { ok: false, message: "Selected customer was not found." };
    }

    const now = nowIso();
    const isSale = data.invoiceMode === "sale_invoice";
    const postingBehavior = isSale ? data.postingBehavior : "post";
    const submitToFbr =
      isSale && postingBehavior === "post" ? Boolean(data.submitToFbr) : false;
    const sendEmailOnPost =
      (!isSale || postingBehavior === "post") && Boolean(data.sendEmailOnPost);
    const sendWhatsAppOnPost =
      (!isSale || postingBehavior === "post") &&
      Boolean(data.sendWhatsAppOnPost);

    // Sale-invoice plans never generate collection invoices, so they keep no template.
    const templateId = isSale ? "" : cleanRecurringPlanTemplateId(data.templateId);
    let subtotal = 0;
    let taxAmount = 0;
    let monthlyAmount = roundPkr(data.monthlyAmount);
    // Sale-invoice plans bill through FBR invoices, which have no carry-forward.
    let previousBalance = 0;
    let previousBalanceItems: PreviousBalanceItem[] = [];
    if (!isSale) {
      if (data.previousBalanceItems.length > 0) {
        const today = currentBusinessDateIso();
        const editingPlanId = data.id?.trim() || "";
        const existingRuns = editingPlanId
          ? await db.recurringBillingRun.findMany({
              where: { planId: editingPlanId, tenantId, status: "generated" },
            })
          : [];
        const generatedMonths = new Set(existingRuns.map((r) => r.billingMonth));
        const schedule = evaluatePlanSchedule(
          {
            startDate: data.startDate,
            endDate: data.endDate,
            billingDay: data.isLastDayOfMonth ? 1 : data.billingDay,
            isLastDayOfMonth: data.isLastDayOfMonth,
            status: "active",
          },
          generatedMonths,
          today,
        );
        const referenceMonth =
          (schedule.dueMonth || schedule.nextBillingDate?.slice(0, 7) || data.startDate.slice(0, 7) || today.slice(0, 7));
        const checkedItems = validatePreviousBalanceItems(data.previousBalanceItems, referenceMonth);
        if (!checkedItems.ok) {
          return { ok: false, message: checkedItems.message };
        }
        previousBalanceItems = checkedItems.items;
        previousBalance = checkedItems.total;
      } else {
        previousBalance = roundPkr(data.previousBalance ?? 0);
        previousBalanceItems = [];
      }
    }
    let serviceNames = data.serviceNames.map((s) => s.trim()).filter(Boolean);
    let verifiedLines: Array<{
      itemId: string;
      itemName: string;
      description: string;
      hsCode: string;
      uomCode: string;
      qty: number;
      rate: number;
      taxRate: number;
      saleType: string;
      sortOrder: number;
    }> = [];

    if (isSale) {
      const itemIds = [...new Set(data.services.map((s) => s.itemId))];
      const catalogItems = await db.item.findMany({
        where: { id: { in: itemIds }, itemType: "service" },
      });
      const itemMap = new Map(catalogItems.map((i) => [i.id, i]));
      for (const line of data.services) {
        if (!itemMap.has(line.itemId)) {
          return {
            ok: false,
            message: `Service "${line.itemName || line.itemId}" was not found in Maintain → Items.`,
          };
        }
      }
      verifiedLines = data.services.map((line, index) => {
        const item = itemMap.get(line.itemId)!;
        return {
          itemId: item.id,
          itemName: item.name,
          description: line.description.trim() || item.name,
          hsCode: normalizeFbrHsCode(line.hsCode || item.hsCode || ""),
          uomCode: line.uomCode.trim() || DEFAULT_LINE_UOM,
          qty: Number(line.qty) || 1,
          rate: roundPkr(Number(line.rate) || 0),
          taxRate: Number(line.taxRate) || 0,
          saleType: line.saleType.trim() || DEFAULT_SALE_TYPE,
          sortOrder: index,
        };
      });
      const totals = computeSalePlanTotals(verifiedLines);
      subtotal = totals.subtotal;
      taxAmount = totals.taxAmount;
      monthlyAmount = totals.monthlyAmount;
      serviceNames = verifiedLines.map((l) => l.itemName);
    } else {
      subtotal = monthlyAmount;
      taxAmount = 0;
    }

    const planId = data.id?.trim() || crypto.randomUUID();
    const isEdit = Boolean(data.id?.trim());

    if (isEdit) {
      const [existing, existingRuns, previousServices] = await Promise.all([
        db.recurringPlan.findFirst({ where: { id: planId, tenantId } }),
        db.recurringBillingRun.findMany({
          where: { planId, tenantId },
          select: "id,status",
        }),
        db.recurringPlanService.findMany({
          where: { planId, tenantId },
          select: "id",
        }),
      ]);
      if (!existing) return { ok: false, message: "Recurring plan not found." };
      if (existingRuns.some((r) => r.status === "generating")) {
        return {
          ok: false,
          message:
            "A billing run is currently in progress for this plan. Try again in a moment.",
        };
      }
      if (
        existingRuns.some((r) => r.status === "generated") &&
        existing.invoiceMode !== data.invoiceMode
      ) {
        return {
          ok: false,
          message:
            "Cannot change invoice type after invoices have been generated for this plan.",
        };
      }

      const previousServiceIds = previousServices.map((s) => s.id);
      const newLineRows = verifiedLines.map((line) => ({
        id: crypto.randomUUID(),
        tenantId,
        planId,
        ...line,
      }));
      if (newLineRows.length) {
        await db.recurringPlanService.createMany({ data: newLineRows });
      }

      try {
        await db.recurringPlan.update({
          where: { id: planId },
          data: {
            partyId: party.id,
            partyName: party.name,
            invoiceMode: data.invoiceMode,
            description: data.description,
            serviceNames,
            subtotal,
            taxAmount,
            monthlyAmount,
            previousBalance,
            previousBalanceItems,
            templateId,
            startDate: data.startDate,
            endDate: data.endDate,
            billingDay: data.isLastDayOfMonth ? 1 : data.billingDay,
            isLastDayOfMonth: data.isLastDayOfMonth,
            status: data.status,
            postingBehavior,
            submitToFbr,
            sendEmailOnPost,
            sendWhatsAppOnPost,
            updatedBy: ctx.user.id,
            updatedByName: ctx.user.name,
            updatedAt: now,
          },
        });
      } catch (updateError) {
        // Roll back the freshly inserted lines so the plan is not left with duplicated services.
        if (newLineRows.length) {
          await db.recurringPlanService
            .deleteMany({
              where: { id: { in: newLineRows.map((l) => l.id) }, tenantId },
            })
            .catch(() => undefined);
        }
        throw updateError;
      }

      if (previousServiceIds.length) {
        await Promise.all(
          chunkArray(previousServiceIds, 200).map((chunk) =>
            db.recurringPlanService.deleteMany({
              where: { id: { in: chunk }, tenantId },
            }),
          ),
        );
      }
    } else {
      await db.recurringPlan.create({
        data: {
          id: planId,
          tenantId,
          partyId: party.id,
          partyName: party.name,
          invoiceMode: data.invoiceMode,
          description: data.description,
          serviceNames,
          subtotal,
          taxAmount,
          monthlyAmount,
          previousBalance,
          previousBalanceItems,
          templateId,
          startDate: data.startDate,
          endDate: data.endDate,
          billingDay: data.isLastDayOfMonth ? 1 : data.billingDay,
          isLastDayOfMonth: data.isLastDayOfMonth,
          status: data.status,
          postingBehavior,
          submitToFbr,
          sendEmailOnPost,
          sendWhatsAppOnPost,
          createdBy: ctx.user.id,
          createdByName: ctx.user.name,
          updatedBy: ctx.user.id,
          updatedByName: ctx.user.name,
          createdAt: now,
          updatedAt: now,
        },
      });

      if (verifiedLines.length) {
        await db.recurringPlanService.createMany({
          data: verifiedLines.map((line) => ({
            id: crypto.randomUUID(),
            tenantId,
            planId,
            ...line,
          })),
        });
      }
    }

    await audit("recurring_plan", planId, isEdit ? "updated" : "created", {
      actorId: ctx.user.id,
      actorName: ctx.user.name,
      partyId: party.id,
      partyName: party.name,
      invoiceMode: data.invoiceMode,
      monthlyAmount,
      previousBalance,
      billingDay: data.isLastDayOfMonth ? "last" : data.billingDay,
      postingBehavior,
      submitToFbr,
      status: data.status,
    });

    revalidateRecurringPaths();
    return {
      ok: true,
      id: planId,
      message: isEdit
        ? "Recurring plan updated (applies to future invoices only)."
        : "Recurring plan created.",
    };
  });
}

/**
 * Pending Cash List → Add to recurring. Creates one Collections-mode plan per selected client.
 * The receivables are not changed. Each plan's start date decides when its first invoice is made.
 */
export async function createRecurringPlansFromReceivables(
  input: BulkRecurringFromReceivablesInput,
): Promise<BulkRecurringPlansResult> {
  return meterCpu("action:collections-recurring.bulk-from-receivables", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission("collections.recurring.manage" as PermissionKey, ctx.permissions);
    const tenantId = await requireTenantId("RecurringPlan");

    const parsed = bulkRecurringFromReceivablesSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the recurring plan fields.",
        created: 0,
        skipped: [],
      };
    }
    const data = parsed.data;

    const receivableIds = data.clients.map((client) => client.receivableId);
    if (new Set(receivableIds).size !== receivableIds.length) {
      return {
        ok: false,
        message: "The same client was selected twice. Clear the selection and try again.",
        created: 0,
        skipped: [],
      };
    }

    const receivables = await db.receivable.findMany({
      where: { id: { in: receivableIds }, tenantId, deletedAt: null },
    });
    const receivableById = new Map(receivables.map((row) => [row.id, row]));

    const skipped: BulkRecurringSkipped[] = [];
    const candidates: Array<{
      key: string;
      partyId: string;
      partyName: string;
      client: (typeof data.clients)[number];
    }> = [];

    for (const client of data.clients) {
      const receivable = receivableById.get(client.receivableId);
      if (!receivable) {
        skipped.push({
          receivableId: client.receivableId,
          partyName: "",
          reason: "This receivable is no longer in Pending Cash.",
        });
        continue;
      }
      // The recurring engine reads email and phone from the customer, so details typed here are filled in on it.
      // Enrichment only fills blank fields and never overwrites what the customer already has.
      const linked = await ensureCollectionClientParty({
        tenantId,
        partyId: receivable.partyId,
        partyName: receivable.partyName,
        taxId: normalizeTaxId(client.taxId) || receivable.taxId,
        contactPhone: contactPhoneForSave(client.contactPhone),
        contactEmail: client.contactEmail,
        allowEnrich: true,
      });
      if (!linked.partyId) {
        skipped.push({
          receivableId: client.receivableId,
          partyName: receivable.partyName,
          reason: "Enter the customer's name.",
        });
        continue;
      }
      candidates.push({
        key: client.receivableId,
        partyId: linked.partyId,
        partyName: receivable.partyName,
        client,
      });
    }

    const partyIds = [...new Set(candidates.map((candidate) => candidate.partyId))];
    const activePartyIds = new Set<string>();
    for (const chunk of chunkArray(partyIds, 200)) {
      const existing = await db.recurringPlan.findMany({
        where: { tenantId, partyId: { in: chunk }, status: { in: ["active", "paused"] } },
        select: "id,partyId",
      });
      for (const plan of existing) activePartyIds.add(plan.partyId);
    }

    const batch = planRecurringBatch(
      candidates.map(({ key, partyId, partyName }) => ({ key, partyId, partyName })),
      activePartyIds,
    );
    skipped.push(...batch.skipped);
    const clientByKey = new Map(candidates.map((candidate) => [candidate.key, candidate.client]));

    const now = nowIso();
    const rows = batch.accepted.map((item) => {
      const client = clientByKey.get(item.key)!;
      const isLast = client.isLastDayOfMonth;
      const monthlyAmount = roundPkr(client.monthlyAmount);
      return {
        id: crypto.randomUUID(),
        tenantId,
        partyId: item.partyId,
        partyName: item.partyName,
        invoiceMode: "collection_receivable" as const,
        description: "",
        serviceNames: client.serviceNames,
        subtotal: monthlyAmount,
        taxAmount: 0,
        monthlyAmount,
        startDate: data.startDate,
        endDate: data.endDate,
        billingDay: isLast ? 1 : client.billingDay,
        isLastDayOfMonth: isLast,
        status: data.status,
        // Collection plans always post, the same as saveRecurringPlan.
        postingBehavior: "post" as const,
        submitToFbr: false,
        sendEmailOnPost: data.sendEmailOnPost,
        sendWhatsAppOnPost: data.sendWhatsAppOnPost,
        createdBy: ctx.user.id,
        createdByName: ctx.user.name,
        updatedBy: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      };
    });

    for (const chunk of chunkArray(rows, 200)) {
      await db.recurringPlan.createMany({ data: chunk });
    }

    await Promise.all(
      rows.map((row) =>
        audit("recurring_plan", row.id, "created", {
          actorId: ctx.user.id,
          actorName: ctx.user.name,
          partyId: row.partyId,
          partyName: row.partyName,
          invoiceMode: row.invoiceMode,
          monthlyAmount: row.monthlyAmount,
          billingDay: row.isLastDayOfMonth ? "last" : row.billingDay,
          postingBehavior: row.postingBehavior,
          submitToFbr: row.submitToFbr,
          status: row.status,
          source: "pending_cash_bulk",
        }),
      ),
    );

    if (rows.length) revalidateRecurringPaths();
    revalidatePath("/collections/receivables");

    const created = rows.length;
    const message = created
      ? `Added ${created} ${created === 1 ? "client" : "clients"} to recurring invoicing.`
      : (skipped[0]?.reason ?? "No clients were added.");
    return {
      ok: created > 0,
      message: created && skipped.length ? `${message} ${skipped.length} skipped.` : message,
      created,
      skipped,
    };
  });
}

export async function setRecurringPlanStatus(
  planId: string,
  status: RecurringPlanStatus,
): Promise<{ ok: boolean; message: string }> {
  return meterCpu("action:collections-recurring.status", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.manage" as PermissionKey,
      ctx.permissions,
    );
    const tenantId = await requireTenantId("RecurringPlan");

    const plan = await db.recurringPlan.findFirst({
      where: { id: planId, tenantId },
    });
    if (!plan) return { ok: false, message: "Recurring plan not found." };
    if (plan.status === status)
      return { ok: true, message: "Status is already up to date." };

    const action =
      status === "paused"
        ? "paused"
        : status === "cancelled"
          ? "cancelled"
          : "resumed";

    await db.recurringPlan.update({
      where: { id: planId },
      data: {
        status,
        updatedBy: ctx.user.id,
        updatedByName: ctx.user.name,
        updatedAt: nowIso(),
      },
    });

    await audit("recurring_plan", planId, action, {
      actorId: ctx.user.id,
      actorName: ctx.user.name,
      fromStatus: plan.status,
      toStatus: status,
      partyName: plan.partyName,
    });

    revalidateRecurringPaths();
    return {
      ok: true,
      message:
        status === "paused"
          ? "Plan paused and excluded from due queue."
          : status === "cancelled"
            ? "Plan cancelled."
            : "Plan resumed and active again.",
    };
  });
}

async function createRecurringSaleInvoiceDocument(args: {
  tenantId: string;
  plan: RecurringPlan;
  services: RecurringPlanService[];
  party: Party;
  todayIso: string;
  dueDate: string;
  billingMonth: string;
  fyId?: string | null;
  locationId?: string | null;
  allocSaleNumber?: () => string;
}): Promise<{ id: string; number: string; grandTotal: number }> {
  const periodLabel = formatBillingPeriodLabel(args.billingMonth);
  const periodNote = servicePeriodText(args.billingMonth);
  const notes = [args.plan.description.trim(), periodNote]
    .filter(Boolean)
    .join("\n");

  const resolvedLines = args.services.map((svc) => {
    const qty = Number(svc.qty) || 1;
    const rate = Number(svc.rate) || 0;
    const taxRate = Number(svc.taxRate) || 0;
    const amount = roundPkr(qty * rate);
    return {
      itemId: svc.itemId,
      itemCode: "",
      description: svc.description.trim() || svc.itemName,
      uomCode: svc.uomCode || DEFAULT_LINE_UOM,
      qty,
      rate,
      taxRate,
      amount,
      saleType: svc.saleType || DEFAULT_SALE_TYPE,
      hsCode: normalizeFbrHsCode(svc.hsCode || ""),
      sroScheduleNo: "",
      sroItemSerialNo: "",
      furtherTax: 0,
      extraTax: 0,
      fedPayable: 0,
      salesTaxWithheldAtSource: 0,
      fixedNotifiedValueOrRetailPrice: rate,
      discount: 0,
      rateId: "",
      rateDesc: `${taxRate}%`,
      descriptionUr: "",
    };
  });

  const totals = computeSalePlanTotals(resolvedLines);
  const resolvedFyId =
    args.fyId !== undefined
      ? args.fyId
      : ((await db.financialYear.findFirst({ where: { isCurrent: true } }))
          ?.id ?? null);
  const resolvedLocationId =
    args.locationId !== undefined
      ? args.locationId
      : ((await db.location.findFirst({ where: { isDefault: true } }))?.id ??
        null);
  const now = nowIso();
  const allocatedId = crypto.randomUUID();

  for (let attempt = 0; attempt < 25; attempt += 1) {
    try {
      const number = args.allocSaleNumber
        ? args.allocSaleNumber()
        : await nextNumber("sale_invoice");
      await db.document.create({
        data: {
          id: allocatedId,
          tenantId: args.tenantId,
          type: "sale_invoice",
          number,
          date: args.todayIso,
          partyId: args.party.id,
          locationId: resolvedLocationId,
          posCounterId: null,
          jobId: null,
          fyId: resolvedFyId,
          poNo: "",
          deliveryChallanNo: "",
          notes,
          discount: 0,
          taxInclusive: true,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          grandTotal: totals.monthlyAmount,
          fbrEnvironment: "production",
          scenarioId: "",
          invoiceRefNo: "",
          invoiceTemplateId: STANDARD_INVOICE_TEMPLATE_ID,
          dueDate: args.dueDate,
          billingPeriod: periodLabel,
          readingDate: "",
          arrearsAmount: 0,
          adjustmentAmount: 0,
          incomeTaxAmount: 0,
          extraTaxAmount: 0,
          lateSurchargeAmount: 0,
          totalPayable: 0,
          status: "draft",
          fbrStatus: "draft",
          createdAt: now,
          updatedAt: now,
          lines: { create: resolvedLines },
        },
      });
      return { id: allocatedId, number, grandTotal: totals.monthlyAmount };
    } catch (error) {
      if (attempt < 24 && isDocumentNumberConflict(error)) continue;
      throw error;
    }
  }
  throw new Error("Could not allocate a unique Sale Invoice number.");
}


const RECURRING_BATCH_CONCURRENCY = 3;

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= items.length) break;
        results[index] = await worker(items[index]!, index);
      }
    }),
  );
  return results;
}

export async function generateRecurringInvoicesBatch(input: {
  /** `early: true` allows generating up to 7 days before the billing date (Upcoming tab). */
  items: Array<{
    planId: string;
    billingMonth?: string;
    early?: boolean;
    skipSend?: boolean;
    /** Invoice layout for this run (a plan template id); empty keeps the plan's saved template. */
    templateId?: string;
  }>;
  revalidate?: boolean;
}): Promise<GenerateRecurringResult[]> {
  return meterCpu("action:collections-recurring.generateBatch", async (handle) => {
    handle.meta.items = input.items.length;
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.generate" as PermissionKey,
      ctx.permissions,
    );
    if (input.items.length === 0) return [];
    const tenantId = await requireTenantId("RecurringPlan");
    const todayIso = currentBusinessDateIso();

    const uniquePlanIds = [...new Set(input.items.map((item) => item.planId))];
    const [rawPlans, rawPlanServices] = await Promise.all([
      db.recurringPlan.findMany({
        where: { id: { in: uniquePlanIds }, tenantId },
      }),
      db.recurringPlanService.findMany({
        where: { planId: { in: uniquePlanIds }, tenantId },
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    const planMap = new Map(
      rawPlans.map((row) => [row.id, normalizePlan(row)]),
    );
    const servicesByPlanId = new Map<string, RecurringPlanService[]>();
    for (const rawSvc of rawPlanServices) {
      const svc = normalizeService(rawSvc);
      const list = servicesByPlanId.get(svc.planId) ?? [];
      list.push(svc);
      servicesByPlanId.set(svc.planId, list);
    }

    const plansList = [...planMap.values()];
    const partyIds = [
      ...new Set(plansList.map((p) => p.partyId).filter(Boolean)),
    ];
    const salePlans = plansList.filter((p) => p.invoiceMode === "sale_invoice");
    const needsSaleInvoice = salePlans.length > 0;
    const hasPostedSale = salePlans.some((p) => p.postingBehavior === "post");
    const hasCollectionPlan = plansList.some(
      (p) => p.invoiceMode === "collection_receivable",
    );
    const needsCollections = hasPostedSale || hasCollectionPlan;
    const needsDirectFbrCheck = salePlans.some(
      (p) => p.postingBehavior === "post" && p.submitToFbr,
    );
    const itemIds = needsSaleInvoice
      ? [
          ...new Set(
            salePlans
              .flatMap((p) =>
                (servicesByPlanId.get(p.id) ?? []).map((s) => s.itemId),
              )
              .filter(Boolean),
          ),
        ]
      : [];

    const salePrefix = PREFIX.sale_invoice || "SI";

    const [
      parties,
      serviceItems,
      canDirectFiscalize,
      saleBootstrap,
      collectionsBootstrap,
    ] = await meterCpu("recurring:generate.bootstrap", () => Promise.all([
      partyIds.length
        ? db.party.findMany({
            where: { id: { in: partyIds }, tenantId, kind: "customer" },
          })
        : Promise.resolve([] as Party[]),
      itemIds.length
        ? db.item.findMany({
            where: { id: { in: itemIds }, itemType: "service" },
          })
        : Promise.resolve([] as Array<{ id: string }>),
      needsDirectFbrCheck
        ? canUserFiscalizeDirect(ctx.user.id, ctx.permissions)
        : Promise.resolve(false),
      needsSaleInvoice
        ? Promise.all([
            db.financialYear.findFirst({ where: { isCurrent: true } }),
            db.location.findFirst({ where: { isDefault: true } }),
          ])
        : Promise.resolve(null),
      needsCollections
        ? Promise.all([
            loadCollectionsSettings(),
            resolveDefaultCollectionTemplate(tenantId),
          ])
        : Promise.resolve(null),
    ]));

    const partyMap = new Map(parties.map((p) => [p.id, p]));
    const existingServiceItemIds = new Set(serviceItems.map((i) => i.id));

    const rcvPrefix = collectionsBootstrap?.[0].referencePrefix || "RCV";
    const colPrefix = collectionsBootstrap?.[0].invoicePrefix || "COL";
    const rcvYear = new Date().getFullYear();

    // Highest existing sequence for each series. One database call (CPU audit #9, S4); the paged table reads stay as
    // the fallback when the function is missing, so a deploy before the migration still works.
    const sequences = await meterCpu("recurring:generate.sequences", async () => {
      if (!saleBootstrap && !collectionsBootstrap) return { sale: 0, receivable: 0, invoice: 0 };
      const viaRpc = await loadCollectionsSequenceMax(tenantId, {
        receivable: rcvPrefix,
        invoice: colPrefix,
        ...(saleBootstrap ? { sale: salePrefix } : {}),
      });
      if (viaRpc) return viaRpc;
      const [saleDocs, receivables, invoices] = await Promise.all([
        saleBootstrap
          ? findAllPaged((range) =>
              db.document.findMany({
                where: { type: "sale_invoice", number: { startsWith: `${salePrefix}-` } },
                select: "id,number",
                orderBy: { id: "asc" },
                range,
              }),
            )
          : Promise.resolve([] as Array<{ id: string; number: string }>),
        collectionsBootstrap
          ? findAllPaged((range) =>
              db.receivable.findMany({ select: "id,referenceNo", orderBy: { id: "asc" }, range }),
            )
          : Promise.resolve([] as Array<{ id: string; referenceNo: string }>),
        hasCollectionPlan
          ? findAllPaged((range) =>
              db.collectionInvoice.findMany({ select: "id,invoiceNo", orderBy: { id: "asc" }, range }),
            )
          : Promise.resolve([] as Array<{ id: string; invoiceNo: string }>),
      ]);
      const saleRegex = new RegExp(`^${salePrefix}-(\\d+)$`);
      let sale = 0;
      for (const doc of saleDocs) {
        const match = doc.number.match(saleRegex);
        if (match) sale = Math.max(sale, Number.parseInt(match[1], 10));
      }
      return {
        sale,
        receivable: maxReferenceSequence(receivables.map((r) => r.referenceNo), rcvPrefix),
        invoice: maxReferenceSequence(invoices.map((c) => c.invoiceNo), colPrefix),
      };
    });

    let saleSeq = sequences.sale;
    const allocSaleNumber = () => {
      saleSeq += 1;
      return `${salePrefix}-${String(saleSeq).padStart(4, "0")}`;
    };

    let rcvSeq = sequences.receivable;
    let colSeq = sequences.invoice;
    const allocReceivableRef = () => {
      rcvSeq += 1;
      return `${rcvPrefix}-${rcvYear}-${String(rcvSeq).padStart(6, "0")}`;
    };
    const allocCollectionInvoiceNo = () => {
      colSeq += 1;
      return formatCollectionInvoiceNo(colPrefix, colSeq);
    };

    const canCreateSaleInvoice = hasPermission(
      "sales.sale_invoice.create" as PermissionKey,
      ctx.permissions,
    );
    const canPostSaleInvoice = hasPermission(
      "sales.sale_invoice.post" as PermissionKey,
      ctx.permissions,
    );
    const defaultFyId = saleBootstrap?.[0]?.id ?? null;
    const defaultLocationId = saleBootstrap?.[1]?.id ?? null;
    const defaultCollectionTemplate = collectionsBootstrap?.[1];

    let anyMutated = false;

    const results = await runWithConcurrency(
      input.items,
      RECURRING_BATCH_CONCURRENCY,
      (item) => meterCpu("recurring:generate.item", async () => {
        const billingMonth = item.billingMonth?.trim() || todayIso.slice(0, 7);
        const periodLabel = formatBillingPeriodLabel(billingMonth);
        const plan = planMap.get(item.planId);
        if (!plan) {
          return {
            ok: false,
            planId: item.planId,
            partyName: "Unknown",
            status: "failed",
            message: "Recurring plan was not found.",
          } satisfies GenerateRecurringResult;
        }

        if (plan.status !== "active") {
          return {
            ok: false,
            planId: plan.id,
            partyName: plan.partyName,
            status: "skipped",
            message: `Plan is ${plan.status} and excluded from billing.`,
          } satisfies GenerateRecurringResult;
        }

        const effectiveDate = effectiveBillingDateForMonth(plan, billingMonth);
        const reachedGate = effectiveDate
          ? item.early
            ? isWithinEarlyWindow(effectiveDate, todayIso)
            : effectiveDate <= todayIso
          : false;
        if (!effectiveDate || !reachedGate) {
          return {
            ok: false,
            planId: plan.id,
            partyName: plan.partyName,
            status: "skipped",
            message: item.early
              ? `Plan is not billing within the next 7 days for ${periodLabel}.`
              : `Plan is not due yet for ${periodLabel}.`,
          } satisfies GenerateRecurringResult;
        }

        const planServices = servicesByPlanId.get(plan.id) ?? [];
        const party = partyMap.get(plan.partyId);
        const issues = detectPlanHealthIssues({
          plan: {
            partyId: plan.partyId,
            invoiceMode: plan.invoiceMode,
            serviceNames: plan.serviceNames,
          },
          services: planServices.map((s) => ({
            itemId: s.itemId,
            itemName: s.itemName,
          })),
          existingPartyIds: party ? new Set([party.id]) : new Set(),
          existingServiceItemIds,
        });

        if (issues.length || !party) {
          const reason = issues.join(" ") || "Customer or service is missing.";
          anyMutated = true;
          await audit("recurring_plan", plan.id, "skipped", {
            actorId: ctx.user.id,
            actorName: ctx.user.name,
            billingMonth,
            reason,
          });
          return {
            ok: false,
            planId: plan.id,
            partyName: plan.partyName,
            status: "skipped",
            message: reason,
          } satisfies GenerateRecurringResult;
        }

        if (plan.invoiceMode === "sale_invoice" && !canCreateSaleInvoice) {
          return {
            ok: false,
            planId: plan.id,
            partyName: party.name,
            status: "failed",
            message:
              "Sale invoice creation permission is required to generate FBR sale invoices.",
          } satisfies GenerateRecurringResult;
        }

        if (
          plan.invoiceMode === "sale_invoice" &&
          plan.postingBehavior === "post" &&
          !canPostSaleInvoice
        ) {
          return {
            ok: false,
            planId: plan.id,
            partyName: party.name,
            status: "failed",
            message:
              "Sale invoice posting permission is required to auto-post recurring sale invoices.",
          } satisfies GenerateRecurringResult;
        }

        // Acquire the per-plan per-month lock row atomically (partial unique index prevents duplicates).
        const lock = await acquireBillingRunLock({
          tenantId,
          plan,
          billingMonth,
          billingDate: effectiveDate,
          triggeredBy: ctx.user.id,
          triggeredByName: ctx.user.name,
        });
        if (!lock.acquired) {
          const latestExisting = lock.existing;
          return {
            ok: true,
            planId: plan.id,
            partyName: party.name,
            status: "duplicate",
            message: `Already generated for ${periodLabel} (duplicate prevented).`,
            runId: latestExisting?.id,
            invoiceMode: plan.invoiceMode,
            documentId: latestExisting?.documentId ?? null,
            documentNo: latestExisting?.documentNo || undefined,
            receivableId: latestExisting?.receivableId ?? null,
            collectionInvoiceId: latestExisting?.collectionInvoiceId ?? null,
            amount: latestExisting
              ? Number(latestExisting.amount) || 0
              : undefined,
          } satisfies GenerateRecurringResult;
        }
        const runId = lock.runId;

        anyMutated = true;
        let documentId: string | null = null;
        let documentNo = "";
        let documentPosted = false;
        let receivableId: string | null = null;
        let collectionInvoiceId: string | null = null;
        let linkError = "";
        let amount = plan.monthlyAmount;
        let fbrOutcome: RecurringFbrOutcome = "not_applicable";
        let fbrMessage = "";
        let emailOutcome: RecurringChannelOutcome = "not_applicable";
        let emailMessage = "";
        let whatsappOutcome: RecurringChannelOutcome = "not_applicable";
        let whatsappMessage = "";

        try {
          if (plan.invoiceMode === "sale_invoice") {
            const doc = await createRecurringSaleInvoiceDocument({
              tenantId,
              plan,
              services: planServices,
              party,
              todayIso,
              dueDate: effectiveDate,
              billingMonth,
              fyId: defaultFyId,
              locationId: defaultLocationId,
              allocSaleNumber,
            });
            documentId = doc.id;
            documentNo = doc.number;
            amount = doc.grandTotal;

            if (plan.postingBehavior === "post") {
              await commitDocumentPost(doc.id, nowIso());
              documentPosted = true;

              const runFbr = async (): Promise<{
                outcome: RecurringFbrOutcome;
                message: string;
              }> => {
                if (!plan.submitToFbr)
                  return { outcome: "not_applicable", message: "" };
                if (!canDirectFiscalize) {
                  return {
                    outcome: "pending_submission",
                    message:
                      "Posted — FBR submission requires reviewer approval or direct fiscalize access.",
                  };
                }
                try {
                  const fbrResult = await fiscalizeInvoice(doc.id, "online");
                  if (fbrResult.status === "fiscalized") {
                    return {
                      outcome: "fiscalized",
                      message: fbrResult.irn
                        ? `FBR IRN: ${fbrResult.irn}`
                        : "Fiscalized",
                    };
                  }
                  return {
                    outcome:
                      fbrResult.status === "pending"
                        ? "pending_submission"
                        : "failed",
                    message:
                      fbrResult.message ||
                      "FBR submission failed — retry from Plan History.",
                  };
                } catch (error) {
                  return {
                    outcome: "failed",
                    message:
                      error instanceof Error
                        ? error.message
                        : "FBR submission failed — retry from Plan History.",
                  };
                }
              };

              const [, linked, fbrRes] = await Promise.all([
                audit("document", doc.id, "created_from_recurring", {
                  planId: plan.id,
                  billingMonth,
                  actorId: ctx.user.id,
                }),
                linkPostedSalesDocumentWithResult(doc.id, {
                  force: true,
                  source: "recurring",
                  boardStage: BOARD_RECURRING_COLUMN,
                  recurringPlanId: plan.id,
                  recurringRunId: runId,
                  dueDate: effectiveDate,
                  referenceNo: allocReceivableRef(),
                  allocReferenceNo: allocReceivableRef,
                  defaultTemplate: defaultCollectionTemplate,
                }).catch((err) => {
                  console.error(
                    "[recurring] collections link failed",
                    doc.number,
                    err,
                  );
                  linkError =
                    err instanceof Error
                      ? err.message
                      : "Could not link the invoice to Collections.";
                  return {
                    linked: false,
                    receivableId: null,
                    collectionInvoiceId: null,
                  };
                }),
                runFbr(),
              ]);

              receivableId = linked.receivableId;
              collectionInvoiceId = linked.collectionInvoiceId;
              if (!receivableId) {
                // The sale is posted; keep the run (no duplicate invoice on retry) but flag that Collections has no receivable for it.
                linkError =
                  linkError ||
                  "Posted, but it was not linked to Collections (no receivable was created).";
              } else if (!collectionInvoiceId) {
                linkError =
                  linkError ||
                  "Linked to Collections, but the collection invoice could not be created.";
              }
              fbrOutcome = fbrRes.outcome;
              fbrMessage = fbrRes.message;

              if (
                !item.skipSend &&
                (plan.sendEmailOnPost || plan.sendWhatsAppOnPost) &&
                (fbrOutcome === "pending_submission" || fbrOutcome === "failed")
              ) {
                // An invoice FBR has not accepted must not reach the customer; send it from Invoices once it is fiscalized.
                const held = "Not sent: waiting for FBR to accept the invoice.";
                if (plan.sendEmailOnPost) {
                  emailOutcome = "skipped";
                  emailMessage = held;
                }
                if (plan.sendWhatsAppOnPost) {
                  whatsappOutcome = "skipped";
                  whatsappMessage = held;
                }
              } else if (
                !item.skipSend &&
                (plan.sendEmailOnPost || plan.sendWhatsAppOnPost)
              ) {
                const [emailRes, waRes] = await Promise.all([
                  plan.sendEmailOnPost
                    ? sendRecurringSaleEmail({
                        tenantId,
                        documentId: doc.id,
                        to: partyEmailList(party).join(", "),
                        userId: ctx.user.id,
                      })
                    : Promise.resolve({
                        outcome: "not_applicable",
                        message: "",
                      } as RecurringChannelResult),
                  plan.sendWhatsAppOnPost
                    ? sendRecurringSaleWhatsApp({
                        tenantId,
                        documentId: doc.id,
                        partyId: party.id,
                        phone: party.phone ?? "",
                      })
                    : Promise.resolve({
                        outcome: "not_applicable",
                        message: "",
                      } as RecurringChannelResult),
                ]);
                emailOutcome = emailRes.outcome;
                emailMessage = emailRes.message;
                whatsappOutcome = waRes.outcome;
                whatsappMessage = waRes.message;
                await recordRecurringDeliveries(
                  tenantId,
                  {
                    runId,
                    planId: plan.id,
                    partyName: party.name,
                    invoiceMode: plan.invoiceMode,
                    billingMonth,
                    documentNo,
                    trigger: "generation",
                    actorName: ctx.user.name,
                  },
                  [
                    { channel: "email", result: emailRes, recipient: party.email ?? "" },
                    { channel: "whatsapp", result: waRes, recipient: party.phone ?? "" },
                  ],
                );
              }
            } else {
              documentPosted = true;
              await audit("document", doc.id, "created_from_recurring", {
                planId: plan.id,
                billingMonth,
                actorId: ctx.user.id,
              });
            }
          } else {
            const created = await createRecurringCollectionInvoice({
              tenantId,
              plan,
              party,
              todayIso,
              dueDate: effectiveDate,
              billingMonth,
              actorId: ctx.user.id,
              runId,
              allocReceivableRef,
              allocCollectionInvoiceNo,
              defaultTemplate: defaultCollectionTemplate,
              templateIdOverride: item.templateId,
            });
            receivableId = created.receivableId;
            collectionInvoiceId = created.collectionInvoiceId;
            documentNo = created.invoiceNo;
            amount = created.amount;

            const sentBy = { id: ctx.user.id, name: ctx.user.name };
            if (
              !item.skipSend &&
              (plan.sendEmailOnPost || plan.sendWhatsAppOnPost)
            ) {
              const [emailRes, waRes] = await Promise.all([
                plan.sendEmailOnPost
                  ? sendRecurringCollectionChannel({
                      invoiceId: created.collectionInvoiceId,
                      channel: "email",
                      sentBy,
                    })
                  : Promise.resolve({
                      outcome: "not_applicable",
                      message: "",
                    } as RecurringChannelResult),
                plan.sendWhatsAppOnPost
                  ? sendRecurringCollectionChannel({
                      invoiceId: created.collectionInvoiceId,
                      channel: "whatsapp",
                      sentBy,
                    })
                  : Promise.resolve({
                      outcome: "not_applicable",
                      message: "",
                    } as RecurringChannelResult),
              ]);
              emailOutcome = emailRes.outcome;
              emailMessage = emailRes.message;
              whatsappOutcome = waRes.outcome;
              whatsappMessage = waRes.message;
              await recordRecurringDeliveries(
                tenantId,
                {
                  runId,
                  planId: plan.id,
                  partyName: party.name,
                  invoiceMode: plan.invoiceMode,
                  billingMonth,
                  documentNo,
                  trigger: "generation",
                  actorName: ctx.user.name,
                },
                [
                  { channel: "email", result: emailRes, recipient: party.email ?? "" },
                  { channel: "whatsapp", result: waRes, recipient: party.phone ?? "" },
                ],
              );
            }
          }

          await Promise.all([
            db.recurringBillingRun.update({
              where: { id: runId },
              data: {
                status: "generated",
                documentId,
                documentNo,
                receivableId,
                collectionInvoiceId,
                amount,
                fbrOutcome,
                fbrMessage,
                emailOutcome,
                emailMessage,
                whatsappOutcome,
                whatsappMessage,
                errorMessage: linkError,
              },
            }),
            audit("recurring_plan", plan.id, "generated", {
              actorId: ctx.user.id,
              actorName: ctx.user.name,
              billingMonth,
              early: item.early === true,
              invoiceMode: plan.invoiceMode,
              documentId,
              documentNo,
              receivableId,
              amount,
              fbrOutcome,
              emailOutcome,
              whatsappOutcome,
            }),
          ]);

          return {
            ok: true,
            planId: plan.id,
            partyName: party.name,
            status: "generated",
            message:
              fbrOutcome === "pending_submission"
                ? `${documentNo} generated & posted — FBR pending submission.`
                : fbrOutcome === "failed"
                  ? `${documentNo} generated & posted — FBR submission failed.`
                  : `${documentNo} generated for ${periodLabel}.`,
            runId,
            invoiceMode: plan.invoiceMode,
            documentId,
            documentNo,
            receivableId,
            collectionInvoiceId,
            amount,
            fbrOutcome,
            fbrMessage,
            emailOutcome,
            emailMessage,
            whatsappOutcome,
            whatsappMessage,
          } satisfies GenerateRecurringResult;
        } catch (error) {
          const msg =
            error instanceof Error
              ? error.message
              : "Could not generate recurring invoice.";
          if (
            plan.invoiceMode === "sale_invoice" &&
            documentId &&
            !documentPosted
          ) {
            await db.documentLine
              .deleteMany({ where: { documentId } })
              .catch(() => undefined);
            await db.document
              .deleteMany({ where: { id: documentId, tenantId } })
              .catch(() => undefined);
            documentId = null;
            documentNo = "";
          }
          const runSucceeded = Boolean(
            (plan.invoiceMode === "sale_invoice" &&
              documentId &&
              documentPosted) ||
            (plan.invoiceMode === "collection_receivable" &&
              collectionInvoiceId),
          );
          await Promise.all([
            db.recurringBillingRun.update({
              where: { id: runId },
              data: {
                status: runSucceeded ? "generated" : "failed",
                documentId,
                documentNo,
                receivableId,
                collectionInvoiceId,
                errorMessage: msg,
              },
            }),
            audit("recurring_plan", plan.id, "generation_failed", {
              actorId: ctx.user.id,
              actorName: ctx.user.name,
              billingMonth,
              error: msg,
            }),
          ]);
          return {
            ok: false,
            planId: plan.id,
            partyName: party.name,
            status: "failed",
            message: msg,
            runId,
            documentId,
            documentNo,
            receivableId,
          } satisfies GenerateRecurringResult;
        }
      }),
    );

    if (anyMutated && input.revalidate !== false) {
      revalidateRecurringPaths();
    }

    return results;
  });
}

export async function generateRecurringInvoiceForPlan(input: {
  planId: string;
  billingMonth?: string;
  early?: boolean;
  revalidate?: boolean;
  templateId?: string;
}): Promise<GenerateRecurringResult> {
  const results = await generateRecurringInvoicesBatch({
    items: [
      {
        planId: input.planId,
        billingMonth: input.billingMonth,
        early: input.early,
        skipSend: true,
        templateId: input.templateId,
      },
    ],
    revalidate: input.revalidate ?? true,
  });
  return (
    results[0] ?? {
      ok: false,
      planId: input.planId,
      partyName: "Unknown",
      status: "failed",
      message: "Could not generate recurring invoice.",
    }
  );
}

export async function sendRecurringRunInvoice(input: {
  runId: string;
  channel: "email" | "whatsapp";
  recipientOverride?: string;
  /** CC chosen in the send dialog (email only). Final when set. */
  cc?: string[];
}): Promise<{
  ok: boolean;
  outcome: RecurringChannelOutcome;
  message: string;
}> {
  return meterCpu("action:collections-recurring.sendRun", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.generate" as PermissionKey,
      ctx.permissions,
    );
    const ccChecked =
      input.channel === "email" && input.cc
        ? normalizeCcList(input.cc, input.recipientOverride ?? "")
        : null;
    if (ccChecked && !ccChecked.ok) {
      return { ok: false, outcome: "failed", message: ccChecked.message };
    }
    const ccList = ccChecked?.ok ? ccChecked.cc : undefined;
    const tenantId = await requireTenantId("RecurringBillingRun");

    const rawRun = await db.recurringBillingRun.findFirst({
      where: { id: input.runId, tenantId },
    });
    if (!rawRun)
      return {
        ok: false,
        outcome: "failed",
        message: "Invoice run was not found.",
      };
    const run = normalizeRun(rawRun);
    if (run.status !== "generated") {
      return {
        ok: false,
        outcome: "failed",
        message: "This billing run has no generated invoice to send.",
      };
    }
    const plan = await db.recurringPlan.findFirst({
      where: { id: run.planId, tenantId },
    });
    if (!plan)
      return {
        ok: false,
        outcome: "failed",
        message: "Recurring plan was not found.",
      };
    const party = await db.party.findFirst({
      where: { id: plan.partyId, tenantId },
    });
    if (!party)
      return {
        ok: false,
        outcome: "failed",
        message: "Customer was not found.",
      };

    const override = input.recipientOverride?.trim() ?? "";
    let result: RecurringChannelResult;

    if (run.invoiceMode === "sale_invoice") {
      if (!run.documentId)
        return {
          ok: false,
          outcome: "failed",
          message: "No sale invoice is linked to this run.",
        };
      const doc = await db.document.findFirst({
        where: { id: run.documentId },
        select: "id,status,cancelled",
      });
      if (!doc || doc.cancelled) {
        return {
          ok: false,
          outcome: "failed",
          message: "The sale invoice no longer exists or was cancelled.",
        };
      }
      if (doc.status !== "posted") {
        return {
          ok: false,
          outcome: "failed",
          message: "Post the invoice before sending it.",
        };
      }
      const held = await documentAwaitingFbr(run.documentId);
      if (held) {
        return {
          ok: false,
          outcome: "skipped",
          message: `Fiscalize with FBR first. ${held.reason}`,
        };
      }
      result =
        input.channel === "email"
          ? await sendRecurringSaleEmail({
              tenantId,
              documentId: run.documentId,
              to: override || partyEmailList(party).join(", "),
              userId: ctx.user.id,
              cc: ccList,
            })
          : await sendRecurringSaleWhatsApp({
              tenantId,
              documentId: run.documentId,
              partyId: party.id,
              phone: override || party.phone || "",
            });
    } else {
      if (!run.collectionInvoiceId) {
        return {
          ok: false,
          outcome: "failed",
          message: "No collection invoice is linked to this run.",
        };
      }
      result = await sendRecurringCollectionChannel({
        invoiceId: run.collectionInvoiceId,
        channel: input.channel,
        sentBy: { id: ctx.user.id, name: ctx.user.name },
        recipientOverride: override || undefined,
        cc: ccList,
      });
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
        trigger: "manual",
        actorName: ctx.user.name,
      },
      [
        {
          channel: input.channel,
          result,
          recipient: override || (input.channel === "email" ? party.email : party.phone) || "",
        },
      ],
    );

    await Promise.all([
      db.recurringBillingRun.update({
        where: { id: run.id },
        data:
          input.channel === "email"
            ? { emailOutcome: result.outcome, emailMessage: result.message }
            : {
                whatsappOutcome: result.outcome,
                whatsappMessage: result.message,
              },
      }),
      audit("recurring_plan", plan.id, "invoice_sent", {
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        runId: run.id,
        billingMonth: run.billingMonth,
        channel: input.channel,
        outcome: result.outcome,
      }),
    ]);
    revalidateRecurringPaths();

    return {
      ok: result.outcome === "sent",
      outcome: result.outcome,
      message: result.message,
    };
  });
}

export async function retryRecurringRunFbr(runId: string): Promise<{
  ok: boolean;
  message: string;
  fbrOutcome: RecurringFbrOutcome;
}> {
  return meterCpu("action:collections-recurring.retryFbr", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.generate" as PermissionKey,
      ctx.permissions,
    );
    const tenantId = await requireTenantId("RecurringBillingRun");

    const run = await db.recurringBillingRun.findFirst({
      where: { id: runId, tenantId },
    });
    if (!run || !run.documentId) {
      return {
        ok: false,
        message: "No Sale Invoice is linked to this billing run.",
        fbrOutcome: "failed",
      };
    }

    const direct = await canUserFiscalizeDirect(ctx.user.id, ctx.permissions);
    if (!direct) {
      return {
        ok: false,
        message:
          "Direct FBR submission requires reviewer approval or fiscalize permission.",
        fbrOutcome: "pending_submission",
      };
    }

    const doc = await db.document.findFirst({
      where: { id: run.documentId, tenantId },
    });
    if (!doc) {
      return {
        ok: false,
        message: "Linked Sale Invoice was not found.",
        fbrOutcome: "failed",
      };
    }
    if (doc.fbrStatus === "fiscalized") {
      await db.recurringBillingRun.update({
        where: { id: run.id },
        data: {
          fbrOutcome: "fiscalized",
          fbrMessage: doc.fbrIrn ? `FBR IRN: ${doc.fbrIrn}` : "Fiscalized",
        },
      });
      revalidateRecurringPaths();
      return {
        ok: true,
        message: "Already fiscalized.",
        fbrOutcome: "fiscalized",
      };
    }

    try {
      const result = await fiscalizeInvoice(doc.id, "retry");
      const ok = result.status === "fiscalized";
      const fbrOutcome: RecurringFbrOutcome = ok
        ? "fiscalized"
        : result.status === "pending"
          ? "pending_submission"
          : "failed";
      const msg = ok
        ? result.irn
          ? `FBR IRN: ${result.irn}`
          : "Fiscalized"
        : result.message || "FBR retry failed.";
      await db.recurringBillingRun.update({
        where: { id: run.id },
        data: { fbrOutcome, fbrMessage: msg },
      });
      await audit("recurring_plan", run.planId, "fbr_retried", {
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        runId: run.id,
        documentId: doc.id,
        documentNo: doc.number,
        fbrOutcome,
        message: msg,
      });
      revalidateRecurringPaths();
      return {
        ok,
        message: ok ? `${doc.number} fiscalized (${msg}).` : msg,
        fbrOutcome,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : "FBR retry failed.";
      await db.recurringBillingRun.update({
        where: { id: run.id },
        data: { fbrOutcome: "failed", fbrMessage: msg },
      });
      return { ok: false, message: msg, fbrOutcome: "failed" };
    }
  });
}

function summarizeAuditEvent(
  action: string,
  payload: Record<string, unknown>,
): string {
  const modeLabel =
    payload.invoiceMode === "collection_receivable"
      ? "Collections"
      : "Sale Invoice";
  if (action === "created") {
    if (payload.source === "bulk_import") {
      return `Created ${modeLabel} plan via Bulk Import (${String(payload.postingBehavior ?? "draft")})`;
    }
    return `Created ${modeLabel} plan (${payload.postingBehavior ?? "draft"})`;
  }
  if (action === "updated") {
    if (payload.source === "bulk_import") {
      const summary =
        typeof payload.changesSummary === "string"
          ? payload.changesSummary.trim()
          : "";
      return summary
        ? `Updated plan via Bulk Import (${summary}; applies to future invoices)`
        : "Updated plan via Bulk Import (applies to future invoices)";
    }
    return "Updated plan details (applies to future invoices)";
  }
  if (action === "rolled_back") return "Rolled back imported plan";
  if (action === "paused") return "Paused plan";
  if (action === "resumed") return "Resumed plan";
  if (action === "cancelled") return "Cancelled plan";
  if (action === "skipped")
    return `Skipped generation: ${String(payload.reason ?? "missing customer/service")}`;
  if (action === "generated") {
    const doc = String(payload.documentNo ?? "");
    const month = String(payload.billingMonth ?? "");
    return `Generated ${doc || "invoice"} for ${month ? formatBillingPeriodLabel(month) : "billing period"}`;
  }
  if (action === "generation_failed") {
    return `Generation failed: ${String(payload.error ?? "unknown error")}`;
  }
  if (action === "fbr_retried") {
    return `FBR retry (${String(payload.documentNo ?? "")}): ${String(payload.message ?? payload.fbrOutcome ?? "")}`;
  }
  if (action === "invoice_sent") {
    const channelLabel = payload.channel === "whatsapp" ? "WhatsApp" : "Email";
    return `Sent invoice via ${channelLabel} (${String(payload.outcome ?? "sent")})`;
  }
  return action;
}

export async function loadRecurringPlanHistory(
  planId: string,
): Promise<RecurringPlanHistoryData | null> {
  return meterCpu("action:collections-recurring.history", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission(
      "collections.recurring.view" as PermissionKey,
      ctx.permissions,
    );
    const tenantId = await requireTenantId("RecurringPlan");

    const rawPlan = await db.recurringPlan.findFirst({
      where: { id: planId, tenantId },
    });
    if (!rawPlan) return null;
    const plan = normalizePlan(rawPlan);

    const [rawServices, rawRuns, auditRows, canFiscalizeDirect] =
      await Promise.all([
        db.recurringPlanService.findMany({
          where: { planId, tenantId },
          orderBy: { sortOrder: "asc" },
        }),
        db.recurringBillingRun.findMany({
          where: { planId, tenantId },
          orderBy: { triggeredAt: "desc" },
        }),
        db.auditEvent.findMany({
          where: { tenantId, entity: "recurring_plan", entityId: planId },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        canUserFiscalizeDirect(ctx.user.id, ctx.permissions),
      ]);

    const runsNormalized = rawRuns.map(normalizeRun);
    const docIds = [
      ...new Set(
        runsNormalized
          .map((r) => r.documentId)
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const recIds = [
      ...new Set(
        runsNormalized
          .map((r) => r.receivableId)
          .filter((v): v is string => Boolean(v)),
      ),
    ];

    const [docs, recsById, recsByDoc] = await Promise.all([
      docIds.length
        ? db.document.findMany({
            where: { id: { in: docIds } },
            select:
              "id,number,status,fbrStatus,fbrIrn,fbrInvoiceNumber,cancelled",
          })
        : Promise.resolve([] as Document[]),
      recIds.length
        ? db.receivable.findMany({
            where: { id: { in: recIds } },
            select:
              "id,referenceNo,status,amountTotal,amountPaid,sourceDocumentId,deletedAt",
          })
        : Promise.resolve([] as Receivable[]),
      docIds.length
        ? db.receivable.findMany({
            where: { sourceDocumentId: { in: docIds } },
            select:
              "id,referenceNo,status,amountTotal,amountPaid,sourceDocumentId,deletedAt",
          })
        : Promise.resolve([] as Receivable[]),
    ]);

    const docMap = new Map(docs.map((d) => [d.id, d]));
    const recByIdMap = new Map(recsById.map((r) => [r.id, r]));
    const recByDocMap = new Map(
      recsByDoc
        .filter((r) => r.sourceDocumentId)
        .map((r) => [r.sourceDocumentId!, r]),
    );

    const runs: RecurringPlanHistoryRun[] = runsNormalized.map((run) => {
      const doc = run.documentId ? docMap.get(run.documentId) : undefined;
      const rec =
        (run.receivableId ? recByIdMap.get(run.receivableId) : undefined) ??
        (run.documentId ? recByDocMap.get(run.documentId) : undefined);

      let paymentStatus: RecurringPlanHistoryRun["paymentStatus"] = "unlinked";
      let amountPaid = 0;
      let outstanding = run.amount;
      if (doc && doc.status === "draft") {
        paymentStatus = "draft";
      } else if (rec && !rec.deletedAt) {
        amountPaid = Number(rec.amountPaid) || 0;
        outstanding = outstandingOf(rec);
        if (rec.status === "paid" || outstanding <= 0.005)
          paymentStatus = "paid";
        else if (rec.status === "disputed") paymentStatus = "disputed";
        else if (rec.status === "written_off") paymentStatus = "written_off";
        else if (amountPaid > 0.005) paymentStatus = "partial";
        else paymentStatus = "pending";
      }

      const liveFbrStatus = doc?.fbrStatus ?? null;
      const effectiveFbrOutcome: RecurringFbrOutcome = doc?.cancelled
        ? "not_applicable"
        : liveFbrStatus === "fiscalized"
          ? "fiscalized"
          : liveFbrStatus === "failed"
            ? "failed"
            : run.fbrOutcome;

      return {
        ...run,
        fbrOutcome: effectiveFbrOutcome,
        periodLabel: formatBillingPeriodLabel(run.billingMonth),
        documentStatus:
          doc?.status ??
          (run.invoiceMode === "collection_receivable" ? "final" : null),
        liveFbrStatus,
        liveFbrIrn: doc?.fbrInvoiceNumber || doc?.fbrIrn || null,
        paymentStatus,
        amountPaid,
        outstanding,
        receivableReferenceNo: rec?.referenceNo ?? null,
      };
    });

    const auditEvents: RecurringPlanAuditItem[] = auditRows.map((evt) => {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(evt.payload || "{}") as Record<string, unknown>;
      } catch {
        payload = {};
      }
      return {
        id: evt.id,
        action: evt.action,
        createdAt: evt.createdAt,
        actorName: String(payload.actorName || "System"),
        summary: summarizeAuditEvent(evt.action, payload),
        payload,
      };
    });

    return {
      plan,
      services: rawServices.map(normalizeService),
      runs,
      auditEvents,
      canGenerate: hasPermission(
        "collections.recurring.generate" as PermissionKey,
        ctx.permissions,
      ),
      canFiscalizeDirect,
    };
  });
}


export async function loadRecurringWhatsAppTemplateSummary(): Promise<{
  id: string;
  label: string;
  metaTemplateName: string;
}> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.recurring.view" as PermissionKey, ctx.permissions);
  await requireTenantId("RecurringPlan");
  const selected = await loadRecurringWhatsAppNotice();
  return describeRecurringWhatsAppNotice(selected);
}

export async function loadRecurringWhatsAppTemplateSetting(): Promise<{
  selected: string;
  options: RecurringWhatsAppTemplateOption[];
  canManage: boolean;
}> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.recurring.view" as PermissionKey, ctx.permissions);
  const tenantId = await requireTenantId("RecurringPlan");
  const [selected, options] = await Promise.all([
    loadRecurringWhatsAppNotice(),
    listRecurringWhatsAppTemplateOptions(tenantId),
  ]);
  return {
    selected,
    options,
    canManage: hasPermission("collections.recurring.manage" as PermissionKey, ctx.permissions),
  };
}

export async function saveRecurringWhatsAppTemplateSetting(
  noticeId: string,
): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.recurring.manage" as PermissionKey, ctx.permissions);
  const tenantId = await requireTenantId("RecurringPlan");
  if (!isRecurringWhatsAppNotice(noticeId)) return { ok: false, message: "Unknown template." };
  if ((await loadWhatsAppNoticeGrants(tenantId))[noticeId] !== true) {
    return { ok: false, message: "That message is not enabled for this company." };
  }
  const options = await listRecurringWhatsAppTemplateOptions(tenantId);
  if (!options.find((o) => o.id === noticeId)?.approved) {
    return { ok: false, message: "That template is not approved on this WhatsApp account." };
  }
  await saveRecurringWhatsAppNotice(noticeId);
  return { ok: true, message: "Recurring WhatsApp template saved." };
}
