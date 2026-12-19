"use server";

import { revalidatePath } from "next/cache";
import { ensureBatchCollectionClientParties } from "@/lib/collections/party-sync";
import { invalidateCollectionsCaches } from "@/lib/collections/cache-invalidation";
import { chunkArray, findAllPaged } from "@/lib/collections/recurring/db-paged";
import {
  buildErrorReportCsv,
  collectionsImportTemplateCsv,
  validateImportRow,
  type CollectionsImportFieldKey,
} from "@/lib/collections/csv";
import { allocateReceivableReferences, maxReferenceSequence } from "@/lib/collections/reference-sequence";
import { loadCollectionsSettings } from "@/lib/collections/settings";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import type { CollectionImportBatch } from "@/types/database";

function nowIso() {
  return new Date().toISOString();
}

export async function getCollectionsImportTemplateCsv(): Promise<string> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.import.view" as PermissionKey, ctx.permissions);
  return collectionsImportTemplateCsv();
}

export type ImportCommitInput = {
  fileName: string;
  /** Already-mapped row values, in file order. */
  rows: Partial<Record<CollectionsImportFieldKey, string>>[];
  duplicateHandling: "skip" | "import";
  source: "csv" | "manual";
  /** Append to a batch started by an earlier chunk of the same file. */
  batchId?: string;
  /** Full file length. Chunks pass this so the batch total is not the slice size. */
  totalRows?: number;
  /** CSV row number of `rows[0]`. Defaults to 2 (the first data row). */
  firstRowNumber?: number;
  /** Leave the batch open when more chunks are coming. Defaults to finishing it. */
  finalize?: boolean;
  /**
   * Sequence to continue from after an earlier chunk already scanned the table.
   * Later chunks skip the full receivable read and only look up names in this slice.
   */
  resumeSeq?: number;
};

export type ImportCommitResult = {
  ok: boolean;
  message: string;
  batchId?: string;
  created: number;
  skippedDuplicates: number;
  errors: { rowNumber: number; errors: string[] }[];
  errorReportCsv: string;
  /** Ids of receivables inserted by this call. */
  createdIds?: string[];
  /** Next free reference sequence for a follow-up chunk. */
  nextSeq?: number;
};

