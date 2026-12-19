import "server-only";
import { getSupabase, getSupabaseServiceRole } from "@/lib/supabase/server";
import { traced } from "@/lib/db-trace";
import {
  TenantScopeError,
  currentTenantId,
  isAutoScopedTable,
  isUnscoped,
} from "@/lib/tenant-scope";
import type {
  Account,
  AppUser,
  OrgPermissionPolicy,
  UserInvitation,
  UserPermissionAssignment,
  FiscalizeApproval,
  AppNotification,
  Asset,
  AssetCategory,
  AssetDisposal,
  AuditEvent,
  Bank,
  Bom,
  CashTxn,
  ChargeTemplate,
  Company,
  DepreciationRun,
  Document,
  DocumentEmailLog,
  DocumentLine,
  DocumentWithRelations,
  Employee,
  FbrSubmissionLog,
  FinalSettlement,
  FinancialYear,
  DocumentMeterReading,
  FbrConfig,
  FbrRefHsCode,
  FbrRefProvince,
  FbrRefSaleTypeRate,
  FbrRefSroItem,
  FbrRefSroSchedule,
  FbrRefTransType,
  FbrRefUom,
  Item,
  Job,
  JournalEntry,
  JournalEntryWithLines,
  JournalLine,
  Location,
  MovementType,
  Party,
  PayrollLine,
  PayrollRun,
  PrintFormat,
  AppSetting,
  PurchaseDocumentImport,
  Receivable,
  ReceivablePayment,
  ReceivableStatusHistory,
  CollectionInvoice,
  CollectionInvoiceLine,
  CollectionTemplate,
  CollectionDispatchLog,
  CollectionImportBatch,
  BankStatement,
  BankStatementTransaction,
  BankStatementBillAllocation,
  CollectionParent,
  CollectionTaxReturn,
  WhatsAppBillingAutomation,
  WhatsAppBillingMessage,
  WhatsAppBillingTemplate,
  EmailBillingAutomation,
  EmailBillingMessage,
  EmailBillingTemplate,
  PlatformTemplate,
  TenantTemplateConfig,
  RecurringPlan,
  RecurringPlanService,
  RecurringBillingRun,
  RecurringDeliveryLog,
  Region,
  StaffAdvance,
  StaffLoan,
  StaffOvertime,
  StockMove,
  Uom,
} from "@/types/database";

type WhereValue =
  | string
  | number
  | boolean
  | null
  | {
      in?: (string | number)[];
      notIn?: string[];
      gte?: string | number;
      lte?: string | number;
      not?: string | number;
      startsWith?: string;
      contains?: string;
      /** Case-insensitive "does not contain". Rows where the column is NULL are kept out by PostgREST, so use on NOT NULL columns. */
      notContains?: string;
    };

type RowSearch = { columns: string[]; term: string; literal?: boolean };

type Where = Record<string, WhereValue>;

type FindManyOpts = {
  where?: Where;
  orderBy?: Record<string, "asc" | "desc"> | { createdAt?: "desc"; date?: "asc" | "desc"; code?: "asc"; submittedAt?: "desc" };
  take?: number;
  /** Inclusive PostgREST window, so pages stay under the 1,000-row cap. */
  range?: { from: number; to: number };
  /** PostgREST column list, e.g. "id,fileName". Defaults to every column. */
  select?: string;
  /** Case-insensitive match on any of these columns. Terms are sanitized unless literal is true. */
  search?: RowSearch;
  include?: { lines?: boolean; fbrLogs?: { orderBy?: { submittedAt: "desc" } } };
};

function newId() {
  return crypto.randomUUID();
}

/** Network-level failures where the request never got a complete answer from Supabase. */
const TRANSIENT_NETWORK_ERROR = /terminated|fetch failed|ECONNRESET|ETIMEDOUT|other side closed|socket hang up/i;
const READ_RETRY_ATTEMPTS = 3;

function isTransientNetworkError(error: { message?: string } | null | undefined): boolean {
  return Boolean(error?.message && TRANSIENT_NETWORK_ERROR.test(error.message));
}

