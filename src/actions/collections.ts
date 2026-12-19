"use server";

import { cacheMeterHooks, meterCpu } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";
import { revalidatePath } from "next/cache";
import {
  businessDateIso,
  isOverdue,
  isReceivableStatus,
  outstandingOf,
  RECEIVABLE_STATUSES,
} from "@/lib/collections/status";
import { RECENT_ACTIVITY_LIMIT, buildCollectionsOverview, type CollectionsOverview, type OverviewHistory } from "@/lib/collections/overview";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { isBuiltInPartyType, normalizePartyType, parseReceivableSettings, rememberService } from "@/lib/collections/receivable-settings";
import { overviewRange, type OverviewPeriodState } from "@/lib/collections/overview-period";
import {
  compareReceivableRows,
  matchesReceivableFilter,
  sortReceivableRows,
  type ReceivableListSort,
  type ReceivablesFilter,
} from "@/lib/collections/receivable-filters";
import { buildReceivablesExcel } from "@/lib/collections/receivables-excel";
import { resolveCompanyForSession } from "@/lib/company-context";
export type { CollectionsOverview } from "@/lib/collections/overview";
export type { ReceivablesFilter } from "@/lib/collections/receivable-filters";
import {
  buildReceivableSparkSeries,
  type ReceivableSparkSeries,
} from "@/lib/collections/receivable-spark";
import { activeInvoiceIdsForReceivable } from "@/lib/collections/active-invoice";
import { IMPORTED_RECEIVABLE_BILL_TYPES } from "@/lib/collections/bill-type-templates";
import { summarizeBankCredits } from "@/lib/bank-statement/store";
import { visibleInvoiceIdsByReceivable } from "@/lib/collections/merge-invoices";
import { isExceptionStatus, resolveCollectionPayment, transitionDenial } from "@/lib/collections/transition-policy";
import { isSettlementKind, resolveSettlement, settlementAdjustmentsEnabled, type SettlementKind } from "@/lib/collections/settlement";
import { nextReceivableReference } from "@/lib/collections/numbering";
import { validateReceivableForm } from "@/lib/collections/receivable-form";
import {
  describeReceivableEdit,
  diffReceivableEdit,
  invoicesOutOfStep,
  type ReceivableEditSnapshot,
  type ReceivableInvoiceRef,
} from "@/lib/collections/receivable-edit-audit";
import { isUsableEmail } from "@/lib/collections/attention";
import { INVALID_MOBILE_MESSAGE, parsePkMobile } from "@/lib/phone-pk";
import {
  loadCollectionsSettings,
  loadRequireReasonOnBackwardMove,
  saveCollectionsSettings,
  type CollectionsSettings,
} from "@/lib/collections/settings";
import { boardPaidCutoffMs, isOffBoardRow, isOlderPaidRow, type ReceivableMovePatch } from "@/lib/collections/board";
import { after } from "next/server";
import { sendPaymentThanks } from "@/lib/collections/payment-thanks";
import { clearBillingReceivableMonthly, moveBillingReceivablesToMonthly } from "@/lib/collections/whatsapp-billing/service";
import { registerCollectionsCacheInvalidator } from "@/lib/collections/cache-invalidation";
import { ensureCollectionClientParty } from "@/lib/collections/party-sync";
import { normalizePartyNameKey } from "@/lib/collections/party-sync-rules";
import { db } from "@/lib/db";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { usedServiceNamesCache } from "@/lib/collections/used-service-cache";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireTenantId } from "@/lib/tenant-scope";
import type { CollectionsSearchAssist } from "@/lib/collections/search-assist";
import {
  guardPermission,
  isPermissionDenied,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import type {
  Receivable,
  ReceivablePayment,
  ReceivableStatus,
  ReceivableStatusHistory,
  CollectionDispatchLog,
  CollectionInvoice,
} from "@/types/database";

type Ctx = Awaited<ReturnType<typeof requireSessionPermissions>>;

function isStaff(ctx: Ctx): boolean {
  return ctx.user.role === "staff";
}

function requireAdminRole(ctx: Ctx, what: string): void {
  if (isStaff(ctx)) throw new Error(`Only an admin can ${what}.`);
}

function nowIso() {
  return new Date().toISOString();
}

async function writeHistory(args: {
  tenantId: string;
  receivableId: string;
  fromStatus: string;
  toStatus: string;
  ctx: Ctx;
  reason?: string;
  via?: ReceivableStatusHistory["via"];
}) {
  await db.receivableStatusHistory.create({
    data: {
      tenantId: args.tenantId,
      receivableId: args.receivableId,
      fromStatus: args.fromStatus,
      toStatus: args.toStatus,
      changedBy: args.ctx.user.id,
      changedByName: args.ctx.user.name,
      changedAt: nowIso(),
      reason: args.reason ?? "",
      via: args.via ?? "api",
    },
  });
}

/**
 * Leaves a trace when an existing receivable is edited: a history row (who, when, what changed) and an
 * AuditEvent with before/after values. A sent invoice is never rewritten here; the history notes when its
 * total no longer matches. Logging never blocks the save.
 */
async function recordReceivableEdit(args: {
  existing: ReceivableEditSnapshot & { id: string; status: string };
  after: ReceivableEditSnapshot;
  ctx: Ctx;
  tenantId: string;
}) {
  try {
    const changes = diffReceivableEdit(args.existing, args.after);
    if (!changes.length) return;
    let stale: ReceivableInvoiceRef[] = [];
    if (changes.some((c) => c.field === "amountTotal")) {
      const ids = await activeInvoiceIdsForReceivable(args.existing.id);
      const invoices = ids.length ? await db.collectionInvoice.findMany({ where: { id: { in: ids } } }) : [];
      stale = invoicesOutOfStep(
        invoices
          .filter((invoice) => invoice.status === "final")
          .map((invoice) => ({ invoiceNo: invoice.invoiceNo, total: Number(invoice.total) })),
        Number(args.after.amountTotal),
      );
    }
    const reason = describeReceivableEdit(changes, stale);
    await writeHistory({
      tenantId: args.tenantId,
      receivableId: args.existing.id,
      fromStatus: args.existing.status,
      toStatus: args.existing.status,
      ctx: args.ctx,
      reason,
      via: "api",
    });
    await db.auditEvent.create({
      data: {
        tenantId: args.tenantId,
        entity: "Receivable",
        entityId: args.existing.id,
        action: "edit",
        payload: JSON.stringify({
          actorId: args.ctx.user.id,
          actorName: args.ctx.user.name,
          changes,
          invoicesNotUpdated: stale,
        }),
        createdAt: nowIso(),
      },
    });
  } catch (err) {
    console.error("[collections] could not record receivable edit", err);
  }
}

function revalidateCollections(options: { skipBoard?: boolean } = {}) {
  // Every collections write passes through here, so this instance never serves a cached list after one.
  collectedTotalCache.invalidate();
  overviewBaseCache.clear();
  revalidatePath("/collections/receivables");
  // A board move returns the changed row, so re-rendering the whole board page (every receivable again) is skipped.
  if (!options.skipBoard) revalidatePath("/collections/board");
  revalidatePath("/collections/payments");
  revalidatePath("/collections/invoices");
}

// ---------------------------------------------------------------------------
// List / detail
// ---------------------------------------------------------------------------

export type ReceivableListInvoiceSummary = {
  id: string;
  invoiceNo: string;
  total: number;
  status: CollectionInvoice["status"];
  createdAt: string;
  issueDate: string;
};

export type ReceivableListRow = Receivable & {
  outstanding: number;
  overdue: boolean;
  /** Total discount given on this receivable (kind discount payments). 0 when none. */
  discountGiven?: number;
  invoiceCount: number;
  invoices: ReceivableListInvoiceSummary[];
  lastDispatch: { channel: string; status: string; sentAt: string } | null;
  assignedToName: string;
  /** True when this receivable has an invoice that was sent (via dispatch, WhatsApp/Email billing, or manual Sent status) and is not cancelled/void/draft-only/written-off. Set when `includeSentStatus: true`. */
  invoiceSent?: boolean;
  /** Present only when this row came from the typo-tolerant fallback. */
  searchScore?: number;
  /** Invoice template of the sale document this receivable came from (e.g. the electricity or rental bill). */
  sourceInvoiceTemplateId?: string | null;
  /** Billing month (YYYY-MM) of that source bill; the bill-amount hover shows it instead of the invoice date. */
  sourceBillingPeriod?: string | null;
};

type ReceivableFuzzyPayload = {
  total?: unknown;
  suggestion?: unknown;
  rows?: unknown;
};

async function fuzzyReceivableMatches(
  tenantId: string,
  filter: ReceivablesFilter,
  sort: "priority" | "newest" | "balance",
): Promise<{ rows: Array<{ receivable: Receivable; score: number }>; searchAssist: CollectionsSearchAssist } | null> {
  const query = filter.q?.trim() ?? "";
  if (query.length < 3) return null;

  let payload: ReceivableFuzzyPayload;
  try {
    payload = await db.rpc<ReceivableFuzzyPayload>("receivable_fuzzy_search", {
      p_tenant_id: tenantId,
      p_filters: {
        q: query,
        statuses: filter.statuses ?? [],
        awaitingPaymentOnly: filter.awaitingPaymentOnly === true,
        openOnly: filter.openOnly === true,
        overdueOnly: filter.overdueOnly === true,
        partyType: filter.partyType ?? "",
        from: filter.from ?? "",
        to: filter.to ?? "",
        ageing: filter.ageing ?? "",
        today: businessDateIso(),
        sort,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/PGRST202|42883|schema cache/i.test(message)) return null;
    throw error;
  }

  const rawRows = Array.isArray(payload.rows) ? payload.rows as Array<Record<string, unknown>> : [];
  const matches = rawRows.flatMap((row) => {
    const id = typeof row.id === "string" ? row.id : "";
    const score = Number(row.score);
    const suggestion = typeof row.suggestion === "string" ? row.suggestion.trim() : "";
    return id && suggestion && Number.isFinite(score) ? [{ id, score, suggestion }] : [];
  });
  if (!matches.length) return null;

  const records = await findManyInChunks(matches.map((match) => match.id), (chunk) =>
    db.receivable.findMany({ where: { tenantId, deletedAt: null, id: { in: chunk } } }),
  );
  const recordById = new Map(records
    .filter((row) => matchesReceivableFilter(row, { ...filter, q: undefined }))
    .map((row) => [row.id, row]));
  const rankedRows = matches.flatMap((match) => {
    const receivable = recordById.get(match.id);
    return receivable ? [{ receivable, score: match.score }] : [];
  });
  if (!rankedRows.length) return null;

  const firstSuggestion = matches[0]!.suggestion;
  const suggestedQuery = typeof payload.suggestion === "string" && payload.suggestion.trim()
    ? payload.suggestion.trim()
    : firstSuggestion;
  const count = Number(payload.total);
  return {
    rows: rankedRows,
    searchAssist: {
      originalQuery: query,
      suggestedQuery,
      matchCount: Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : rankedRows.length,
    },
  };
}

/**
 * Columns the board never reads (the types keep them, so they are simply absent at runtime on a board row):
 * tags, quotation table, the import batch, the billing run, creator, board position and work date.
 */
const BOARD_RECEIVABLE_SELECT =
  "id,tenantId,referenceNo,partyType,partyId,partyName,contactName,contactEmail,contactPhone,description,projectRef,dueDate,currency,amountTotal,amountPaid,previousBalance,previousBalanceItems,taxRate,taxAmount,status,assignedTo,source,notes,deletedAt,createdAt,updatedAt,invoiceDate,taxId,doNotMessage,cadence,parentId,boardStage,sourceDocumentId,sourceDocumentNo,recurringPlanId";

async function loadReceivables(filter: ReceivablesFilter = {}, shape: { select?: string; sort?: boolean } = {}): Promise<Receivable[]> {
  const now = new Date();
  const select = shape.select;
  const where: Record<string, string | null> = filter.partyId
    ? { deletedAt: null, partyId: filter.partyId }
    : { deletedAt: null };
  const search = filter.q?.trim()
    ? {
        columns: ["referenceNo", "partyName", "contactName", "description", "projectRef", "tags"],
        term: filter.q.trim(),
        literal: true,
      }
    : undefined;
  let rows: Receivable[];
  if (search) {
    rows = await loadParallelPages(
      () => db.receivable.count({ where, search }),
      (range) => db.receivable.findMany({ where, orderBy: { id: "asc" }, range, search, ...(select ? { select } : {}) }),
    );
  } else {
    // Optimistically read page 0 first; only pay for a count query when a second page exists.
    const firstPage = await db.receivable.findMany({ where, orderBy: { id: "asc" }, range: { from: 0, to: PAGE_SIZE - 1 }, ...(select ? { select } : {}) });
    if (firstPage.length < PAGE_SIZE) {
      rows = firstPage;
    } else {
      const rest = await loadParallelPages(
        () => db.receivable.count({ where }),
        (range) => range.from === 0 ? Promise.resolve(firstPage) : db.receivable.findMany({ where, orderBy: { id: "asc" }, range, ...(select ? { select } : {}) }),
      );
      rows = rest;
    }
  }
  const matching = rows.filter((row) => matchesReceivableFilter(row, filter, now));
  // The board sorts every column itself, so it skips this sort.
  return shape.sort === false ? matching : matching.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

const RECEIVABLE_INVOICE_LINK_SELECT =
  "id,receivableId,invoiceNo,total,status,createdAt,issueDate";

function isMissingMergedIntoColumn(error: unknown): boolean {
  return error instanceof Error && (error.message.includes("42703") || error.message.includes("mergedIntoId"));
}

/** PostgREST puts `.in()` filters in the URL, which fails past ~16KB. 150 UUIDs * ~37 bytes is
 * ~5.5KB, leaving headroom for the select/order params below. */
const IN_FILTER_CHUNK = 150;

type InvoiceLinkWhere = { receivableId?: { in: string[] }; id?: { in: string[] } };

/** Invoice rows for the pending list. Falls back when the merge column is not migrated yet. */
async function listInvoicesWhere(
  where: InvoiceLinkWhere,
  range?: { from: number; to: number },
): Promise<CollectionInvoice[]> {
  const orderBy = { createdAt: "desc" as const };
  try {
    return await db.collectionInvoice.findMany({
      where,
      select: `${RECEIVABLE_INVOICE_LINK_SELECT},mergedIntoId`,
      orderBy,
      range,
    });
  } catch (error) {
    if (!isMissingMergedIntoColumn(error)) throw error;
    const rows = await db.collectionInvoice.findMany({
      where,
      select: RECEIVABLE_INVOICE_LINK_SELECT,
      orderBy,
      range,
    });
    return rows.map((row) => ({ ...row, mergedIntoId: null }));
  }
}

const PAGE_SIZE = 1000;
const PAGE_CONCURRENCY = 6;

/** Count, then fetch PostgREST pages together instead of walking them one by one. */
async function loadParallelPages<T>(
  count: () => Promise<number>,
  load: (range: { from: number; to: number }) => Promise<T[]>,
): Promise<T[]> {
  const total = await count();
  if (total <= 0) return [];
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const pages: T[][] = Array.from({ length: pageCount }, () => []);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= pageCount) return;
      const from = index * PAGE_SIZE;
      pages[index] = await load({ from, to: Math.min(from + PAGE_SIZE, total) - 1 });
    }
  }
  await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY, pageCount) }, () => worker()));
  return pages.flat();
}