export async function commitCollectionsImport(input: ImportCommitInput): Promise<ImportCommitResult> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.import.commit" as PermissionKey, ctx.permissions);
  const settings = await loadCollectionsSettings();
  if (ctx.user.role === "staff" && !settings.staffCanImport && input.source === "csv") {
    return {
      ok: false,
      message: "Staff CSV import is disabled — use manual entry, or ask an admin to enable it in Collections settings.",
      created: 0,
      skippedDuplicates: 0,
      errors: [],
      errorReportCsv: "",
    };
  }

  if (!input.rows.length) {
    return { ok: false, message: "No rows to import.", created: 0, skippedDuplicates: 0, errors: [], errorReportCsv: "" };
  }
  const declaredTotal = input.totalRows ?? input.rows.length;
  if (input.rows.length > 2000 || declaredTotal > 2000) {
    return { ok: false, message: "Import is limited to 2,000 rows per batch.", created: 0, skippedDuplicates: 0, errors: [], errorReportCsv: "" };
  }

  const firstRowNumber = input.firstRowNumber ?? 2;
  const validated = input.rows.map((values, idx) => validateImportRow(firstRowNumber + idx, values));
  const valid = validated.filter((r) => r.errors.length === 0);
  const invalid = validated.filter((r) => r.errors.length > 0);

  const existing = typeof input.resumeSeq === "number"
    ? await loadDuplicateIndex(valid.map((row) => (row.values.party_name ?? "").trim()))
    : await listReceivableImportIndex();
  const existingKeys = new Set(
    existing
      .filter((row) => !row.deletedAt)
      .map((row) => `${row.partyName.toLowerCase()}|${Number(row.amountTotal)}|${row.workDate ?? ""}`),
  );

  const accepted: typeof valid = [];
  let skippedDuplicates = 0;
  for (const row of valid) {
    const key = `${(row.values.party_name ?? "").toLowerCase()}|${row.amount}|${row.values.work_date ?? ""}`;
    if (existingKeys.has(key) && input.duplicateHandling === "skip") {
      skippedDuplicates += 1;
      continue;
    }
    existingKeys.add(key);
    accepted.push(row);
  }

  const tenantId = await requireTenantId("Receivable");
  const prefix = settings.referencePrefix || "RCV";
  const year = new Date().getFullYear();
  let references = referencesForChunk(existing.map((row) => row.referenceNo), accepted.length, prefix, year, input.resumeSeq);
  let nextSeq = nextSequenceAfter(prefix, input.resumeSeq, existing.map((row) => row.referenceNo), references);
  const stamp = nowIso();
  const reason = input.source === "csv" ? `Imported from ${input.fileName}` : "Manual grid entry";
  const dueFallback = new Date(Date.now() + settings.defaultDueDays * 86_400_000).toISOString().slice(0, 10);

  const partySync = accepted.length
    ? await ensureBatchCollectionClientParties(
        accepted.map((row) => ({
          partyName: (row.values.party_name ?? "").trim(),
          taxId: (row.values.tax_id ?? "").trim(),
          contactPhone: (row.values.contact_phone ?? "").trim(),
          contactEmail: (row.values.contact_email ?? "").trim(),
        })),
        tenantId,
      )
    : { partyIds: [], createdCount: 0, enrichedCount: 0 };

  const receivables = accepted.map((row, index) => {
    const values = row.values;
    const partyTypeRaw = (values.party_type ?? "").trim().toLowerCase();
    const partyType = ["company", "employee", "individual"].includes(partyTypeRaw) ? partyTypeRaw : "company";
    return {
      id: crypto.randomUUID(),
      tenantId,
      referenceNo: references[index] ?? "",
      partyId: partySync.partyIds[index] ?? null,
      partyType,
      partyName: (values.party_name ?? "").trim(),
      contactName: (values.contact_name ?? "").trim(),
      contactEmail: (values.contact_email ?? "").trim(),
      contactPhone: (values.contact_phone ?? "").trim(),
      taxId: (values.tax_id ?? "").trim(),
      description: (values.description ?? "").trim(),
      projectRef: (values.project_ref ?? "").trim(),
      workDate: (values.work_date ?? "").trim() || null,
      dueDate: (values.due_date ?? "").trim() || dueFallback,
      currency: "PKR",
      amountTotal: row.amount,
      amountPaid: 0,
      status: "pending" as const,
      boardPosition: 0,
      createdBy: ctx.user.id,
      source: input.source,
      notes: (values.notes ?? "").trim(),
      tags: "",
      createdAt: stamp,
      updatedAt: stamp,
    };
  });

  let batch = input.batchId
    ? await db.collectionImportBatch.findFirst({ where: { id: input.batchId } })
    : null;
  if (input.batchId && !batch) {
    return { ok: false, message: "Import batch not found.", created: 0, skippedDuplicates: 0, errors: [], errorReportCsv: "" };
  }
  if (!batch) {
    batch = await db.collectionImportBatch.create({
      data: {
        fileName: input.fileName || (input.source === "manual" ? "Manual entry" : "import.csv"),
        uploadedBy: ctx.user.id,
        totalRows: declaredTotal,
        validRows: 0,
        errorRows: 0,
        status: "processing",
        errorReport: "",
        createdAt: stamp,
      },
    });
  }
  if (!batch) {
    return { ok: false, message: "Import batch not found.", created: 0, skippedDuplicates: 0, errors: [], errorReportCsv: "" };
  }
  const savedBatch = batch;

  let createdIds: string[] = [];
  if (receivables.length) {
    const write = async (refs: string[]) => {
      const rowsToInsert = accepted.flatMap((_, index) => {
        const built = receivables[index];
        if (!built) return [];
        return [{
          ...built,
          id: crypto.randomUUID(),
          referenceNo: refs[index] ?? built.referenceNo,
          importBatchId: savedBatch.id,
        }];
      });
      createdIds = rowsToInsert.map((row) => row.id);
      await db.receivable.createMany({ data: rowsToInsert });
      await db.receivableStatusHistory.createMany({
        data: rowsToInsert.map((row) => ({
          tenantId,
          receivableId: row.id,
          fromStatus: "",
          toStatus: "pending",
          changedBy: ctx.user.id,
          changedByName: ctx.user.name,
          changedAt: stamp,
          reason,
          via: "system" as const,
        })),
      });
    };
    try {
      await write(references);
    } catch (error) {
      if (typeof input.resumeSeq !== "number" || !isUniqueViolation(error)) throw error;
      const refs = (await listReceivableImportIndex()).map((row) => row.referenceNo);
      references = allocateReceivableReferences(refs, accepted.length, prefix, year);
      nextSeq = nextSequenceAfter(prefix, undefined, refs, references);
      await write(references);
    }
  }

  const created = receivables.length;
  const finalize = input.finalize !== false;
  await db.collectionImportBatch.update({
    where: { id: savedBatch.id },
    data: {
      status: finalize ? "done" : "processing",
      validRows: savedBatch.validRows + created,
      errorRows: savedBatch.errorRows + invalid.length,
      errorReport: invalid.length ? buildErrorReportCsv(invalid) : savedBatch.errorReport,
    },
  });

  if (finalize || created > 0) {
    invalidateCollectionsCaches();
    revalidatePath("/collections/receivables");
    revalidatePath("/collections/import");
    if (partySync.createdCount > 0 || partySync.enrichedCount > 0) {
      revalidatePath("/maintain/clients");
      revalidatePath("/");
    }
  }

  return {
    ok: created > 0 || invalid.length === 0,
    message: `${created} receivable(s) created${skippedDuplicates ? `, ${skippedDuplicates} duplicate(s) skipped` : ""}${invalid.length ? `, ${invalid.length} row(s) rejected` : ""}.`,
    batchId: savedBatch.id,
    created,
    createdIds,
    skippedDuplicates,
    errors: invalid.map((r) => ({ rowNumber: r.rowNumber, errors: r.errors })),
    errorReportCsv: buildErrorReportCsv(invalid),
    nextSeq,
  };
}

