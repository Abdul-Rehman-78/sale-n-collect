"use server";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { invalidateCollectionsCaches } from "@/lib/collections/cache-invalidation";
import { roundPkr } from "@/lib/collections/merge-invoices";
import { chunkArray, findAllPaged } from "@/lib/collections/recurring/db-paged";
import {
  planRecurringPlansCsvImport,
  type RecurringConflictPolicy,
  type RecurringCsvServiceCatalogItem,
  type RecurringPlanCsvPreviewRow,
  type RecurringPlanCsvWrite,
} from "@/lib/collections/recurring/import-csv";
import { currentBusinessDateIso } from "@/lib/collections/recurring/schedule";
import {
  computeSalePlanTotals,
  saveRecurringPlanSchema,
} from "@/lib/collections/recurring/validation";
import { loadCollectionsSettings } from "@/lib/collections/settings";
import { serializeCsv } from "@/lib/csv/tabular-file";
import { db } from "@/lib/db";
import { DEFAULT_LINE_UOM } from "@/lib/documents";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { nowIso } from "@/lib/format";
import { filterPartiesForDocumentEditor } from "@/lib/party-utils";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import type {
  RecurringBillingRun,
  RecurringPlan,
  RecurringPlanService,
} from "@/types/database";

const PREVIEW_TTL_MS = 30 * 60 * 1000;
const recentBatchResults = new Map<string, { expiresAt: number; result: RecurringPlansCsvCommitResult }>();

function cacheBatchResult(batchId: string, result: RecurringPlansCsvCommitResult) {
  const now = Date.now();
  for (const [key, entry] of recentBatchResults) {
    if (entry.expiresAt <= now) recentBatchResults.delete(key);
  }
  if (recentBatchResults.size >= 100) {
    const oldest = recentBatchResults.keys().next().value;
    if (oldest) recentBatchResults.delete(oldest);
  }
  recentBatchResults.set(batchId, { expiresAt: now + PREVIEW_TTL_MS, result });
}

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("Session signing is not configured.");
  return value;
}

function signature(body: string) {
  return createHmac("sha256", secret())
    .update(`recurring-csv-import:${body}`)
    .digest("base64url");
}

function hashWrites(writes: RecurringPlanCsvWrite[]): string {
  return createHash("sha256").update(JSON.stringify(writes)).digest("hex");
}

function isUniqueKeyConflict(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /23505|duplicate key|unique constraint/i.test(text);
}

function isMissingImportBatchColumn(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /importBatchId/i.test(text) && /42703|PGRST204|column|schema cache/i.test(text);
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (true) {
        const idx = cursor;
        cursor += 1;
        if (idx >= items.length) break;
        results[idx] = await worker(items[idx]!);
      }
    }),
  );
  return results;
}

const serviceLineWriteSchema = z.object({
  itemId: z.string().min(1),
  itemName: z.string(),
  description: z.string(),
  hsCode: z.string(),
  uomCode: z.string().min(1),
  qty: z.number().positive(),
  rate: z.number().positive(),
  taxRate: z.number().min(0).max(100),
  saleType: z.string(),
});

const writeSchema = z.object({
  row: z.number().int().positive(),
  action: z.enum(["create", "update"]),
  planId: z.string().optional(),
  expectedUpdatedAt: z.string().optional(),
  changesSummary: z.string().optional(),
  input: z.object({
    id: z.string().optional(),
    partyId: z.string().min(1),
    invoiceMode: z.enum(["sale_invoice", "collection_receivable"]),
    description: z.string(),
    startDate: z.string(),
    endDate: z.string().nullable(),
    billingDay: z.number().int().min(1).max(28),
    isLastDayOfMonth: z.boolean(),
    status: z.enum(["active", "paused", "cancelled"]),
    postingBehavior: z.enum(["draft", "post"]),
    submitToFbr: z.boolean(),
    sendEmailOnPost: z.boolean(),
    sendWhatsAppOnPost: z.boolean(),
    services: z.array(serviceLineWriteSchema),
    serviceNames: z.array(z.string()),
    monthlyAmount: z.number().min(0),
  }),
});