function idChunks(ids: string[]): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += IN_FILTER_CHUNK) {
    chunks.push(ids.slice(index, index + IN_FILTER_CHUNK));
  }
  return chunks;
}

async function findManyInChunks<T>(ids: string[], load: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  if (!ids.length) return [];
  const pages = await Promise.all(idChunks(ids).map((chunk) => load(chunk)));
  return pages.flat();
}

/** One page per chunk is the common case. A full page means that chunk continues. */
async function pageChunk<T>(load: (range: { from: number; to: number }) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 20_000; from += PAGE_SIZE) {
    const page = await load({ from, to: from + PAGE_SIZE - 1 });
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

/**
 * All approved payments to date, the same figure the overview's "Overall collected" uses. It reads only the
 * two payment columns it sums (not receivables or history like the overview base) and is reused for a few
 * seconds; revalidateCollections clears it on this instance after a write.
 */
const collectedTotalCache = createTtlCache<number>(8_000, 100, Date.now, cacheMeterHooks("collections-collected"));

async function allTimeCollected(): Promise<number> {
  const tenantId = await requireTenantId("Collections");
  return collectedTotalCache.get(tenantId, async () => {
    const paymentWhere = { approvalStatus: "approved", kind: "payment" };
    const payments = await loadParallelPages(
      () => db.receivablePayment.count({ where: paymentWhere }),
      (range) => db.receivablePayment.findMany({
        select: "amount,paidOn",
        where: paymentWhere,
        orderBy: { id: "asc" },
        range,
      }),
    );
    const today = businessDateIso(new Date());
    return payments
      .filter((payment) => payment.paidOn <= today)
      .reduce((total, payment) => total + (Number(payment.amount) || 0), 0);
  });
}

/** The five reads behind a receivable list, one per table in chunks of 150 ids. Used when the database function is unavailable. */
async function loadListDetailsSeparately(idList: string[], flags: { includeMeta: boolean; includeSparklines: boolean }) {
  const { includeMeta, includeSparklines } = flags;
  const [directInvoices, invoiceLines, dispatchRows, paymentRows, historyRows] = await Promise.all([
    findManyInChunks(idList, (chunk) =>
      pageChunk((range) => listInvoicesWhere({ receivableId: { in: chunk } }, range)),
    ),
    findManyInChunks(idList, (chunk) =>
      pageChunk((range) =>
        db.collectionInvoiceLine.findMany({
          where: { receivableId: { in: chunk } },
          select: "invoiceId,receivableId",
          range,
        }),
      ),
    ),
    includeMeta
      ? findManyInChunks(idList, (chunk) =>
          pageChunk((range) =>
            db.collectionDispatchLog.findMany({
              where: { receivableId: { in: chunk } },
              select: "receivableId,channel,status,sentAt",
              orderBy: { sentAt: "desc" },
              range,
            }),
          ),
        )
      : Promise.resolve([]),
    includeSparklines
      ? findManyInChunks(idList, (chunk) =>
          pageChunk((range) =>
            db.receivablePayment.findMany({
              where: { receivableId: { in: chunk } },
              select: "receivableId,amount,paidOn,approvalStatus",
              range,
            }),
          ),
        )
      : Promise.resolve([]),
    includeSparklines
      ? findManyInChunks(idList, (chunk) =>
          pageChunk((range) =>
            db.receivableStatusHistory.findMany({
              where: { receivableId: { in: chunk } },
              select: "receivableId,toStatus,changedAt",
              range,
            }),
          ),
        )
      : Promise.resolve([]),
  ]);
  const knownInvoiceIds = new Set(directInvoices.map((invoice) => invoice.id));
  const extraInvoiceIds = [...new Set(invoiceLines.map((line) => line.invoiceId))].filter((id) => !knownInvoiceIds.has(id));
  const extraInvoices = await findManyInChunks(extraInvoiceIds, (chunk) =>
    pageChunk((range) => listInvoicesWhere({ id: { in: chunk } }, range)),
  );
  return { invoices: [...directInvoices, ...extraInvoices], invoiceLines, dispatchRows, paymentRows, historyRows };
}

type ListDetails = Awaited<ReturnType<typeof loadListDetailsSeparately>> & {
  /** Receivables with a sent invoice, from the database function. Absent when it could not provide them. */
  sentIds?: string[];
};

// Set once get_receivable_list_details is known to be missing (migration not applied), so the list uses the separate reads for a while.
let listDetailsRpcMissingUntil = 0;
// Same for the newer p_include_sent_flags parameter (migration 20261128120000), so an older function still serves the rest.
let listDetailsSentFlagsMissingUntil = 0;
const RPC_MISSING = /does not exist|schema cache|could not find the function/i;

/**
 * Invoices, invoice lines, dispatches, payments and status history for a list of receivables. One database call
 * (get_receivable_list_details, CPU audit #5) replaces about eight chunked reads; any failure falls back to them.
 * With includeSentFlags it also answers which receivables have a sent invoice, replacing four more chunked reads.
 */
async function loadListDetails(idList: string[], flags: { includeMeta: boolean; includeSparklines: boolean; includeSentFlags?: boolean }): Promise<ListDetails> {
  if (process.env.VITEST !== "true" && Date.now() >= listDetailsRpcMissingUntil) {
    try {
      const tenantId = await requireTenantId("Collections");
      const client = getSupabaseServiceRole();
      const base = {
        p_tenant: tenantId,
        p_ids: idList,
        p_include_dispatches: flags.includeMeta,
        p_include_payments_history: flags.includeSparklines,
      };
      let askedSentFlags = Boolean(flags.includeSentFlags) && Date.now() >= listDetailsSentFlagsMissingUntil;
      let { data, error } = await client.rpc("get_receivable_list_details", askedSentFlags ? { ...base, p_include_sent_flags: true } : base);
      if (error && askedSentFlags && RPC_MISSING.test(error.message ?? "")) {
        listDetailsSentFlagsMissingUntil = Date.now() + 10 * 60_000;
        askedSentFlags = false;
        ({ data, error } = await client.rpc("get_receivable_list_details", base));
      }
      if (!error && data && typeof data === "object") {
        const d = data as Record<string, unknown>;
        const list = (key: string) => (Array.isArray(d[key]) ? d[key] : []);
        return {
          invoices: list("invoices"),
          invoiceLines: list("lines"),
          dispatchRows: list("dispatches"),
          paymentRows: list("payments"),
          historyRows: list("history"),
          ...(askedSentFlags && Array.isArray(d.sentIds) ? { sentIds: d.sentIds as string[] } : {}),
        } as unknown as ListDetails;
      }
      if (error && RPC_MISSING.test(error.message ?? "")) {
        listDetailsRpcMissingUntil = Date.now() + 10 * 60_000;
      }
    } catch {
      // No service-role configuration or a transport error: use the separate reads.
    }
  }
  return loadListDetailsSeparately(idList, flags);
}

export type ReceivableListReason = "page" | "filter" | "search-base" | "search-fuzzy" | "deferred" | "after-write" | "retry" | "board" | "export";

async function listReceivablesImpl(
  filter: ReceivablesFilter = {},
  options: {
    includeSparklines?: boolean; includeTotals?: boolean; includeMeta?: boolean; includeSentStatus?: boolean; sort?: "priority" | "newest" | "balance"; fresh?: boolean;
    /** Why the list was requested. Only recorded on the CPU meter (CPU audit #9, S2); it never changes the result. */
    reason?: ReceivableListReason;
    /**
     * The Collection Board's shape: narrower columns, no server sort, no rows the board never shows, and paid
     * receivables older than the paid window left out ("recent"), or only those ("older").
     */
    board?: "recent" | "older";
  } = {},
): Promise<{
  rows: ReceivableListRow[];
  totals: { count: number; total: number; outstanding: number; collected: number };
  sparklines: ReceivableSparkSeries;
  searchAssist: CollectionsSearchAssist | null;
  /** Board only: how many older paid receivables were left out of this list. */
  hiddenPaidCount?: number;
}> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);
  const includeSparklines = options.includeSparklines !== false;
  const includeTotals = options.includeTotals !== false;
  const includeMeta = options.includeMeta !== false;
  const includeSentStatus = options.includeSentStatus === true;

  // The all-time collected total does not depend on the filter, so it loads alongside the list.
  const collectedPromise = includeTotals ? allTimeCollected() : Promise.resolve(0);
  collectedPromise.catch(() => undefined);
  const loadedRows = await meterCpu("collections:list.load-receivables", () =>
    loadReceivables(filter, options.board ? { select: BOARD_RECEIVABLE_SELECT, sort: false } : {}),
  );
  let hiddenPaidCount = 0;
  let exactRows = loadedRows;
  if (options.board) {
    const cutoff = boardPaidCutoffMs();
    exactRows = [];
    for (const row of loadedRows) {
      if (isOffBoardRow(row)) continue;
      const older = isOlderPaidRow(row, cutoff);
      if (older && options.board === "recent") { hiddenPaidCount += 1; continue; }
      if (!older && options.board === "older") continue;
      exactRows.push(row);
    }
  }
  let rows = exactRows;
  let searchAssist: CollectionsSearchAssist | null = null;
  const scoreById = new Map<string, number>();
  if (!exactRows.length && (filter.q?.trim().length ?? 0) >= 3) {
    const tenantId = await requireTenantId();
    const fuzzy = await fuzzyReceivableMatches(tenantId, filter, options.sort ?? "priority");
    if (fuzzy) {
      rows = fuzzy.rows.map(({ receivable, score }) => {
        scoreById.set(receivable.id, score);
        return receivable;
      });
      searchAssist = fuzzy.searchAssist;
    }
  }
  const idList = rows.map((row) => row.id);
  const ids = new Set(idList);
  const emptySparklines = () => buildReceivableSparkSeries([], [], [], businessDateIso());
  if (!idList.length) {
    return { rows: [], totals: { count: 0, total: 0, outstanding: 0, collected: await collectedPromise }, sparklines: emptySparklines(), searchAssist: null, ...(options.board ? { hiddenPaidCount } : {}) };
  }

  const assignedIds = [...new Set(rows.map((row) => row.assignedTo).filter((id): id is string => Boolean(id)))];
  const sentCheckIds = includeSentStatus
    ? rows
        .filter(
          (row) =>
            row.status !== "sent" &&
            row.status !== "written_off" &&
            row.source !== "bank_statement" &&
            row.source !== "bank_statement_debit",
        )
        .map((row) => row.id)
    : [];

  // One nested row for the whole detail fan-out: read its db column for the round trips and its wall time for the wait.
  // The sent-invoice reads (history, dispatch, WhatsApp and email billing) only run when the details call could not
  // answer "which receivables were sent" itself, so the details come first and then those reads, if any.
  const [details, users] = await meterCpu("collections:list.details", () => Promise.all([
    loadListDetails(idList, { includeMeta, includeSparklines, includeSentFlags: includeSentStatus && sentCheckIds.length > 0 }),
    // Only the people rows are assigned to are needed for the name column, so skip the read when nobody is.
    includeMeta && assignedIds.length
      ? findManyInChunks(assignedIds, (chunk) =>
          db.appUser.findMany({ where: { tenantId: rows[0]?.tenantId ?? "", id: { in: chunk } }, select: "id,name" }),
        ).catch(() => [])
      : Promise.resolve([]),
  ]));
  const needSentReads = includeSentStatus && sentCheckIds.length > 0 && !details.sentIds;
  const [sentHistoryRows, sentDispatchRows, sentWaRows, sentEmailRows] = needSentReads
    ? await meterCpu("collections:list.sent-flags", () => Promise.all([
        !includeSparklines
          ? findManyInChunks(sentCheckIds, (chunk) =>
              pageChunk((range) =>
                db.receivableStatusHistory.findMany({
                  where: { receivableId: { in: chunk }, toStatus: "sent" },
                  select: "receivableId",
                  range,
                }),
              ),
            )
          : Promise.resolve([]),
        !includeMeta
          ? findManyInChunks(sentCheckIds, (chunk) =>
              pageChunk((range) =>
                db.collectionDispatchLog.findMany({
                  where: { receivableId: { in: chunk }, status: { in: ["sent", "delivered"] } },
                  select: "receivableId",
                  range,
                }),
              ),
            )
          : Promise.resolve([]),
        db.whatsAppBillingMessage?.findMany
          ? findManyInChunks(sentCheckIds, (chunk) =>
              pageChunk((range) =>
                db.whatsAppBillingMessage.findMany({
                  where: { receivableId: { in: chunk }, status: { in: ["sent", "delivered", "read"] } },
                  select: "receivableId,documentKind,trigger",
                  range,
                }),
              ),
            ).catch(() => [])
          : Promise.resolve([]),
        db.emailBillingMessage?.findMany
          ? findManyInChunks(sentCheckIds, (chunk) =>
              pageChunk((range) =>
                db.emailBillingMessage.findMany({
                  where: { receivableId: { in: chunk }, status: { in: ["sent", "delivered"] } },
                  select: "receivableId",
                  range,
                }),
              ),
            ).catch(() => [])
          : Promise.resolve([]),
      ]))
    : [[], [], [], []] as [Array<{ receivableId: string }>, Array<{ receivableId: string }>, Array<{ receivableId: string; documentKind?: string | null; trigger?: string | null }>, Array<{ receivableId: string }>];
  const { invoiceLines, dispatchRows, paymentRows, historyRows } = details;
  const invoices = [...details.invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  const dispatches = dispatchRows.filter((log) => ids.has(log.receivableId));
  const visibleIds = visibleInvoiceIdsByReceivable(invoices, invoiceLines);
  const anyInvoiceReceivableIds = new Set<string>();
  if (includeSentStatus) {
    for (const inv of invoices) if (inv.receivableId) anyInvoiceReceivableIds.add(inv.receivableId);
    for (const line of invoiceLines) if (line.receivableId) anyInvoiceReceivableIds.add(line.receivableId);
  }
  const sentReceivableIds = new Set<string>();
  if (includeSentStatus) {
    for (const r of rows) {
      if (r.status === "sent") sentReceivableIds.add(r.id);
    }
    for (const h of includeSparklines ? historyRows.filter((item) => item.toStatus === "sent") : sentHistoryRows) {
      if (h.receivableId) sentReceivableIds.add(h.receivableId);
    }
    for (const d of includeMeta ? dispatchRows.filter((item) => item.status === "sent" || item.status === "delivered") : sentDispatchRows) {
      if (d.receivableId) sentReceivableIds.add(d.receivableId);
    }
    for (const id of details.sentIds ?? []) sentReceivableIds.add(id);
    for (const w of sentWaRows) {
      if (w.receivableId && (w.documentKind ?? "invoice") === "invoice" && w.trigger !== "payment_thanks") {
        sentReceivableIds.add(w.receivableId);
      }
    }
    for (const e of sentEmailRows) {
      if (e.receivableId) sentReceivableIds.add(e.receivableId);
    }
  }
  const summaryById = new Map<string, ReceivableListInvoiceSummary>(
    invoices.map((inv) => [
      inv.id,
      {
        id: inv.id,
        invoiceNo: inv.invoiceNo,
        total: Number(inv.total) || 0,
        status: inv.status,
        createdAt: inv.createdAt,
        issueDate: inv.issueDate,
      },
    ]),
  );
  const invoicesByReceivable = new Map<string, ReceivableListInvoiceSummary[]>();
  for (const [receivableId, invoiceIdList] of visibleIds) {
    const summaries = invoiceIdList
      .map((invoiceId) => summaryById.get(invoiceId))
      .filter((summary): summary is ReceivableListInvoiceSummary => Boolean(summary));
    if (summaries.length) invoicesByReceivable.set(receivableId, summaries);
  }
  const lastDispatchByReceivable = new Map<string, CollectionDispatchLog>();
  for (const log of dispatches) {
    if (!lastDispatchByReceivable.has(log.receivableId)) {
      lastDispatchByReceivable.set(log.receivableId, log);
    }
  }
  const userNames = new Map(users.map((u) => [u.id, u.name]));
  // Which invoice template each source sale document used (electricity / rental bill columns on the list).
  const sourceDocIds = [...new Set(rows.map((r) => r.sourceDocumentId).filter((id): id is string => Boolean(id)))];
  const sourceDocs = sourceDocIds.length
    ? await findManyInChunks(sourceDocIds, (chunk) =>
        db.document.findMany({ where: { id: { in: chunk } }, select: "id,invoiceTemplateId,billingPeriod" }),
      ).catch(() => [])
    : [];
  const templateByDocId = new Map(sourceDocs.map((d) => [d.id, d.invoiceTemplateId ?? null]));
  const billingPeriodByDocId = new Map(sourceDocs.map((d) => [d.id, d.billingPeriod ? String(d.billingPeriod).slice(0, 7) : null]));

  // Discounts given, summed per receivable. The board shows them on the card; discount rows are few, so this stays one small read.
  const discountByReceivable = new Map<string, number>();
  const discountRows = ids.size
    ? await findManyInChunks([...ids], (chunk) =>
        pageChunk((range) =>
          db.receivablePayment.findMany({
            where: { receivableId: { in: chunk }, kind: "discount" },
            select: "receivableId,amount",
            range,
          }),
        ),
      ).catch(() => [])
    : [];
  for (const payment of discountRows) {
    discountByReceivable.set(payment.receivableId, (discountByReceivable.get(payment.receivableId) ?? 0) + (Number(payment.amount) || 0));
  }

  const listRows: ReceivableListRow[] = rows.map((r) => {
    const last = lastDispatchByReceivable.get(r.id) ?? null;
    const activeInvoices = invoicesByReceivable.get(r.id) ?? [];
    const hasCancelledOrDraftOnlyInvoice = includeSentStatus && anyInvoiceReceivableIds.has(r.id) && activeInvoices.length === 0;
    return {
      ...r,
      ...(scoreById.has(r.id) ? { searchScore: scoreById.get(r.id) } : {}),
      amountTotal: Number(r.amountTotal) || 0,
      amountPaid: Number(r.amountPaid) || 0,
      discountGiven: discountByReceivable.get(r.id) ?? 0,
      outstanding: outstandingOf(r),
      overdue: isOverdue(r),
      invoices: activeInvoices,
      invoiceCount: activeInvoices.length,
      lastDispatch: last ? { channel: last.channel, status: last.status, sentAt: last.sentAt } : null,
      assignedToName: r.assignedTo ? (userNames.get(r.assignedTo) ?? "") : "",
      sourceInvoiceTemplateId: r.sourceDocumentId
        ? (templateByDocId.get(r.sourceDocumentId) ?? null)
        : (IMPORTED_RECEIVABLE_BILL_TYPES[r.description] ?? null),
      sourceBillingPeriod: r.sourceDocumentId ? (billingPeriodByDocId.get(r.sourceDocumentId) ?? null) : null,
      ...(includeSentStatus
        ? {
            invoiceSent:
              r.status !== "written_off" &&
              r.source !== "bank_statement" &&
              r.source !== "bank_statement_debit" &&
              !hasCancelledOrDraftOnlyInvoice &&
              sentReceivableIds.has(r.id),
          }
        : {}),
    };
  });

  const sparklines = includeSparklines ? buildReceivableSparkSeries(
    listRows.map((row) => ({
      id: row.id,
      invoiceDate: row.invoiceDate,
      createdAt: row.createdAt,
      dueDate: row.dueDate,
      amountTotal: row.amountTotal,
      amountPaid: row.amountPaid,
      status: row.status,
      outstanding: row.outstanding,
      overdue: row.overdue,
      invoiceIssueDates: row.invoices.map((invoice) => invoice.issueDate),
    })),
    paymentRows
      .filter((payment) => ids.has(payment.receivableId))
      .map((payment) => ({
        receivableId: payment.receivableId,
        amount: Number(payment.amount) || 0,
        paidOn: payment.paidOn,
        approvalStatus: payment.approvalStatus,
      })),
    historyRows
      .filter((event) => ids.has(event.receivableId))
      .map((event) => ({
        receivableId: event.receivableId,
        toStatus: event.toStatus,
        changedAt: event.changedAt,
      })),
    businessDateIso(),
  ) : emptySparklines();

  return {
    rows: listRows,
    totals: includeTotals ? {
      count: listRows.length,
      total: listRows.reduce((s, r) => s + r.amountTotal, 0),
      outstanding: listRows.reduce((s, r) => s + r.outstanding, 0),
      collected: await collectedPromise,
    } : { count: listRows.length, total: 0, outstanding: 0, collected: 0 },
    sparklines,
    searchAssist,
    ...(options.board ? { hiddenPaidCount } : {}),
  };
}