function formatSupabaseError(error: {
  message?: string;
  code?: string;
  hint?: string;
  details?: string;
}) {
  const parts = [error.message, error.hint, error.code].filter(Boolean);
  if (error.message?.includes("fetch failed") && error.details?.trim()) {
    const causeLine =
      error.details
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line.startsWith("Caused by:") || /^(Error:|getaddrinfo|connect)/.test(line)) ??
      error.details.trim().split("\n")[0];
    if (causeLine) parts.push(causeLine);
  } else if (isTransientNetworkError(error)) {
    parts.push("the connection to the database closed before the response arrived");
  }
  return new Error(parts.join(" — ") || "Database request failed");
}

/**
 * Runs a read-only Supabase request, retrying only transient network failures.
 * Writes are never retried here: a dropped connection can leave their outcome unknown.
 * The request is rebuilt by `run` on every attempt, so builders are never reused.
 */
async function readWithRetry<T extends { error: { message?: string; code?: string; hint?: string; details?: string } | null }>(
  run: () => PromiseLike<T>,
): Promise<T> {
  let last: T | undefined;
  for (let attempt = 1; attempt <= READ_RETRY_ATTEMPTS; attempt += 1) {
    try {
      last = await run();
    } catch (thrown) {
      // A thrown fetch error (not returned in `error`) is retried the same way.
      if (attempt < READ_RETRY_ATTEMPTS && thrown instanceof Error && isTransientNetworkError(thrown)) {
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
        continue;
      }
      throw thrown;
    }
    if (!last.error || !isTransientNetworkError(last.error) || attempt === READ_RETRY_ATTEMPTS) return last;
    await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
  }
  return last as T;
}