const IMPORT_INDEX_PAGE = 1000;

function referencesForChunk(
  existingRefs: string[],
  count: number,
  prefix: string,
  year: number,
  resumeSeq?: number,
) {
  if (typeof resumeSeq === "number") {
    const anchor = resumeSeq > 1 ? [`${prefix}-${year}-${String(resumeSeq - 1).padStart(6, "0")}`] : [];
    return allocateReceivableReferences(anchor, count, prefix, year);
  }
  return allocateReceivableReferences(existingRefs, count, prefix, year);
}

function nextSequenceAfter(prefix: string, resumeSeq: number | undefined, existingRefs: string[], issued: string[]) {
  if (!issued.length) {
    return typeof resumeSeq === "number" ? resumeSeq : maxReferenceSequence(existingRefs, prefix) + 1;
  }
  return maxReferenceSequence(issued, prefix) + 1;
}

function isUniqueViolation(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("23505") || /duplicate key/i.test(message);
}

async function loadDuplicateIndex(names: string[]) {
  const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
  const rows: {
    referenceNo: string;
    partyName: string;
    amountTotal: number;
    workDate: string | null;
    deletedAt: string | null;
  }[] = [];
  for (let index = 0; index < unique.length; index += 40) {
    const page = await db.receivable.findMany({
      where: { partyName: { in: unique.slice(index, index + 40) } },
      select: "referenceNo,partyName,amountTotal,workDate,deletedAt",
    });
    rows.push(...page);
  }
  return rows;
}