export type ReceivableDetail = {
  receivable: ReceivableListRow;
  history: ReceivableStatusHistory[];
  dispatches: CollectionDispatchLog[];
  invoices: CollectionInvoice[];
  payments: ReceivablePayment[];
};

async function getReceivableDetailImpl(id: string): Promise<ReceivableDetail | null> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);

  const r = await db.receivable.findFirst({ where: { id } });
  if (!r || r.deletedAt) return null;

  const [history, dispatches, directInvoices, lineLinks, payments] = await Promise.all([
    db.receivableStatusHistory.findMany({ where: { receivableId: id }, orderBy: { changedAt: "desc" } }),
    db.collectionDispatchLog.findMany({ where: { receivableId: id }, orderBy: { sentAt: "desc" } }),
    db.collectionInvoice.findMany({ where: { receivableId: id }, orderBy: { createdAt: "desc" } }),
    db.collectionInvoiceLine.findMany({ where: { receivableId: id }, select: "invoiceId" }),
    db.receivablePayment.findMany({ where: { receivableId: id }, orderBy: { paidOn: "desc" } }),
  ]);

  const known = new Set(directInvoices.map((invoice) => invoice.id));
  const missingIds = [...new Set(lineLinks.map((line) => line.invoiceId))].filter((invoiceId) => !known.has(invoiceId));
  const linked = missingIds.length
    ? await findManyInChunks(missingIds, (chunk) => db.collectionInvoice.findMany({ where: { id: { in: chunk } } }))
    : [];
  const invoices = [...directInvoices, ...linked].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const visibleIds = new Set(
    visibleInvoiceIdsByReceivable(invoices, lineLinks.map((line) => ({ invoiceId: line.invoiceId, receivableId: id }))).get(id) ?? [],
  );
  const visibleInvoices = invoices.filter((invoice) => visibleIds.has(invoice.id));

  return {
    receivable: {
      ...r,
      amountTotal: Number(r.amountTotal) || 0,
      amountPaid: Number(r.amountPaid) || 0,
      outstanding: outstandingOf(r),
      overdue: isOverdue(r),
      invoices: visibleInvoices.map((i) => ({
        id: i.id,
        invoiceNo: i.invoiceNo,
        total: Number(i.total) || 0,
        status: i.status,
        createdAt: i.createdAt,
        issueDate: i.issueDate,
      })),
      invoiceCount: visibleInvoices.length,
      lastDispatch: dispatches[0]
        ? { channel: dispatches[0].channel, status: dispatches[0].status, sentAt: dispatches[0].sentAt }
        : null,
      assignedToName: "",
    },
    history,
    dispatches,
    invoices,
    payments,
  };
}