const tokenPayloadSchema = z.object({
  v: z.literal(1),
  kind: z.literal("recurring_plans"),
  batchId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  fileName: z.string(),
  conflictPolicy: z.enum(["skip", "update"]),
  totalRows: z.number().int().nonnegative(),
  previewSkipCount: z.number().int().nonnegative(),
  previewErrors: z.array(z.tuple([z.number().int(), z.string(), z.string(), z.string()])),
  sha256: z.string().min(1),
  expiresAt: z.number().finite(),
  writes: z.array(writeSchema),
});

type RecurringPlansTokenPayload = z.infer<typeof tokenPayloadSchema>;

export type RecurringPlansCsvPreview = {
  token: string;
  createCount: number;
  updateCount: number;
  skipCount: number;
  warningsCount: number;
  rows: RecurringPlanCsvPreviewRow[];
};

export type RecurringPlansCsvCommitResult = {
  batchId: string;
  created: number;
  updated: number;
  failed: number;
  skipped: number;
  rows: Array<{
    row: number;
    status: "created" | "updated" | "failed";
    name: string;
    message?: string;
  }>;
};

function sameTimestamp(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return a === b;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb)) return ta === tb;
  return a === b;
}

function parseServiceNamesJson(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizePlanRow(row: RecurringPlan): RecurringPlan {
  return {
    ...row,
    serviceNames: parseServiceNamesJson(row.serviceNames),
    subtotal: Number(row.subtotal) || 0,
    taxAmount: Number(row.taxAmount) || 0,
    monthlyAmount: Number(row.monthlyAmount) || 0,
    billingDay: Number(row.billingDay) || 1,
    isLastDayOfMonth: Boolean(row.isLastDayOfMonth),
    submitToFbr: Boolean(row.submitToFbr),
    sendEmailOnPost: Boolean(row.sendEmailOnPost),
    sendWhatsAppOnPost: Boolean(row.sendWhatsAppOnPost),
    startDate: String(row.startDate).slice(0, 10),
    endDate: row.endDate ? String(row.endDate).slice(0, 10) : null,
  };
}

function parseToken(token: string): RecurringPlansTokenPayload {
  if (typeof token !== "string") throw new Error("Invalid preview. Import the file again.");
  const [body, provided, extra] = token.split(".");
  if (!body || !provided || extra) throw new Error("Invalid preview. Import the file again.");
  const expected = signature(body);
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Invalid preview. Import the file again.");
  }
  const payload = tokenPayloadSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString()));
  if (payload.sha256 !== hashWrites(payload.writes)) {
    throw new Error("Invalid preview. Import the file again.");
  }
  return payload;
}