async function listReceivableImportIndex() {
  const rows: {
    id: string;
    referenceNo: string;
    partyName: string;
    amountTotal: number;
    workDate: string | null;
    deletedAt: string | null;
  }[] = [];
  const seen = new Set<string>();
  for (let from = 0; from < 50_000; from += IMPORT_INDEX_PAGE) {
    const page = await db.receivable.findMany({
      select: "id,referenceNo,partyName,amountTotal,workDate,deletedAt",
      orderBy: { id: "asc" },
      range: { from, to: from + IMPORT_INDEX_PAGE - 1 },
    });
    let fresh = 0;
    for (const row of page) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
      fresh += 1;
    }
    if (fresh === 0 || page.length < IMPORT_INDEX_PAGE) break;
  }
  return rows;
}

export type ImportBatchRow = CollectionImportBatch & { canRollback: boolean };

function isMissingRecurringImportBatchColumn(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /importBatchId/i.test(text) && /42703|PGRST204|column|schema cache/i.test(text);
}

function timestampsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return a === b;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb)) return ta === tb;
  return a === b;
}

export async function listCollectionImportBatches(): Promise<ImportBatchRow[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.import.view" as PermissionKey, ctx.permissions);

  const batches = await db.collectionImportBatch.findMany({ orderBy: { createdAt: "desc" }, take: 25 });
  if (!batches.length) return [];
  const batchIds = batches.map((batch) => batch.id);

  // Check only whether each batch has any live receivable and whether any live row moved past `pending`.
  const [livePresence, nonPendingRows, recurringPlans] = await Promise.all([
    Promise.all(
      batchIds.map(async (batchId) => ({
        batchId,
        hasLive: Boolean(
          await db.receivable.findFirst({
            where: { importBatchId: batchId, deletedAt: null },
            select: "id",
          }),
        ),
      })),
    ),
    findAllPaged((range) =>
      db.receivable.findMany({
        where: { importBatchId: { in: batchIds }, deletedAt: null, status: { not: "pending" } },
        select: "id,importBatchId",
        orderBy: { id: "asc" },
        range,
      }),
    ),
    (async () => {
      try {
        return await findAllPaged((range) =>
          db.recurringPlan.findMany({
            where: { importBatchId: { in: batchIds } },
            select: "id,importBatchId,createdAt,updatedAt",
            orderBy: { id: "asc" },
            range,
          }),
        );
      } catch (error) {
        if (!isMissingRecurringImportBatchColumn(error)) throw error;
        return [] as Array<{ id: string; importBatchId?: string | null; createdAt: string; updatedAt: string }>;
      }
    })(),
  ]);

  const hasLiveReceivables = new Set(livePresence.filter((p) => p.hasLive).map((p) => p.batchId));
  const hasProgressedReceivables = new Set(
    nonPendingRows.map((row) => row.importBatchId).filter((id): id is string => Boolean(id)),
  );

  const plansByBatch = new Map<string, typeof recurringPlans>();
  const allPlanIds: string[] = [];
  for (const plan of recurringPlans) {
    if (!plan.importBatchId) continue;
    allPlanIds.push(plan.id);
    const list = plansByBatch.get(plan.importBatchId) ?? [];
    list.push(plan);
    plansByBatch.set(plan.importBatchId, list);
  }

  const planIdsWithRuns = new Set<string>();
  if (allPlanIds.length) {
    const runChunks = await Promise.all(
      chunkArray(allPlanIds, 200).map((chunk) =>
        db.recurringBillingRun.findMany({
          where: { planId: { in: chunk } },
          select: "id,planId",
        }),
      ),
    );
    for (const run of runChunks.flat()) planIdsWithRuns.add(run.planId);
  }

  const canManageRecurring = hasPermission("collections.recurring.manage" as PermissionKey, ctx.permissions);

  return batches.map((batch) => {
    if (hasLiveReceivables.has(batch.id)) {
      // Rollback allowed while nothing in the batch has moved past pending.
      const canRollback = batch.status === "done" && !hasProgressedReceivables.has(batch.id);
      return { ...batch, canRollback };
    }
    const plans = plansByBatch.get(batch.id) ?? [];
    if (plans.length > 0) {
      const canRollback =
        canManageRecurring &&
        batch.status === "done" &&
        plans.every((p) => !planIdsWithRuns.has(p.id) && timestampsEqual(p.updatedAt, p.createdAt));
      return { ...batch, canRollback };
    }
    return { ...batch, canRollback: false };
  });
}