// ---------------------------------------------------------------------------
// Create / edit / delete
// ---------------------------------------------------------------------------

export type SaveReceivableInput = {
  id?: string;
  partyId?: string | null;
  partyType: string;
  partyName: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  description?: string;
  projectRef?: string;
  workDate?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  taxId?: string | null;
  /** Current charges. The stored total is this plus `previousBalance`. */
  amountTotal: number;
  /** Optional balance carried forward from earlier periods. 0 or blank means none. */
  previousBalance?: number;
  /** Optional per-month breakdown of `previousBalance`. */
  previousBalanceItems?: Array<{ month: string; amount: number; service?: string }>;
  notes?: string;
  tags?: string;
  cadence?: "once" | "monthly";
  parentId?: string | null;
};

const RECEIVABLE_SETTINGS_KEY = "collections_receivable_settings";

/** Keeps a used service in the company's saved list (any role can add; best effort, never blocks the save). */
async function rememberReceivableService(description: string): Promise<string[] | undefined> {
  try {
    const settings = parseReceivableSettings(await getAppSetting(RECEIVABLE_SETTINGS_KEY));
    const services = rememberService(settings.services, description);
    if (!services) return settings.services;
    await setAppSetting(RECEIVABLE_SETTINGS_KEY, JSON.stringify({ ...settings, services }));
    usedServiceNamesCache.invalidate();
    revalidatePath("/collections/templates");
    return services;
  } catch {
    return undefined;
  }
}