export async function previewRecurringPlansCsv(
  csvText: string,
  options?: { fileName?: string; conflictPolicy?: RecurringConflictPolicy },
): Promise<{ ok: true; data: RecurringPlansCsvPreview } | { ok: false; message: string }> {
  const ctx = await requireSessionPermissions();
  try {
    guardPermission("collections.import.view" as PermissionKey, ctx.permissions);
    guardPermission("collections.recurring.view" as PermissionKey, ctx.permissions);

    const settings = await loadCollectionsSettings();
    if (ctx.user.role === "staff" && !settings.staffCanImport) {
      return {
        ok: false,
        message: "Staff CSV import is disabled — ask an admin to enable it in Collections settings.",
      };
    }

    const conflictPolicy: RecurringConflictPolicy =
      options?.conflictPolicy === "update" ? "update" : "skip";
    const tenantId = await requireTenantId("RecurringPlan");

    const [rawParties, rawItems, units, rawPlans, rawServices, rawRuns] = await Promise.all([
      findAllPaged((range) =>
        db.party.findMany({
          where: { kind: "customer" },
          select: "id,tenantId,kind,name,ntn,cnic,email,phone,address,province,registrationType",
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
      db.uom.findMany({ orderBy: { code: "asc" } }).catch(() => []),
      findAllPaged((range) =>
        db.recurringPlan.findMany({ orderBy: { createdAt: "desc" }, range }),
      ),
      findAllPaged((range) =>
        db.recurringPlanService.findMany({ orderBy: { sortOrder: "asc" }, range }),
      ),
      findAllPaged((range) =>
        db.recurringBillingRun.findMany({
          select: "id,planId,billingMonth,status,triggeredAt",
          orderBy: { triggeredAt: "desc" },
          range,
        }),
      ),
    ]);

    const parties = filterPartiesForDocumentEditor(rawParties, ctx.permissions.isSuperadminBypass);
    const uomCodeById = new Map(units.map((u) => [u.id, u.code]));
    const serviceItems: RecurringCsvServiceCatalogItem[] = rawItems.map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      hsCode: item.hsCode ?? "",
      uomCode: uomCodeById.get(item.uomId) || DEFAULT_LINE_UOM,
      saleRate: Number(item.saleRate) || 0,
      taxRate: item.taxRate == null ? 18 : Number(item.taxRate),
    }));

    const existingPlans = rawPlans.map(normalizePlanRow);
    const existingServicesByPlan = new Map<string, RecurringPlanService[]>();
    for (const svc of rawServices) {
      const list = existingServicesByPlan.get(svc.planId) ?? [];
      list.push({
        ...svc,
        qty: Number(svc.qty) || 1,
        rate: Number(svc.rate) || 0,
        taxRate: Number(svc.taxRate) || 0,
        sortOrder: Number(svc.sortOrder) || 0,
      });
      existingServicesByPlan.set(svc.planId, list);
    }

    const runsByPlan = new Map<string, RecurringBillingRun[]>();
    for (const run of rawRuns) {
      const list = runsByPlan.get(run.planId) ?? [];
      list.push(run);
      runsByPlan.set(run.planId, list);
    }

    const currentMonth = currentBusinessDateIso().slice(0, 7);
    const planned = planRecurringPlansCsvImport(csvText, conflictPolicy, {
      parties,
      serviceItems,
      existingPlans,
      existingServicesByPlan,
      runsByPlan,
      currentMonth,
      isSuperadmin: ctx.permissions.isSuperadminBypass,
    });

    if (!planned.ok) return { ok: false, message: planned.message };

    const batchId = crypto.randomUUID();
    const payload: RecurringPlansTokenPayload = {
      v: 1,
      kind: "recurring_plans",
      batchId,
      tenantId,
      userId: ctx.user.id,
      fileName: options?.fileName?.trim() || "recurring-plans.csv",
      conflictPolicy,
      totalRows: planned.totalRows,
      previewSkipCount: planned.skipCount,
      previewErrors: planned.errorReportRows,
      sha256: hashWrites(planned.writes),
      expiresAt: Date.now() + PREVIEW_TTL_MS,
      writes: planned.writes,
    };

    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return {
      ok: true,
      data: {
        token: `${body}.${signature(body)}`,
        createCount: planned.createCount,
        updateCount: planned.updateCount,
        skipCount: planned.skipCount,
        warningsCount: planned.warningsCount,
        rows: planned.previewRows,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not preview recurring plans CSV.",
    };
  }
}

export async function commitRecurringPlansCsv(
  token: string,
): Promise<{ ok: true; data: RecurringPlansCsvCommitResult } | { ok: false; message: string }> {
  const ctx = await requireSessionPermissions();
  try {
    guardPermission("collections.import.commit" as PermissionKey, ctx.permissions);
    guardPermission("collections.recurring.manage" as PermissionKey, ctx.permissions);

    const settings = await loadCollectionsSettings();
    if (ctx.user.role === "staff" && !settings.staffCanImport) {
      return {
        ok: false,
        message: "Staff CSV import is disabled — ask an admin to enable it in Collections settings.",
      };
    }

    const payload = parseToken(token);
    const tenantId = await requireTenantId("RecurringPlan");
    if (payload.tenantId !== tenantId || payload.userId !== ctx.user.id) {
      throw new Error("Invalid preview. Import the file again.");
    }
    if (payload.expiresAt < Date.now()) {
      throw new Error("This preview expired. Import the file again.");
    }

    if (!hasPermission("collections.recurring.manage" as PermissionKey, ctx.permissions)) {
      throw new Error("You do not have permission to manage recurring plans.");
    }

    const cached = recentBatchResults.get(payload.batchId);
    if (cached && cached.expiresAt > Date.now()) {
      return { ok: true, data: cached.result };
    }

    if (payload.writes.length === 0) {
      return { ok: false, message: "No recurring plans to import." };
    }

    const stamp = nowIso();
    const isCreateOnlyBatch = payload.writes.every((w) => w.action === "create");

    // Atomic batch claim by primary key prevents concurrent double-commits from creating duplicates.
    let batch: { id: string } | null = null;
    try {
      batch = await db.collectionImportBatch.create({
        data: {
          id: payload.batchId,
          fileName: `Recurring plans · ${payload.fileName || "import.csv"}`,
          uploadedBy: ctx.user.id,
          totalRows: payload.totalRows,
          validRows: 0,
          errorRows: payload.previewSkipCount,
          status: "processing",
          errorReport: payload.previewErrors.length
            ? serializeCsv(["row", "customer_name", "monthly_amount", "errors"], payload.previewErrors)
            : "",
          createdAt: stamp,
        },
      });
    } catch (claimError) {
      if (!isUniqueKeyConflict(claimError)) throw claimError;
      const existingBatch = await db.collectionImportBatch.findFirst({ where: { id: payload.batchId } });
      if (existingBatch?.status === "processing") {
        return { ok: false, message: "This import is already in progress. Wait a moment and refresh." };
      }
      if (existingBatch?.status === "done") {
        const mem = recentBatchResults.get(payload.batchId);
        if (mem) return { ok: true, data: mem.result };
        return {
          ok: true,
          data: {
            batchId: existingBatch.id,
            created: existingBatch.validRows,
            updated: 0,
            failed: 0,
            skipped: existingBatch.errorRows,
            rows: [],
          },
        };
      }
      return { ok: false, message: "This import preview was already used. Re-upload the CSV to import again." };
    }

    try {
      const hasUpdates = payload.writes.some((w) => w.action === "update");
      const [rawParties, serviceItems, rawPlans, rawRuns] = await Promise.all([
        findAllPaged((range) =>
          db.party.findMany({
            where: { kind: "customer" },
            select: "id,tenantId,kind,name",
            orderBy: { id: "asc" },
            range,
          }),
        ),
        findAllPaged((range) =>
          db.item.findMany({
            where: { itemType: "service" },
            select: "id,name,hsCode",
            orderBy: { id: "asc" },
            range,
          }),
        ),
        hasUpdates
          ? findAllPaged((range) =>
              db.recurringPlan.findMany({
                select: "id,invoiceMode,updatedAt",
                orderBy: { id: "asc" },
                range,
              }),
            )
          : Promise.resolve([]),
        hasUpdates
          ? findAllPaged((range) =>
              db.recurringBillingRun.findMany({
                select: "id,planId,status",
                orderBy: { id: "asc" },
                range,
              }),
            )
          : Promise.resolve([]),
      ]);

      const partyById = new Map(
        filterPartiesForDocumentEditor(rawParties, ctx.permissions.isSuperadminBypass).map((p) => [
          p.id,
          p,
        ]),
      );
      const itemById = new Map(serviceItems.map((i) => [i.id, i]));
      const planById = new Map(rawPlans.map((p) => [p.id, p]));
      const runsByPlan = new Map<string, Array<{ id: string; planId: string; status: string }>>();
      for (const run of rawRuns) {
        const list = runsByPlan.get(run.planId) ?? [];
        list.push(run);
        runsByPlan.set(run.planId, list);
      }

      type PreparedCreate = {
        row: number;
        partyName: string;
        planId: string;
        monthlyAmount: number;
        planData: Record<string, unknown>;
        lines: Array<Record<string, unknown>>;
        auditPayload: Record<string, unknown>;
      };
      type PreparedUpdate = {
        row: number;
        partyName: string;
        planId: string;
        monthlyAmount: number;
        planData: Record<string, unknown>;
        lines: Array<Record<string, unknown>>;
        auditPayload: Record<string, unknown>;
      };

      const createsToInsert: PreparedCreate[] = [];
      const updatesToApply: PreparedUpdate[] = [];
      const rows: RecurringPlansCsvCommitResult["rows"] = [];
      const commitFailures: Array<[number, string, string, string]> = [];
      let failed = 0;

      for (const write of payload.writes) {
        const party = partyById.get(write.input.partyId);
        const displayName = party?.name ?? write.input.partyId;

        if (!party) {
          failed += 1;
          const msg = "Customer no longer exists in Maintain → Customers.";
          rows.push({ row: write.row, status: "failed", name: displayName, message: msg });
          commitFailures.push([write.row, displayName, String(write.input.monthlyAmount), msg]);
          continue;
        }

        const parsed = saveRecurringPlanSchema.safeParse(write.input);
        if (!parsed.success) {
          failed += 1;
          const msg = parsed.error.issues[0]?.message ?? "Check the recurring plan fields.";
          rows.push({ row: write.row, status: "failed", name: party.name, message: msg });
          commitFailures.push([write.row, party.name, String(write.input.monthlyAmount), msg]);
          continue;
        }
        const data = parsed.data;
        const isSale = data.invoiceMode === "sale_invoice";

        let subtotal = 0;
        let taxAmount = 0;
        let monthlyAmount = roundPkr(data.monthlyAmount);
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
          let missingService: string | null = null;
          for (const line of data.services) {
            if (!itemById.has(line.itemId)) {
              missingService = line.itemName || line.itemId;
              break;
            }
          }
          if (missingService) {
            failed += 1;
            const msg = `Service '${missingService}' was removed from Maintain → Items.`;
            rows.push({ row: write.row, status: "failed", name: party.name, message: msg });
            commitFailures.push([write.row, party.name, String(write.input.monthlyAmount), msg]);
            continue;
          }
          verifiedLines = data.services.map((line, idx) => {
            const item = itemById.get(line.itemId)!;
            return {
              itemId: item.id,
              itemName: item.name,
              description: line.description.trim() || item.name,
              hsCode: normalizeFbrHsCode(line.hsCode || item.hsCode || ""),
              uomCode: line.uomCode.trim() || DEFAULT_LINE_UOM,
              qty: Number(line.qty) || 1,
              rate: roundPkr(Number(line.rate) || 0),
              taxRate: Number(line.taxRate) || 0,
              saleType: line.saleType.trim() || "Services",
              sortOrder: idx,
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

        const postingBehavior = isSale ? data.postingBehavior : "post";
        const submitToFbr = isSale && postingBehavior === "post" ? Boolean(data.submitToFbr) : false;
        const sendEmailOnPost =
          (!isSale || postingBehavior === "post") && Boolean(data.sendEmailOnPost);
        const sendWhatsAppOnPost =
          (!isSale || postingBehavior === "post") && Boolean(data.sendWhatsAppOnPost);

        if (write.action === "update") {
          const planId = write.planId ?? data.id;
          const existing = planId ? planById.get(planId) : undefined;
          if (!existing || !planId) {
            failed += 1;
            const msg = "Existing recurring plan no longer exists.";
            rows.push({ row: write.row, status: "failed", name: party.name, message: msg });
            commitFailures.push([write.row, party.name, String(monthlyAmount), msg]);
            continue;
          }
          if (
            write.expectedUpdatedAt &&
            !sameTimestamp(existing.updatedAt, write.expectedUpdatedAt)
          ) {
            failed += 1;
            const msg = "Plan was modified after preview — re-upload the CSV to review the latest values.";
            rows.push({ row: write.row, status: "failed", name: party.name, message: msg });
            commitFailures.push([write.row, party.name, String(monthlyAmount), msg]);
            continue;
          }
          const planRuns = runsByPlan.get(planId) ?? [];
          if (planRuns.some((r) => r.status === "generating")) {
            failed += 1;
            const msg = "A billing run started for this plan — retry after billing finishes.";
            rows.push({ row: write.row, status: "failed", name: party.name, message: msg });
            commitFailures.push([write.row, party.name, String(monthlyAmount), msg]);
            continue;
          }
          if (
            planRuns.some((r) => r.status === "generated") &&
            existing.invoiceMode !== data.invoiceMode
          ) {
            failed += 1;
            const msg = "Cannot change invoice type after invoices have been generated for this plan.";
            rows.push({ row: write.row, status: "failed", name: party.name, message: msg });
            commitFailures.push([write.row, party.name, String(monthlyAmount), msg]);
            continue;
          }

          const updateStamp = nowIso();
          updatesToApply.push({
            row: write.row,
            partyName: party.name,
            planId,
            monthlyAmount,
            planData: {
              partyId: party.id,
              partyName: party.name,
              invoiceMode: data.invoiceMode,
              description: data.description,
              serviceNames,
              subtotal,
              taxAmount,
              monthlyAmount,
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
              updatedAt: updateStamp,
            },
            lines: verifiedLines.map((line) => ({
              id: crypto.randomUUID(),
              tenantId,
              planId,
              ...line,
            })),
            auditPayload: {
              source: "bulk_import",
              batchId: batch.id,
              actorId: ctx.user.id,
              actorName: ctx.user.name,
              partyId: party.id,
              partyName: party.name,
              invoiceMode: data.invoiceMode,
              monthlyAmount,
              billingDay: data.isLastDayOfMonth ? "last" : data.billingDay,
              postingBehavior,
              submitToFbr,
              status: data.status,
              changesSummary: write.changesSummary ?? "",
            },
          });
          continue;
        }

        const planId = crypto.randomUUID();
        const createStamp = nowIso();
        createsToInsert.push({
          row: write.row,
          partyName: party.name,
          planId,
          monthlyAmount,
          planData: {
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
            createdAt: createStamp,
            updatedAt: createStamp,
          },
          lines: verifiedLines.map((line) => ({
            id: crypto.randomUUID(),
            tenantId,
            planId,
            ...line,
          })),
          auditPayload: {
            source: "bulk_import",
            batchId: batch.id,
            actorId: ctx.user.id,
            actorName: ctx.user.name,
            partyId: party.id,
            partyName: party.name,
            invoiceMode: data.invoiceMode,
            monthlyAmount,
            billingDay: data.isLastDayOfMonth ? "last" : data.billingDay,
            postingBehavior,
            submitToFbr,
            status: data.status,
          },
        });
      }

      let created = 0;
      let updated = 0;
      const auditEventsToInsert: Array<Record<string, unknown>> = [];

      // Bulk-insert creates in batches of 200 (safe & ~100x faster than sequential inserts).
      if (createsToInsert.length > 0) {
        const planRows = createsToInsert.map((item) => ({
          ...item.planData,
          ...(isCreateOnlyBatch ? { importBatchId: batch.id } : {}),
        }));
        try {
          await db.recurringPlan.createMany({ data: planRows });
        } catch (err) {
          if (!isCreateOnlyBatch || !isMissingImportBatchColumn(err)) throw err;
          await db.recurringPlan.createMany({ data: createsToInsert.map((item) => item.planData) });
        }

        const allCreateLines = createsToInsert.flatMap((item) => item.lines);
        try {
          if (allCreateLines.length > 0) {
            await db.recurringPlanService.createMany({ data: allCreateLines });
          }
        } catch (err) {
          // Do not leave plans without service lines behind.
          const createdIds = createsToInsert.map((item) => item.planId);
          await Promise.all(
            chunkArray(createdIds, 200).map((chunk) =>
              db.recurringPlan.deleteMany({ where: { id: { in: chunk } } }),
            ),
          ).catch(() => undefined);
          throw err;
        }

        const auditStamp = nowIso();
        for (const item of createsToInsert) {
          created += 1;
          rows.push({ row: item.row, status: "created", name: item.partyName });
          auditEventsToInsert.push({
            entity: "recurring_plan",
            entityId: item.planId,
            action: "created",
            payload: JSON.stringify(item.auditPayload),
            createdAt: auditStamp,
          });
        }
      }

      // Apply updates with bounded concurrency, inserting new lines before deleting old ones.
      if (updatesToApply.length > 0) {
        const updateResults = await runWithConcurrency(updatesToApply, 5, async (item) => {
          try {
            const prevServices = await db.recurringPlanService.findMany({
              where: { planId: item.planId, tenantId },
              select: "id",
            });
            const prevIds = prevServices.map((s) => s.id);
            if (item.lines.length > 0) {
              await db.recurringPlanService.createMany({ data: item.lines });
            }
            try {
              await db.recurringPlan.update({
                where: { id: item.planId },
                data: item.planData,
              });
            } catch (updateError) {
              // Remove the new lines so the plan does not end up with duplicated services.
              const newIds = item.lines.map((l) => String(l.id));
              if (newIds.length > 0) {
                await db.recurringPlanService
                  .deleteMany({ where: { id: { in: newIds }, tenantId } })
                  .catch(() => undefined);
              }
              throw updateError;
            }
            if (prevIds.length > 0) {
              await Promise.all(
                chunkArray(prevIds, 200).map((chunk) =>
                  db.recurringPlanService.deleteMany({ where: { id: { in: chunk }, tenantId } }),
                ),
              );
            }
            return { ok: true as const, item };
          } catch (err) {
            return {
              ok: false as const,
              item,
              message: err instanceof Error ? err.message : "Could not update recurring plan.",
            };
          }
        });

        const auditStamp = nowIso();
        for (const res of updateResults) {
          if (res.ok) {
            updated += 1;
            rows.push({ row: res.item.row, status: "updated", name: res.item.partyName });
            auditEventsToInsert.push({
              entity: "recurring_plan",
              entityId: res.item.planId,
              action: "updated",
              payload: JSON.stringify(res.item.auditPayload),
              createdAt: auditStamp,
            });
          } else {
            failed += 1;
            rows.push({ row: res.item.row, status: "failed", name: res.item.partyName, message: res.message });
            commitFailures.push([res.item.row, res.item.partyName, String(res.item.monthlyAmount), res.message]);
          }
        }
      }

      if (auditEventsToInsert.length > 0) {
        await db.auditEvent.createMany({ data: auditEventsToInsert });
      }

      rows.sort((a, b) => a.row - b.row);
      const combinedErrorRows = [...payload.previewErrors, ...commitFailures].sort((a, b) => a[0] - b[0]);
      const combinedErrorCsv =
        combinedErrorRows.length > 0
          ? serializeCsv(["row", "customer_name", "monthly_amount", "errors"], combinedErrorRows)
          : "";

      await db.collectionImportBatch.update({
        where: { id: batch.id },
        data: {
          status: "done",
          validRows: created + updated,
          errorRows: payload.previewSkipCount + failed,
          errorReport: combinedErrorCsv,
        },
      });

      const result: RecurringPlansCsvCommitResult = {
        batchId: batch.id,
        created,
        updated,
        failed,
        skipped: 0,
        rows,
      };
      cacheBatchResult(payload.batchId, result);

      if (created > 0 || updated > 0) {
        invalidateCollectionsCaches();
        revalidatePath("/collections/recurring");
        revalidatePath("/collections/import");
        revalidatePath("/collections/board");
        revalidatePath("/collections/receivables");
      } else {
        revalidatePath("/collections/import");
      }

      return { ok: true, data: result };
    } catch (innerError) {
      const msg = innerError instanceof Error ? innerError.message : "Could not commit recurring plans import.";
      await db.collectionImportBatch
        .update({
          where: { id: batch.id },
          data: {
            status: "failed",
            errorReport: serializeCsv(
              ["row", "customer_name", "monthly_amount", "errors"],
              [...payload.previewErrors, [0, "Batch", "", msg]],
            ),
          },
        })
        .catch(() => undefined);
      return { ok: false, message: msg };
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not commit recurring plans import.",
    };
  }
}