export async function rollbackCollectionImportBatch(batchId: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.import.commit" as PermissionKey, ctx.permissions);

  const batch = await db.collectionImportBatch.findFirst({ where: { id: batchId } });
  if (!batch) return { ok: false, message: "Batch not found." };

  const receivables = await db.receivable.findMany({ where: { importBatchId: batchId } });
  const live = receivables.filter((r) => !r.deletedAt);
  if (live.length) {
    if (live.some((r) => r.status !== "pending")) {
      return { ok: false, message: "Cannot roll back — some rows were already invoiced or progressed." };
    }

    for (const r of live) {
      await db.receivable.update({ where: { id: r.id }, data: { deletedAt: nowIso(), updatedAt: nowIso() } });
    }
    await db.collectionImportBatch.update({ where: { id: batchId }, data: { status: "rolled_back" } });

    invalidateCollectionsCaches();
    revalidatePath("/collections/receivables");
    revalidatePath("/collections/import");
    return { ok: true, message: `${live.length} row(s) rolled back.` };
  }

  let plans: Array<{ id: string; partyName: string; createdAt: string; updatedAt: string }> = [];
  try {
    plans = await findAllPaged((range) =>
      db.recurringPlan.findMany({
        where: { importBatchId: batchId },
        select: "id,partyName,createdAt,updatedAt",
        orderBy: { id: "asc" },
        range,
      }),
    );
  } catch (error) {
    if (!isMissingRecurringImportBatchColumn(error)) throw error;
  }

  if (!plans.length) return { ok: false, message: "Nothing to roll back." };
  guardPermission("collections.recurring.manage" as PermissionKey, ctx.permissions);
  if (batch.status !== "done") {
    return { ok: false, message: "Batch cannot be rolled back in its current state." };
  }

  const planIds = plans.map((p) => p.id);
  const runChunks = await Promise.all(
    chunkArray(planIds, 200).map((chunk) =>
      db.recurringBillingRun.findMany({
        where: { planId: { in: chunk } },
        select: "id,planId",
      }),
    ),
  );
  if (runChunks.some((chunk) => chunk.length > 0)) {
    return { ok: false, message: "Cannot roll back — one or more plans have already generated invoices." };
  }
  if (plans.some((p) => !timestampsEqual(p.updatedAt, p.createdAt))) {
    return { ok: false, message: "Cannot roll back — one or more plans were edited after import." };
  }

  await Promise.all(
    chunkArray(planIds, 200).map((chunk) =>
      db.recurringPlan.deleteMany({ where: { id: { in: chunk } } }),
    ),
  );
  const rollbackStamp = nowIso();
  await db.auditEvent.createMany({
    data: plans.map((plan) => ({
      entity: "recurring_plan",
      entityId: plan.id,
      action: "rolled_back",
      payload: JSON.stringify({
        source: "bulk_import_rollback",
        batchId,
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        partyName: plan.partyName,
      }),
      createdAt: rollbackStamp,
    })),
  });
  await db.collectionImportBatch.update({ where: { id: batchId }, data: { status: "rolled_back" } });

  invalidateCollectionsCaches();
  revalidatePath("/collections/recurring");
  revalidatePath("/collections/import");
  revalidatePath("/collections/board");
  revalidatePath("/collections/receivables");
  return { ok: true, message: `${plans.length} recurring plan(s) rolled back.` };
}