/**
 * Copies the client details of a saved bill (name, party link, tax id, contact) onto the client's other bills,
 * so every bill of one client shows the same client details. Per-bill fields (service, amount, dates) stay as they are.
 */
async function syncClientBillsFromImpl(sourceId: string, billIds: string[]): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.manage" as PermissionKey, ctx.permissions);
  const source = await db.receivable.findFirst({ where: { id: sourceId } });
  if (!source || source.deletedAt) return { ok: false, message: "Receivable not found." };
  const siblingIds = [...new Set(billIds)].filter((id) => id !== sourceId);
  if (!siblingIds.length) return { ok: true, message: "" };
  const siblings = await db.receivable.findMany({ where: { id: { in: siblingIds } } });
  const clientFields = {
    partyId: source.partyId,
    partyType: source.partyType,
    partyName: source.partyName,
    contactName: source.contactName,
    contactEmail: source.contactEmail,
    contactPhone: source.contactPhone,
    taxId: source.taxId,
    updatedAt: nowIso(),
  };
  const targets = siblings.filter((r) => r.tenantId === source.tenantId && !r.deletedAt);
  await Promise.all(targets.map((r) => db.receivable.update({ where: { id: r.id }, data: clientFields })));
  revalidateCollections();
  return { ok: true, message: targets.length ? `Client details updated on ${targets.length} other bill${targets.length === 1 ? "" : "s"}.` : "" };
}

export async function syncClientBillsFrom(sourceId: string, billIds: string[]): Promise<{ ok: boolean; message: string }> {
  try {
    return await syncClientBillsFromImpl(sourceId, billIds);
  } catch {
    return { ok: false, message: "Could not update the client's other bills. Please try again." };
  }
}

async function saveReceivableImpl(input: SaveReceivableInput): Promise<{ ok: boolean; message: string; id?: string; services?: string[] }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.manage" as PermissionKey, ctx.permissions);

  const checked = validateReceivableForm({
    partyName: input.partyName,
    contactPhone: input.contactPhone ?? "",
    description: input.description ?? "",
    amountTotal: Number(input.amountTotal),
    previousBalance: Number(input.previousBalance ?? 0),
    previousBalanceItems: input.previousBalanceItems,
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    taxId: input.taxId,
  });
  if (!checked.ok) return { ok: false, message: checked.issues[0]?.message ?? "Check the required fields." };

  if (input.parentId) {
    const parent = await db.collectionParent.findFirst({ where: { id: input.parentId } });
    if (!parent) return { ok: false, message: "Parent group was not found." };
  }

  const offered = parseReceivableSettings(await getAppSetting(RECEIVABLE_SETTINGS_KEY)).partyTypes;
  const requestedType = normalizePartyType(input.partyType);
  const partyType = isBuiltInPartyType(requestedType) || offered.includes(requestedType) ? requestedType : "company";
  const data = {
    partyType,
    partyName: checked.value.partyName,
    contactName: input.contactName?.trim() ?? "",
    contactEmail: input.contactEmail?.trim() ?? "",
    contactPhone: checked.value.contactPhone,
    description: checked.value.description,
    projectRef: input.projectRef?.trim() ?? "",
    workDate: input.workDate || null,
    invoiceDate: checked.value.invoiceDate,
    dueDate: checked.value.dueDate,
    taxId: checked.value.taxId,
    // The stored total is what is payable: current charges plus the carried-forward previous balance.
    amountTotal: checked.value.amountTotal + checked.value.previousBalance,
    previousBalance: checked.value.previousBalance,
    previousBalanceItems: checked.value.previousBalanceItems,
    tags: input.tags?.trim() ?? "",
    // Monthly billing now lives in Recurring Invoicing; receivables are always saved as one-off.
    cadence: "once",
    parentId: input.parentId ? input.parentId : null,
    updatedAt: nowIso(),
  };
  const notesProvided = input.notes !== undefined;
  const notes = input.notes?.trim() ?? "";

  try {
    if (input.id) {
      const existing = await db.receivable.findFirst({ where: { id: input.id } });
      if (!existing || existing.deletedAt) return { ok: false, message: "Receivable not found." };
      const tenantId = existing.tenantId || await requireTenantId("Collections");
      const nameChanged = normalizePartyNameKey(existing.partyName) !== normalizePartyNameKey(data.partyName);
      const candidatePartyId =
        input.partyId !== undefined
          ? (nameChanged && input.partyId === existing.partyId ? null : input.partyId)
          : (nameChanged ? null : existing.partyId);
      const linked = await ensureCollectionClientParty({
        tenantId,
        partyId: candidatePartyId,
        partyName: data.partyName,
        taxId: data.taxId,
        contactPhone: data.contactPhone,
        contactEmail: data.contactEmail,
        allowEnrich: existing.source !== "sales",
      });
      await db.receivable.update({
        where: { id: input.id },
        data: notesProvided
          ? { ...data, partyId: linked.partyId, notes }
          : { ...data, partyId: linked.partyId },
      });
      await recordReceivableEdit({ existing, after: data, ctx, tenantId });
      revalidateCollections();
      if (linked.created || linked.enriched) {
        revalidatePath("/maintain/clients");
        revalidatePath("/");
      }
      return { ok: true, message: "Receivable updated.", id: input.id, services: await rememberReceivableService(data.description) };
    }

    const tenantId = await requireTenantId("Collections");
    const linked = await ensureCollectionClientParty({
      tenantId,
      partyId: input.partyId ?? null,
      partyName: data.partyName,
      taxId: data.taxId,
      contactPhone: data.contactPhone,
      contactEmail: data.contactEmail,
      allowEnrich: true,
    });
    const referenceNo = await nextReceivableReference();
    const created = await db.receivable.create({
      data: {
        ...data,
        partyId: linked.partyId,
        notes,
        referenceNo,
        currency: "PKR",
        amountPaid: 0,
        status: "pending",
        boardPosition: 0,
        createdBy: ctx.user.id,
        source: "manual",
        createdAt: nowIso(),
      },
    });
    await writeHistory({
      tenantId: created.tenantId,
      receivableId: created.id,
      fromStatus: "",
      toStatus: "pending",
      ctx,
      reason: "Created",
    });
    revalidateCollections();
    if (linked.created || linked.enriched) {
      revalidatePath("/maintain/clients");
      revalidatePath("/");
    }
    return { ok: true, message: `Receivable ${referenceNo} created.`, id: created.id, services: await rememberReceivableService(data.description) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not save receivable." };
  }
}

/**
 * Fills in the details a linked receivable is missing (email, WhatsApp phone, due date). Only the fields
 * sent are changed. The sales document and its party are never written.
 */
async function saveReceivableMissingDetailsImpl(input: {
  id: string;
  contactEmail?: string;
  contactPhone?: string;
  dueDate?: string;
}): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.manage" as PermissionKey, ctx.permissions);

  const existing = await db.receivable.findFirst({ where: { id: input.id } });
  if (!existing || existing.deletedAt) return { ok: false, message: "Receivable not found." };

  const data: { contactEmail?: string; contactPhone?: string; dueDate?: string } = {};
  const filled: string[] = [];

  if (input.contactEmail !== undefined) {
    const email = input.contactEmail.trim();
    if (!isUsableEmail(email)) return { ok: false, message: "Enter a valid email address." };
    data.contactEmail = email;
    filled.push("email");
  }
  if (input.contactPhone !== undefined) {
    const parsed = parsePkMobile(input.contactPhone.trim());
    if (!parsed.ok || parsed.blank) {
      return { ok: false, message: parsed.ok ? INVALID_MOBILE_MESSAGE : parsed.message };
    }
    data.contactPhone = parsed.e164;
    filled.push("WhatsApp phone");
  }
  if (input.dueDate !== undefined) {
    const due = input.dueDate.trim();
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(due) && !Number.isNaN(Date.parse(`${due}T00:00:00Z`));
    if (!valid) return { ok: false, message: "Enter a valid due date." };
    data.dueDate = due;
    filled.push("due date");
  }
  if (!filled.length) return { ok: false, message: "Nothing to save." };

  await db.receivable.update({ where: { id: input.id }, data: { ...data, updatedAt: nowIso() } });
  await writeHistory({
    tenantId: existing.tenantId,
    receivableId: existing.id,
    fromStatus: existing.status,
    toStatus: existing.status,
    ctx,
    reason: `Details added: ${filled.join(", ")}`,
    via: "api",
  });
  revalidateCollections();
  return { ok: true, message: "Details saved." };
}

async function deleteReceivableImpl(id: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.delete" as PermissionKey, ctx.permissions);
  const settings = await loadCollectionsSettings();
  if (isStaff(ctx) && !settings.staffCanDelete) {
    return { ok: false, message: "Only an admin can delete receivables." };
  }
  const existing = await db.receivable.findFirst({ where: { id } });
  if (!existing) return { ok: false, message: "Receivable not found." };

  await db.receivable.update({ where: { id }, data: { deletedAt: nowIso(), updatedAt: nowIso() } });
  await writeHistory({
    tenantId: existing.tenantId,
    receivableId: id,
    fromStatus: existing.status,
    toStatus: existing.status,
    ctx,
    reason: "Deleted (soft)",
  });
  revalidateCollections();
  return { ok: true, message: `${existing.referenceNo} deleted.` };
}

// ---------------------------------------------------------------------------
// Transitions (board + checkbox share this path)
// ---------------------------------------------------------------------------

export type TransitionInput = {
  id: string;
  to: ReceivableStatus;
  reason?: string;
  via?: "board" | "checkbox" | "api";
  position?: number;
  clearBoardStage?: boolean;
  clearMonthly?: boolean;
  payment?: {
    amount: number;
    paidOn: string;
    method: string;
    reference?: string;
    notes?: string;
    /** Bank-statement applies record the payment without sending a thank-you message. */
    skipThanks?: boolean;
    /** Discount or waiver settlement. Omit for a plain cash payment. */
    kind?: SettlementKind;
    /** Discount given, or amount waived. Only used with kind discount or waiver. */
    adjustment?: number;
  };
};