function isFilterObject(v: WhereValue): v is {
  in?: (string | number)[];
  notIn?: string[];
  gte?: string | number;
  lte?: string | number;
  not?: string | number;
  startsWith?: string;
  contains?: string;
  notContains?: string;
} {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function searchClause(search?: RowSearch): string | null {
  if (search?.literal) {
    const rawTerm = search.term ?? "";
    if (!rawTerm.trim() || !search.columns.length) return null;
    // Keep user-entered punctuation literal while escaping both LIKE patterns
    // and PostgREST's quoted `or` filter grammar.
    const patternTerm = rawTerm.replace(/[\\%_]/g, "\\$&");
    const filterTerm = patternTerm.replace(/\\/g, "\\\\").replace(/\"/g, "\\\"");
    return search.columns.map((column) => `${column}.ilike."%${filterTerm}%"`).join(",");
  }
  const term = (search?.term ?? "").replace(/[%_\\,()"*.]/g, " ").replace(/\s+/g, " ").trim();
  if (!term || !search?.columns.length) return null;
  return search.columns.map((column) => `${column}.ilike."%${term}%"`).join(",");
}

/* eslint-disable @typescript-eslint/no-unsafe-function-type -- Supabase filter builder chain */
function applyWhere<T extends { eq: Function; in: Function; gte: Function; lte: Function; neq: Function; like: Function; is: Function; not: Function; ilike: Function; or: Function }>(
  query: T,
  where?: Where
) {
  if (!where) return query;
  let q = query;
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    if (isFilterObject(value)) {
      if (value.in) q = q.in(key, value.in) as T;
      if (value.notIn?.length) {
        const list = value.notIn.map((item) => `"${item.replace(/"/g, "")}"`).join(",");
        q = q.not(key, "in", `(${list})`) as T;
      }
      if (value.gte !== undefined) q = q.gte(key, value.gte) as T;
      if (value.lte !== undefined) q = q.lte(key, value.lte) as T;
      if (value.not !== undefined) q = q.neq(key, value.not) as T;
      if (value.startsWith !== undefined) q = q.like(key, `${value.startsWith}%`) as T;
      if (value.contains) q = q.ilike(key, `%${value.contains.replace(/[%_\\]/g, "")}%`) as T;
      if (value.notContains) q = q.not(key, "ilike", `%${value.notContains.replace(/[%_\\]/g, "")}%`) as T;
    } else if (value === null) {
      q = q.is(key, null) as T;
    } else {
      q = q.eq(key, value) as T;
    }
  }
  return q;
}

function applyTextSearch<T extends { or: Function }>(query: T, search?: RowSearch): T {
  const clause = searchClause(search);
  if (!clause) return query;
  return query.or(clause) as T;
}

function applyOrder<T extends { order: Function }>(query: T, orderBy?: FindManyOpts["orderBy"]) {
  if (!orderBy) return query;
  const [key, dir] = Object.entries(orderBy)[0] ?? [];
  if (!key) return query;
  return query.order(key, { ascending: dir !== "desc" }) as T;
}

async function attachDocumentLines(rows: Document[]) {
  const result: DocumentWithRelations[] = [];
  for (const row of rows) {
    const { data: lines, error } = await getSupabase().from("DocumentLine").select("*").eq("documentId", row.id);
    if (error) throw formatSupabaseError(error);
    result.push({ ...row, lines: (lines ?? []) as DocumentLine[] });
  }
  return result;
}

async function attachJournalLines(rows: JournalEntry[]) {
  const result: JournalEntryWithLines[] = [];
  for (const row of rows) {
    const { data: lines, error } = await getSupabase().from("JournalLine").select("*").eq("entryId", row.id);
    if (error) throw formatSupabaseError(error);
    result.push({ ...row, lines: (lines ?? []) as JournalLine[] });
  }
  return result;
}

/**
 * Force every read/write on a tenant-owned table to the company that owns the
 * current request. Scoping lives here so no call site can forget it.
 */
async function scopedWhere(table: string, where?: Where): Promise<Where | undefined> {
  if (!isAutoScopedTable(table) || isUnscoped()) return where;

  const tenantId = await currentTenantId();
  if (tenantId) return { ...where, tenantId };

  // No company in context: only allow work that names its tenant explicitly
  // (tenant bootstrap during sign-up runs before a session exists).
  if (typeof where?.tenantId === "string") return where;
  throw new TenantScopeError(table);
}

async function withTenant(table: string, data: Record<string, unknown>) {
  if (!isAutoScopedTable(table)) return data;
  if (isUnscoped()) return data;

  const tenantId = await currentTenantId();
  if (typeof data.tenantId === "string" && data.tenantId) {
    // A request that belongs to a company may only write rows for that company.
    if (tenantId && data.tenantId !== tenantId) throw new TenantScopeError(table);
    return data;
  }
  if (!tenantId) throw new TenantScopeError(table);
  return { tenantId, ...data };
}

function repo<T extends Record<string, unknown>>(table: string) {
  const sb = () => getSupabase().from(table);

  return {
    async findMany(opts: FindManyOpts = {}) {
      const where = await scopedWhere(table, opts.where);
      const { data, error } = await readWithRetry(() => {
        let query = applyTextSearch(applyWhere(sb().select(opts.select ?? "*"), where), opts.search);
        query = applyOrder(query, opts.orderBy);
        if (opts.range) query = query.range(opts.range.from, opts.range.to);
        else if (opts.take) query = query.limit(opts.take);
        return traced(`${table} select`, () => query);
      });
      if (error) throw formatSupabaseError(error);
      const rows = (data ?? []) as unknown as T[];

      if (opts.include?.lines && table === "Document") {
        return (await attachDocumentLines(rows as unknown as Document[])) as unknown as T[];
      }
      if (opts.include?.lines && table === "JournalEntry") {
        return (await attachJournalLines(rows as unknown as JournalEntry[])) as unknown as T[];
      }
      if (opts.include?.fbrLogs && table === "Document") {
        const withLogs: DocumentWithRelations[] = [];
        for (const row of rows as unknown as Document[]) {
          const { data: logs, error } = await getSupabase()
            .from("FbrSubmissionLog")
            .select("*")
            .eq("invoiceId", row.id)
            .order("submittedAt", { ascending: false });
          if (error) throw formatSupabaseError(error);
          withLogs.push({ ...row, lines: [], fbrLogs: (logs ?? []) as FbrSubmissionLog[] });
        }
        return withLogs as unknown as T[];
      }

      return rows;
    },

    async findFirst(opts: { where?: Where; orderBy?: FindManyOpts["orderBy"]; select?: string } = {}) {
      const rows = await this.findMany({ ...opts, take: 1 });
      return rows[0] ?? null;
    },

    async findUnique(opts: { where: { id: string }; include?: FindManyOpts["include"] }) {
      const row = await this.findFirst({ where: opts.where });
      if (!row) return null;

      let lines: DocumentLine[] | JournalLine[] = [];
      if (opts.include?.lines && table === "Document") {
        const { data, error } = await getSupabase()
          .from("DocumentLine")
          .select("*")
          .eq("documentId", opts.where.id);
        if (error) throw formatSupabaseError(error);
        lines = (data ?? []) as DocumentLine[];
      }
      if (opts.include?.lines && table === "JournalEntry") {
        const { data, error } = await getSupabase()
          .from("JournalLine")
          .select("*")
          .eq("entryId", opts.where.id);
        if (error) throw formatSupabaseError(error);
        return { ...(row as unknown as JournalEntry), lines: (data ?? []) as JournalLine[] } as unknown as T;
      }

      if (opts.include?.fbrLogs && table === "Document") {
        const { data: logs, error } = await getSupabase()
          .from("FbrSubmissionLog")
          .select("*")
          .eq("invoiceId", opts.where.id)
          .order("submittedAt", { ascending: false });
        if (error) throw formatSupabaseError(error);
        return {
          ...(row as unknown as Document),
          lines: lines as DocumentLine[],
          fbrLogs: (logs ?? []) as FbrSubmissionLog[],
        } as unknown as T;
      }

      if (opts.include?.lines && table === "Document") {
        return { ...(row as unknown as Document), lines: lines as DocumentLine[] } as unknown as T;
      }

      return row;
    },

    async create(opts: { data: Record<string, unknown> & { lines?: { create: Record<string, unknown>[] } }; linkImportId?: string | null }) {
      const { lines, ...data } = opts.data;
      const id = (data.id as string) || newId();
      const row = {
        ...(await withTenant(table, data)),
        id,
      } as Record<string, unknown> & { id: string };

      if (table === "Document" && lines?.create?.length) {
        const { error: bundleError } = await getSupabaseServiceRole().rpc("insert_document_bundle", {
          p_document: row,
          p_lines: lines.create.map((line) => ({
            ...line,
            id: typeof line.id === "string" && line.id ? line.id : newId(),
            documentId: id,
          })),
          p_import_id: opts.linkImportId || null,
          p_linked_at: typeof row.updatedAt === "string" ? row.updatedAt : null,
        });
        if (bundleError) throw formatSupabaseError(bundleError);
        return row as unknown as T;
      }

      const { data: created, error } = await sb().insert(row).select().single();
      if (error) throw formatSupabaseError(error);

      if (lines?.create?.length) {
        const lineTable = table === "Document" ? "DocumentLine" : table === "JournalEntry" ? "JournalLine" : null;
        const fk = table === "Document" ? "documentId" : "entryId";
        if (lineTable) {
          const payload = lines.create.map((line) => ({
            ...line,
            id: newId(),
            [fk]: id,
          }));
          const { error: lineError } = await getSupabase().from(lineTable).insert(payload);
          if (lineError) throw lineError;
        }
      }

      return created as T;
    },

    async update(opts: { where: { id: string }; data: Record<string, unknown> & { lines?: { create: Record<string, unknown>[] } } }) {
      const { lines, ...data } = opts.data;
      const { data: updated, error } = await applyWhere(
        sb().update(data),
        await scopedWhere(table, { id: opts.where.id })
      )
        .select()
        .single();
      if (error) throw formatSupabaseError(error);

      if (lines?.create && table === "Document") {
        const { data: existingLines, error: existingError } = await getSupabase()
          .from("DocumentLine")
          .select("id")
          .eq("documentId", opts.where.id);
        if (existingError) throw existingError;
        const previousIds = (existingLines ?? []).map((row) => String((row as { id: string }).id));
        const payload = lines.create.map((line) => ({
          ...line,
          id: newId(),
          documentId: opts.where.id,
        }));
        const { error: lineError } = await getSupabase().from("DocumentLine").insert(payload);
        if (lineError) throw lineError;
        if (previousIds.length) {
          const { error: deleteError } = await getSupabase().from("DocumentLine").delete().in("id", previousIds);
          if (deleteError) throw deleteError;
        }
      }

      return updated as T;
    },

    async updateMany(opts: { where?: Where; data: Record<string, unknown> }) {
      let query = sb().update(opts.data);
      query = applyWhere(query, await scopedWhere(table, opts.where));
      const { error } = await query;
      if (error) throw formatSupabaseError(error);
    },

    /** Conditional update with affected rows, for atomic claims without a read/write race. */
    async updateManyReturning(opts: { where: Where; data: Record<string, unknown> }): Promise<T[]> {
      const query = applyWhere(sb().update(opts.data), await scopedWhere(table, opts.where));
      const { data, error } = await query.select("*");
      if (error) throw formatSupabaseError(error);
      return (data ?? []) as T[];
    },

    async deleteMany(opts: { where: Where }) {
      let query = sb().delete();
      query = applyWhere(query, await scopedWhere(table, opts.where));
      const { error } = await query;
      if (error) throw formatSupabaseError(error);
    },

    async count(opts: { where?: Where; search?: RowSearch } = {}) {
      const where = await scopedWhere(table, opts.where);
      const { count, error } = await readWithRetry(() =>
        applyTextSearch(applyWhere(sb().select("*", { count: "exact", head: true }), where), opts.search),
      );
      if (error) throw formatSupabaseError(error);
      return count ?? 0;
    },

    async aggregate(opts: { where?: Where; _sum?: { amount?: boolean } }) {
      const query = applyWhere(sb().select("amount"), await scopedWhere(table, opts.where));
      const { data, error } = await query;
      if (error) throw formatSupabaseError(error);
      const sum = (data ?? []).reduce((s, row) => s + Number((row as { amount: number }).amount || 0), 0);
      return { _sum: { amount: sum } };
    },

    async createMany(opts: { data: Record<string, unknown>[] }) {
      if (!opts.data.length) return;
      let tenantId: string | null = null;
      if (isAutoScopedTable(table) && !isUnscoped()) {
        const needsStamp = opts.data.some((row) => !(typeof row.tenantId === "string" && row.tenantId));
        if (needsStamp) {
          tenantId = await currentTenantId();
          if (!tenantId) throw new TenantScopeError(table);
        }
      }
      const payload = opts.data.map((row) => {
        const id = typeof row.id === "string" && row.id ? row.id : newId();
        if (tenantId && !(typeof row.tenantId === "string" && row.tenantId)) {
          return { tenantId, ...row, id };
        }
        return { ...row, id };
      });
      // One round trip per slice instead of one insert per row.
      const size = 200;
      for (let index = 0; index < payload.length; index += size) {
        const { error } = await sb().insert(payload.slice(index, index + size));
        if (error) throw formatSupabaseError(error);
      }
    },
  };
}

export const db = {
  company: repo<Company>("Company"),
  appUser: repo<AppUser>("AppUser"),
  orgPermissionPolicy: repo<OrgPermissionPolicy>("OrgPermissionPolicy"),
  userPermissionAssignment: repo<UserPermissionAssignment>("UserPermissionAssignment"),
  fiscalizeApproval: repo<FiscalizeApproval>("FiscalizeApproval"),
  notification: repo<AppNotification>("Notification"),
  userInvitation: repo<UserInvitation>("UserInvitation"),
  financialYear: repo<FinancialYear>("FinancialYear"),
  account: repo<Account>("Account"),
  party: repo<Party>("Party"),
  bank: repo<Bank>("Bank"),
  uom: repo<Uom>("Uom"),
  location: repo<Location>("Location"),
  item: repo<Item>("Item"),
  employee: repo<Employee>("Employee"),
  region: repo<Region>("Region"),
  job: repo<Job>("Job"),
  chargeTemplate: repo<ChargeTemplate>("ChargeTemplate"),
  printFormat: repo<PrintFormat>("PrintFormat"),
  appSetting: repo<AppSetting>("AppSetting"),
  movementType: repo<MovementType>("MovementType"),
  assetCategory: repo<AssetCategory>("AssetCategory"),
  asset: repo<Asset>("Asset"),
  depreciationRun: repo<DepreciationRun>("DepreciationRun"),
  assetDisposal: repo<AssetDisposal>("AssetDisposal"),
  bom: repo<Bom>("Bom"),
  document: repo<Document>("Document"),
  documentEmailLog: repo<DocumentEmailLog>("DocumentEmailLog"),
  documentLine: repo<DocumentLine>("DocumentLine"),
  stockMove: repo<StockMove>("StockMove"),
  cashTxn: repo<CashTxn>("CashTxn"),
  journalEntry: repo<JournalEntry>("JournalEntry"),
  journalLine: repo<JournalLine>("JournalLine"),
  payrollRun: repo<PayrollRun>("PayrollRun"),
  payrollLine: repo<PayrollLine>("PayrollLine"),
  staffAdvance: repo<StaffAdvance>("StaffAdvance"),
  staffLoan: repo<StaffLoan>("StaffLoan"),
  staffOvertime: repo<StaffOvertime>("StaffOvertime"),
  finalSettlement: repo<FinalSettlement>("FinalSettlement"),
  fbrSubmissionLog: repo<FbrSubmissionLog>("FbrSubmissionLog"),
  documentMeterReading: repo<DocumentMeterReading>("DocumentMeterReading"),
  fbrConfig: repo<FbrConfig>("FbrConfig"),
  fbrRefProvince: repo<FbrRefProvince>("FbrRefProvince"),
  fbrRefUom: repo<FbrRefUom>("FbrRefUom"),
  fbrRefHsCode: repo<FbrRefHsCode>("FbrRefHsCode"),
  fbrRefTransType: repo<FbrRefTransType>("FbrRefTransType"),
  fbrRefSroSchedule: repo<FbrRefSroSchedule>("FbrRefSroSchedule"),
  fbrRefSroItem: repo<FbrRefSroItem>("FbrRefSroItem"),
  fbrRefSaleTypeRate: repo<FbrRefSaleTypeRate>("FbrRefSaleTypeRate"),
  auditEvent: repo<AuditEvent>("AuditEvent"),
  purchaseDocumentImport: repo<PurchaseDocumentImport>("PurchaseDocumentImport"),
  receivable: repo<Receivable>("Receivable"),
  collectionInvoice: repo<CollectionInvoice>("CollectionInvoice"),
  collectionInvoiceLine: repo<CollectionInvoiceLine>("CollectionInvoiceLine"),
  collectionTemplate: repo<CollectionTemplate>("CollectionTemplate"),
  collectionDispatchLog: repo<CollectionDispatchLog>("CollectionDispatchLog"),
  receivablePayment: repo<ReceivablePayment>("ReceivablePayment"),
  receivableStatusHistory: repo<ReceivableStatusHistory>("ReceivableStatusHistory"),
  collectionImportBatch: repo<CollectionImportBatch>("CollectionImportBatch"),
  bankStatement: repo<BankStatement>("CollectionBankStatement"),
  bankStatementTransaction: repo<BankStatementTransaction>("CollectionBankStatementTransaction"),
  bankStatementAllocation: repo<BankStatementBillAllocation>("CollectionBankStatementAllocation"),
  collectionParent: repo<CollectionParent>("CollectionParent"),
  collectionTaxReturn: repo<CollectionTaxReturn>("CollectionTaxReturn"),
  whatsAppBillingTemplate: repo<WhatsAppBillingTemplate>("WhatsAppBillingTemplate"),
  whatsAppBillingAutomation: repo<WhatsAppBillingAutomation>("WhatsAppBillingAutomation"),
  whatsAppBillingMessage: repo<WhatsAppBillingMessage>("WhatsAppBillingMessage"),
  emailBillingTemplate: repo<EmailBillingTemplate>("EmailBillingTemplate"),
  emailBillingAutomation: repo<EmailBillingAutomation>("EmailBillingAutomation"),
  emailBillingMessage: repo<EmailBillingMessage>("EmailBillingMessage"),
  platformTemplate: repo<PlatformTemplate>("PlatformTemplate"),
  tenantTemplateConfig: repo<TenantTemplateConfig>("TenantTemplateConfig"),
  recurringPlan: repo<RecurringPlan>("RecurringPlan"),
  recurringPlanService: repo<RecurringPlanService>("RecurringPlanService"),
  recurringBillingRun: repo<RecurringBillingRun>("RecurringBillingRun"),
  recurringDeliveryLog: repo<RecurringDeliveryLog>("RecurringDeliveryLog"),
  async rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await traced(`${fn} rpc`, () => getSupabaseServiceRole().rpc(fn, args));
    if (error) throw formatSupabaseError(error);
    return data as T;
  },
};

export type { Document, DocumentLine, Party, DocumentWithRelations, JournalEntryWithLines };