export type ReceivableTransitionCode = "INVALID_STATUS" | "NOT_FOUND" | "FORBIDDEN" | "REASON_REQUIRED"
  | "GENERATE_INVOICE_REQUIRED" | "SEND_REQUIRED" | "CONFIRM_PAYMENT_REQUIRED" | "STALE";

export type ReceivableTransitionResult = {
  ok: boolean;
  message: string;
  finalStatus?: ReceivableStatus;
  code?: ReceivableTransitionCode;
  /** The payment row created by a `paid` move with a payment. */
  paymentId?: string;
  /** What the move changed, so the board updates the card without refetching every receivable. */
  patch?: ReceivableMovePatch;
};

async function transitionReceivableImpl(input: TransitionInput): Promise<ReceivableTransitionResult> {
  try {
    return await performReceivableTransition(input);
  } catch (error) {
    if (isPermissionDenied(error)) return { ok: false, code: "FORBIDDEN", message: "You do not have access to this action." };
    throw error;
  }
}

async function performReceivableTransition(input: TransitionInput): Promise<ReceivableTransitionResult> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);

  if (!isReceivableStatus(input.to)) return { ok: false, code: "INVALID_STATUS", message: "Unknown status." };

  // The receivable and the one setting this path reads load together; the message templates are not needed to move a card.
  const [r, requireReasonOnBackward] = await Promise.all([
    db.receivable.findFirst({ where: { id: input.id } }),
    loadRequireReasonOnBackwardMove(),
  ]);
  if (!r || r.deletedAt) return { ok: false, code: "NOT_FOUND", message: "Receivable not found." };
  const from = r.status;

  if (from === input.to && !(input.to === "paid" && input.payment)) {
    const patch: Record<string, unknown> = {};
    if (typeof input.position === "number") patch.boardPosition = input.position;
    if (input.clearBoardStage && r.boardStage !== null) patch.boardStage = null;
    const clearMonthly = Boolean(input.clearMonthly && r.cadence === "monthly");
    if (Object.keys(patch).length) {
      await db.receivable.update({ where: { id: r.id }, data: { ...patch, updatedAt: nowIso() } });
    }
    if (clearMonthly) {
      await clearBillingReceivableMonthly(r.tenantId, r.id);
      revalidatePath("/collections/whatsapp");
    }
    if (Object.keys(patch).length || clearMonthly) revalidateCollections();
    return { ok: true, message: "No status change.", finalStatus: from };
  }

  if (isExceptionStatus(from) || isExceptionStatus(input.to)) {
    guardPermission("collections.writeoff" as PermissionKey, ctx.permissions);
  }
  const denial = transitionDenial({
    from,
    to: input.to,
    isStaff: isStaff(ctx),
    reason: input.reason,
    requireReasonOnBackward,
    outstanding: outstandingOf(r),
  });
  if (denial?.message === "Reason is too long.") return { ok: false, message: denial.message };
  if (denial) return { ok: false, code: denial.code, message: denial.message };

  if (input.to === "invoiced") {
    const active = await activeInvoiceIdsForReceivable(r.id);
    if (!active.length) return { ok: false, code: "GENERATE_INVOICE_REQUIRED", message: "GENERATE_INVOICE_REQUIRED" };
  }

  if (input.to === "sent") {
    const dispatches = await db.collectionDispatchLog.findMany({ where: { receivableId: r.id } });
    const hasSent = dispatches.some((d) => d.status === "sent" || d.status === "delivered");
    if (!hasSent && !input.reason?.trim()) {
      // Allow "mark as sent manually" when the caller supplies a reason.
      return { ok: false, code: "SEND_REQUIRED", message: "SEND_REQUIRED" };
    }
  }

  let finalStatus: ReceivableStatus = input.to;
  let message = `Moved to ${RECEIVABLE_STATUSES.find((s) => s.key === input.to)?.label ?? input.to}.`;

  let paymentAmount = 0;
  let adjustmentAmount = 0;
  let settlementKind: SettlementKind = "payment";
  if (input.to === "paid") {
    guardPermission("collections.payment.confirm" as PermissionKey, ctx.permissions);
    const payment = input.payment;
    const kind = payment?.kind ?? "payment";
    if (!payment || !isSettlementKind(kind)) {
      return { ok: false, code: "CONFIRM_PAYMENT_REQUIRED", message: "CONFIRM_PAYMENT_REQUIRED" };
    }
    if (kind === "payment") {
      const resolved = resolveCollectionPayment(outstandingOf(r), payment.amount);
      if (!resolved.ok) return { ok: false, code: "CONFIRM_PAYMENT_REQUIRED", message: resolved.message };
      paymentAmount = resolved.amount;
    } else {
      if (!settlementAdjustmentsEnabled()) {
        return { ok: false, code: "FORBIDDEN", message: "Discounts and waivers are not turned on for this company." };
      }
      // Waiving a balance forgives money owed, so it follows the same rule as writing off.
      if (kind === "waiver") guardPermission("collections.writeoff" as PermissionKey, ctx.permissions);
      const resolved = resolveSettlement(outstandingOf(r), { kind, cash: payment.amount, adjustment: payment.adjustment ?? 0 });
      if (!resolved.ok) return { ok: false, code: "CONFIRM_PAYMENT_REQUIRED", message: resolved.message };
      paymentAmount = resolved.cash;
      adjustmentAmount = resolved.adjustment;
    }
    settlementKind = kind;
    const settledNow = paymentAmount + adjustmentAmount;
    const newPaid = Number(r.amountPaid || 0) + settledNow;
    const fullyPaid = newPaid >= Number(r.amountTotal || 0) - 0.005;
    finalStatus = fullyPaid ? "paid" : "in_process";
    if (settlementKind === "payment") {
      message = fullyPaid
        ? "Payment confirmed — receivable fully paid."
        : `Partial payment recorded — PKR ${paymentAmount.toLocaleString()} received, receivable stays Under Process.`;
    } else {
      const label = settlementKind === "discount" ? "discount" : "waiver";
      message = fullyPaid
        ? `Settled with ${label} — receivable fully paid.`
        : `Partial settlement recorded with ${label} — PKR ${settledNow.toLocaleString()} settled, receivable stays Under Process.`;
    }
  }

  const paidBefore = r.amountPaid;
  const nextPaid = input.to === "paid" ? Number(r.amountPaid || 0) + paymentAmount + adjustmentAmount : paidBefore;
  const stamp = nowIso();
  const claimed = await db.receivable.updateManyReturning({
    where: { id: r.id, status: from, amountPaid: paidBefore },
    data: {
      amountPaid: nextPaid,
      status: finalStatus,
      boardPosition: input.position ?? r.boardPosition,
      ...(input.clearBoardStage ? { boardStage: null } : {}),
      updatedAt: stamp,
    },
  });
  if (!claimed.length) {
    return { ok: false, code: "STALE", message: "This receivable changed. Refresh the board and try again." };
  }

  let paymentId: string | null = null;
  let adjustmentId: string | null = null;
  try {
    if (input.to === "paid" && input.payment) {
      const paidOn = input.payment.paidOn || new Date().toISOString().slice(0, 10);
      const confirmedBy = ctx.user.id;
      const confirmedAt = nowIso();
      if (paymentAmount > 0) {
        const created = await db.receivablePayment.create({
          data: {
            tenantId: r.tenantId,
            receivableId: r.id,
            amount: paymentAmount,
            paidOn,
            method: input.payment.method || "bank_transfer",
            reference: input.payment.reference?.trim() ?? "",
            notes: input.payment.notes?.trim() ?? "",
            kind: "payment",
            confirmedBy,
            confirmedAt,
            approvalStatus: "approved",
          },
        });
        paymentId = created.id;
      }
      if (adjustmentAmount > 0) {
        // Discounts and waivers are logged as their own rows so balance history shows what was given.
        const created = await db.receivablePayment.create({
          data: {
            tenantId: r.tenantId,
            receivableId: r.id,
            amount: adjustmentAmount,
            paidOn,
            method: "other",
            reference: "",
            notes: input.payment.notes?.trim() ?? "",
            kind: settlementKind,
            confirmedBy,
            confirmedAt,
            approvalStatus: "approved",
          },
        });
        adjustmentId = created.id;
      }
    }
    await writeHistory({
      tenantId: r.tenantId,
      receivableId: r.id,
      fromStatus: from,
      toStatus: finalStatus,
      ctx,
      reason: input.reason?.trim(),
      via: input.via ?? "api",
    });
  } catch {
    await db.receivable.updateManyReturning({
      where: { id: r.id, status: finalStatus, amountPaid: nextPaid },
      data: {
        status: from,
        amountPaid: paidBefore,
        boardPosition: r.boardPosition,
        ...(input.clearBoardStage ? { boardStage: r.boardStage } : {}),
        updatedAt: nowIso(),
      },
    });
    for (const id of [paymentId, adjustmentId]) {
      if (id) await db.receivablePayment.deleteMany({ where: { id } });
    }
    return { ok: false, message: "Could not save this change. Nothing was updated." };
  }

  if (input.clearMonthly && r.cadence === "monthly") {
    try {
      await clearBillingReceivableMonthly(r.tenantId, r.id);
      revalidatePath("/collections/whatsapp");
    } catch {
      return { ok: false, message: "Status changed, but monthly billing could not be cleared." };
    }
  }

  if (input.to === "paid" && paymentId && paymentAmount > 0 && !input.payment?.skipThanks) {
    // Must run inside after(): a bare `void` promise is frozen when the serverless response returns,
    // so the 15s Meta fetch timer expires and the send is recorded as "did not confirm".
    const thanksArgs = {
      tenantId: r.tenantId,
      receivableId: r.id,
      paymentId,
      amount: paymentAmount,
      createdBy: ctx.user.id,
    };
    after(() => sendPaymentThanks(thanksArgs).catch(() => undefined));
  }

  revalidateCollections({ skipBoard: input.via === "board" });
  const clearedMonthly = Boolean(input.clearMonthly && r.cadence === "monthly");
  return {
    ok: true,
    message,
    finalStatus,
    paymentId: paymentId ?? undefined,
    patch: {
      status: finalStatus,
      amountPaid: nextPaid,
      boardStage: input.clearBoardStage ? null : r.boardStage,
      cadence: clearedMonthly ? "once" : r.cadence,
      updatedAt: claimed[0]?.updatedAt ?? stamp,
    },
  };
}

/** Collection Board Monthly lane. Updates cadence only — no WhatsApp send. */
async function setReceivableBoardCadenceImpl(
  id: string,
  cadence: "once" | "monthly",
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requireSessionPermissions();
    guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);
    const tenantId = await requireTenantId("Collections");
    if (cadence === "monthly") await moveBillingReceivablesToMonthly(tenantId, [id]);
    else await clearBillingReceivableMonthly(tenantId, id);
    revalidateCollections({ skipBoard: true });
    revalidatePath("/collections/whatsapp");
    return { ok: true, message: cadence === "monthly" ? "Moved to Monthly." : "Moved out of Monthly." };
  } catch (error) {
    if (isPermissionDenied(error)) return { ok: false, message: "You do not have access to this action." };
    const message = error instanceof Error ? error.message : "";
    if (message === "Invoice was not found." || message.startsWith("Monthly billing")) return { ok: false, message };
    return { ok: false, message: "Could not update this receivable. Please try again." };
  }
}

export type ReceivablesExcelExportResult =
  | { ok: true; base64: string; filename: string; count: number }
  | { ok: false; message: string };

/**
 * Rows for a bulk action: every row matching the list filter (sorted as on screen),
 * or only the checkbox selection when `ids` is given. Shared by export and bulk delete
 * so both act on exactly the same rows.
 */
async function resolveReceivableScope(
  filter: ReceivablesFilter,
  sort: ReceivableListSort,
  ids?: string[],
): Promise<ReceivableListRow[]> {
  const selection = ids ? new Set(ids) : null;
  const { rows: matched, searchAssist } = await listReceivables(filter, { includeSparklines: false, sort, fresh: true });
  const ordered = searchAssist
    ? [...matched].sort((a, b) => (b.searchScore ?? 0) - (a.searchScore ?? 0) || compareReceivableRows(a, b, sort))
    : sortReceivableRows(matched, sort);
  return selection ? ordered.filter((row) => selection.has(row.id)) : ordered;
}

/**
 * Pending Cash List → Excel. Re-runs the list query server-side so "all filtered"
 * covers every matching row, not just the page on screen. `ids` limits the export
 * to the checkbox selection, keeping the on-screen sort order.
 */
async function exportReceivablesExcelImpl(input: {
  filter: ReceivablesFilter;
  sort: ReceivableListSort;
  ids?: string[];
}): Promise<ReceivablesExcelExportResult> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);

  const rows = await resolveReceivableScope(input.filter, input.sort, input.ids);

  if (!rows.length) {
    return { ok: false, message: input.ids ? "Select at least one receivable to export." : "No receivables match the current filters." };
  }

  const company = await resolveCompanyForSession();
  const scope = input.ids ? "selected" : "all";
  const generatedAt = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi",
  }).format(new Date()) + " PKT";
  const buffer = await buildReceivablesExcel(rows, {
    companyName: company?.name || "Company",
    scope,
    filter: input.filter,
    generatedAt,
  });

  const short = (company?.name || "Company").replace(/\s+/g, "").slice(0, 24);
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    base64: buffer.toString("base64"),
    filename: `${short}_PendingCash_${scope === "selected" ? "Selected_" : ""}${stamp}.xlsx`,
    count: rows.length,
  };
}

export type ReceivablesBulkDeleteResult =
  | { ok: true; deleted: number; hasMore: boolean; message: string }
  | { ok: false; message: string };

/** Rows soft-deleted per call. The client repeats the call while `hasMore`, so big lists stay under the request time limit. */
const BULK_DELETE_BATCH = 200;
const BULK_DELETE_CONCURRENCY = 10;

/**
 * Pending Cash List bulk delete. Same rules as the row Delete: soft delete with a history
 * entry, admin-only unless the company allows staff to delete. Linked invoices are kept.
 */
async function deleteReceivablesBulkImpl(input: {
  filter: ReceivablesFilter;
  sort: ReceivableListSort;
  ids?: string[];
}): Promise<ReceivablesBulkDeleteResult> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.delete" as PermissionKey, ctx.permissions);
  const settings = await loadCollectionsSettings();
  if (isStaff(ctx) && !settings.staffCanDelete) {
    return { ok: false, message: "Only an admin can delete receivables." };
  }

  const rows = await resolveReceivableScope(input.filter, input.sort, input.ids);
  if (!rows.length) {
    return { ok: false, message: input.ids ? "Select at least one receivable to delete." : "No receivables match the current filters." };
  }

  const batch = rows.slice(0, BULK_DELETE_BATCH);
  const stamp = nowIso();
  for (let start = 0; start < batch.length; start += BULK_DELETE_CONCURRENCY) {
    await Promise.all(batch.slice(start, start + BULK_DELETE_CONCURRENCY).map(async (row) => {
      await db.receivable.update({ where: { id: row.id }, data: { deletedAt: stamp, updatedAt: stamp } });
      await writeHistory({
        tenantId: row.tenantId,
        receivableId: row.id,
        fromStatus: row.status,
        toStatus: row.status,
        ctx,
        reason: "Deleted (soft, bulk)",
      });
    }));
  }
  revalidateCollections();

  const hasMore = rows.length > batch.length;
  const n = batch.length;
  return {
    ok: true,
    deleted: n,
    hasMore,
    message: `${n} receivable${n === 1 ? "" : "s"} deleted.`,
  };
}

/** Checkbox bulk "Mark as Paid" — same validation and audit as the board path. */
async function bulkMarkPaidImpl(input: {
  items: { id: string; amount: number; adjustment?: number }[];
  paidOn: string;
  method: string;
  reference?: string;
  notes?: string;
  /** One settlement kind for every item in this batch. Omit for plain cash payments. */
  kind?: SettlementKind;
}): Promise<{ ok: boolean; message: string; results: { id: string; ok: boolean; message: string }[] }> {
  const results: { id: string; ok: boolean; message: string }[] = [];
  for (const item of input.items) {
    const res = await transitionReceivable({
      id: item.id,
      to: "paid",
      via: "checkbox",
      payment: {
        amount: item.amount,
        paidOn: input.paidOn,
        method: input.method,
        reference: input.reference,
        notes: input.notes,
        kind: input.kind,
        adjustment: item.adjustment,
      },
    });
    results.push({ id: item.id, ok: res.ok, message: res.message });
  }
  const okCount = results.filter((r) => r.ok).length;
  return {
    ok: okCount > 0,
    message: `${okCount} of ${input.items.length} receivable(s) updated.`,
    results,
  };
}

// ---------------------------------------------------------------------------
// Payments page
// ---------------------------------------------------------------------------

export type PaymentLogRow = ReceivablePayment & {
  referenceNo: string;
  partyName: string;
  confirmedByName: string;
};

export async function listReceivablePayments(): Promise<PaymentLogRow[]> {
  return meterCpu("action:collections.listReceivablePayments", listReceivablePaymentsImpl);
}

async function listReceivablePaymentsImpl(): Promise<PaymentLogRow[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.payments.view" as PermissionKey, ctx.permissions);

  const payments = await db.receivablePayment.findMany({ orderBy: { confirmedAt: "desc" } });
  if (!payments.length) return [];
  const receivables = await db.receivable.findMany({ select: "id,referenceNo,partyName" });
  const users = await db.appUser
    .findMany({ where: { tenantId: payments[0]!.tenantId }, select: "id,name" })
    .catch(() => []);
  const rMap = new Map(receivables.map((r) => [r.id, r]));
  const uMap = new Map(users.map((u) => [u.id, u.name]));

  return payments.map((p) => ({
    ...p,
    amount: Number(p.amount) || 0,
    referenceNo: rMap.get(p.receivableId)?.referenceNo ?? "",
    partyName: rMap.get(p.receivableId)?.partyName ?? "",
    confirmedByName: p.confirmedBy ? (uMap.get(p.confirmedBy) ?? "") : "",
  }));
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

type OverviewBase = {
  rows: { id: string; referenceNo: string; partyName: string; status: ReceivableStatus; amountTotal: number; amountPaid: number; dueDate: string | null; createdAt: string; invoiceDate: string | null }[];
  payments: Awaited<ReturnType<typeof db.receivablePayment.findMany>>;
  history: OverviewHistory[];
};

/**
 * Receivables, payments and history do not depend on the selected period, so switching
 * periods reuses them for a few seconds instead of re-reading every row.
 */
const OVERVIEW_BASE_TTL_MS = 8_000;
const overviewBaseCache = new Map<string, { at: number; value: Promise<OverviewBase> }>();

// Set once get_collections_overview_base is known to be missing (migration not applied), so the overview reads the tables itself for a while.
let overviewBaseRpcMissingUntil = 0;

/**
 * Receivables, approved payments and the newest status changes in one database call (CPU audit #6: the table by
 * table read cost 7.9 database calls per overview). Returns null on any failure so the caller falls back to it.
 */
async function loadOverviewBaseViaRpc(tenantId: string): Promise<OverviewBase | null> {
  if (process.env.VITEST === "true" || Date.now() < overviewBaseRpcMissingUntil) return null;
  try {
    const { data, error } = await getSupabaseServiceRole().rpc("get_collections_overview_base", {
      p_tenant: tenantId,
      p_history_limit: RECENT_ACTIVITY_LIMIT,
    });
    if (error) {
      if (RPC_MISSING.test(error.message ?? "")) overviewBaseRpcMissingUntil = Date.now() + 10 * 60_000;
      return null;
    }
    if (!data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    if (!Array.isArray(d.rows) || !Array.isArray(d.payments) || !Array.isArray(d.history)) return null;
    return { rows: d.rows, payments: d.payments, history: d.history } as unknown as OverviewBase;
  } catch {
    return null;
  }
}

async function loadOverviewBase(tenantId: string): Promise<OverviewBase> {
  const hit = overviewBaseCache.get(tenantId);
  if (hit && Date.now() - hit.at < OVERVIEW_BASE_TTL_MS) return hit.value;
  const value = (async (): Promise<OverviewBase> => {
    const viaRpc = await loadOverviewBaseViaRpc(tenantId);
    if (viaRpc) return viaRpc;
    const receivableWhere = { deletedAt: null };
    const paymentWhere = { approvalStatus: "approved", kind: "payment" };
    const historySelect = "id,receivableId,changedAt,fromStatus,toStatus,reason,changedByName";
    const [rows, payments, firstHistory] = await Promise.all([
      loadParallelPages(
        () => db.receivable.count({ where: receivableWhere }),
        (range) => db.receivable.findMany({
          where: receivableWhere,
          select: "id,referenceNo,partyName,contactPhone,status,amountTotal,amountPaid,dueDate,createdAt,invoiceDate",
          orderBy: { id: "asc" },
          range,
        }),
      ),
      loadParallelPages(
        () => db.receivablePayment.count({ where: paymentWhere }),
        (range) => db.receivablePayment.findMany({
          select: "receivableId,amount,paidOn,approvalStatus",
          where: paymentWhere,
          orderBy: { id: "asc" },
          range,
        }),
      ),
      db.receivableStatusHistory.findMany({
        select: historySelect,
        orderBy: { changedAt: "desc" },
        range: { from: 0, to: PAGE_SIZE - 1 },
      }),
    ]);
    const visibleIds = new Set(rows.map((row) => row.id));
    const history: OverviewHistory[] = firstHistory.filter((event) => visibleIds.has(event.receivableId));
    if (visibleIds.size && history.length < RECENT_ACTIVITY_LIMIT && firstHistory.length === PAGE_SIZE) {
      for (let from = PAGE_SIZE; history.length < RECENT_ACTIVITY_LIMIT; from += PAGE_SIZE) {
        const page = await db.receivableStatusHistory.findMany({
          select: historySelect,
          orderBy: { changedAt: "desc" },
          range: { from, to: from + PAGE_SIZE - 1 },
        });
        history.push(...page.filter((event) => visibleIds.has(event.receivableId)));
        if (page.length < PAGE_SIZE) break;
      }
    }
    return { rows: rows as OverviewBase["rows"], payments, history };
  })();
  overviewBaseCache.set(tenantId, { at: Date.now(), value });
  // A failed load must not be served again.
  value.catch(() => { if (overviewBaseCache.get(tenantId)?.value === value) overviewBaseCache.delete(tenantId); });
  return value;
}

async function getCollectionsOverviewImpl(period: OverviewPeriodState = { period: "all", from: "", to: "" }): Promise<CollectionsOverview> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.view" as PermissionKey, ctx.permissions);
  const tenantId = await requireTenantId("Collections");
  const now = new Date();
  const monthStart = `${businessDateIso(now).slice(0, 7)}-01T00:00:00+05:00`;
  const range = overviewRange(period, businessDateIso(now));
  const dispatchFrom = range ? `${range.from}T00:00:00+05:00` : monthStart;
  const dispatchTo = range && new Date(`${range.to}T23:59:59.999+05:00`) < now ? new Date(`${range.to}T23:59:59.999+05:00`) : now;
  const dispatchWhere = { sentAt: { gte: new Date(dispatchFrom).toISOString(), lte: dispatchTo.toISOString() } };
  const [base, dispatches, bankCredits] = await Promise.all([
    loadOverviewBase(tenantId),
    loadParallelPages(
      () => db.collectionDispatchLog.count({ where: dispatchWhere }),
      (pageRange) => db.collectionDispatchLog.findMany({
        select: "status,sentAt",
        where: dispatchWhere,
        orderBy: { id: "asc" },
        range: pageRange,
      }),
    ),
    summarizeBankCredits(range),
  ]);
  return buildCollectionsOverview(
    base.rows.map((row) => ({ ...row, deletedAt: null })),
    base.payments,
    dispatches,
    base.history,
    now,
    range,
    bankCredits,
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getCollectionsSettings(): Promise<CollectionsSettings> {
  return meterCpu("action:collections.getSettings", getCollectionsSettingsImpl);
}

async function getCollectionsSettingsImpl(): Promise<CollectionsSettings> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.settings.view" as PermissionKey, ctx.permissions);
  return loadCollectionsSettings();
}

/** Whether this company can record discount and waiver settlements. Only reveals the company's own flag. */
export async function settlementAdjustmentsAvailable(): Promise<boolean> {
  return settlementAdjustmentsEnabled();
}

export async function updateCollectionsSettings(
  settings: CollectionsSettings,
): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.settings.update" as PermissionKey, ctx.permissions);
  requireAdminRole(ctx, "update Collections settings");
  if (settings.invoicePrefix.trim().toUpperCase() === "SI") {
    return { ok: false, message: "SI is the sales invoice prefix. Choose another Collections invoice prefix." };
  }
  await saveCollectionsSettings({
    ...settings,
    referencePrefix: settings.referencePrefix.trim().toUpperCase().slice(0, 6) || "RCV",
    invoicePrefix: settings.invoicePrefix.trim().toUpperCase().slice(0, 6) || "COL",
    defaultDueDays: Math.max(0, Math.min(365, Math.round(settings.defaultDueDays))),
  });
  revalidateCollections();
  return { ok: true, message: "Collections settings saved." };
}

// Identical list reads that overlap in time (reload bursts, double renders) share one run. Only
// in-flight work is shared, so a read that starts after a write never sees stale rows. The key
// carries user and tenant so permissions and tenant scoping are never crossed.
const inFlightListReceivables = new Map<string, ReturnType<typeof listReceivablesImpl>>();

// The 10 s result cache was removed in CPU audit #4: it hit 2% of reads (6 of 291) across two audits, so it only added
// work. `fresh` stays accepted so callers that just changed data keep their intent, and it still keeps a fresh read
// from joining an older in-flight one.
registerCollectionsCacheInvalidator(() => {
  collectedTotalCache.invalidate();
  overviewBaseCache.clear();
});

export async function listReceivables(...args: Parameters<typeof listReceivablesImpl>): ReturnType<typeof listReceivablesImpl> {
  // The session and tenant checks run under a meter of their own, so they no longer show up as unmetered
  // `auth:session@/collections/receivables` rows (CPU audit #6).
  const { ctx, tenantId } = await meterCpu("action:collections.listReceivables.key", async () => ({
    ctx: await requireSessionPermissions(),
    tenantId: await requireTenantId(),
  }));
  const [filter, options] = args;
  const { fresh, reason, ...cacheableOptions } = options ?? {};
  const resultKey = `${ctx.user.id}|${tenantId}|${JSON.stringify([filter, cacheableOptions])}`;
  const key = `${fresh ? "fresh|" : ""}${resultKey}`;
  const running = inFlightListReceivables.get(key);
  if (running) return running;
  const run = meterCpu("action:collections.listReceivables", (handle) => {
    handle.meta.reason = reason ?? "unknown";
    return listReceivablesImpl(...args);
  });
  inFlightListReceivables.set(key, run);
  const clear = () => {
    if (inFlightListReceivables.get(key) === run) inFlightListReceivables.delete(key);
  };
  run.then(clear, clear);
  return run;
}

export async function getCollectionsOverview(...args: Parameters<typeof getCollectionsOverviewImpl>): ReturnType<typeof getCollectionsOverviewImpl> {
  return meterCpu("action:collections.getCollectionsOverview", () => getCollectionsOverviewImpl(...args));
}

export async function exportReceivablesExcel(...args: Parameters<typeof exportReceivablesExcelImpl>): ReturnType<typeof exportReceivablesExcelImpl> {
  return meterCpu("action:collections.exportReceivablesExcel", () => exportReceivablesExcelImpl(...args));
}

// CPU metering wrappers (audit #3): each one makes the action visible under its own label.
export async function getReceivableDetail(...args: Parameters<typeof getReceivableDetailImpl>): ReturnType<typeof getReceivableDetailImpl> {
  return meterCpu("action:collections.getReceivableDetail", () => getReceivableDetailImpl(...args));
}
export async function saveReceivable(...args: Parameters<typeof saveReceivableImpl>): ReturnType<typeof saveReceivableImpl> {
  return meterCpu("action:collections.saveReceivable", () => saveReceivableImpl(...args));
}
export async function deleteReceivable(...args: Parameters<typeof deleteReceivableImpl>): ReturnType<typeof deleteReceivableImpl> {
  return meterCpu("action:collections.deleteReceivable", () => deleteReceivableImpl(...args));
}
export async function transitionReceivable(...args: Parameters<typeof transitionReceivableImpl>): ReturnType<typeof transitionReceivableImpl> {
  return meterCpu("action:collections.transitionReceivable", () => transitionReceivableImpl(...args));
}
export async function bulkMarkPaid(...args: Parameters<typeof bulkMarkPaidImpl>): ReturnType<typeof bulkMarkPaidImpl> {
  return meterCpu("action:collections.bulkMarkPaid", () => bulkMarkPaidImpl(...args));
}
export async function deleteReceivablesBulk(...args: Parameters<typeof deleteReceivablesBulkImpl>): ReturnType<typeof deleteReceivablesBulkImpl> {
  return meterCpu("action:collections.deleteReceivablesBulk", () => deleteReceivablesBulkImpl(...args));
}

export async function saveReceivableMissingDetails(...args: Parameters<typeof saveReceivableMissingDetailsImpl>): ReturnType<typeof saveReceivableMissingDetailsImpl> {
  return meterCpu("action:collections.saveReceivableMissingDetails", () => saveReceivableMissingDetailsImpl(...args));
}

export async function setReceivableBoardCadence(...args: Parameters<typeof setReceivableBoardCadenceImpl>): ReturnType<typeof setReceivableBoardCadenceImpl> {
  return meterCpu("action:collections.setReceivableBoardCadence", () => setReceivableBoardCadenceImpl(...args));
}
