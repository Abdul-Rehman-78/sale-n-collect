"use server";

import { revalidatePath } from "next/cache";
import { moveReceivablesToBankStatementsColumn } from "@/actions/collection-board-layout";
import { transitionReceivable } from "@/actions/collections";
import {
  dedupeKeyOf,
  rowFlags,
  round2,
  type BankStatementReconciliation,
  type ParsedTransaction,
} from "@/lib/bank-statement/core";
import {
  extractStatement,
  headerCellsOf,
  markdownToSource,
  reverify,
  sheetToSource,
} from "@/lib/bank-statement/extract";
import { pickBestStatement } from "@/lib/bank-statement/group";
import { suggestForCredits } from "@/lib/bank-statement/match";
import { buildBankStatementDashboard, type BankStatementDashboard } from "@/lib/bank-statement/dashboard";
import { mapOptionsOf, pickTemplateByFingerprint } from "@/lib/bank-statement/template";
import { loadCompanyBankTemplates } from "@/lib/bank-statement/templates-store";
import { BankStatementExtractionError, getFirecrawlCredits, scrapeStatementMarkdown, type FirecrawlCredits } from "@/lib/bank-statement/firecrawl";
import { readSpreadsheetRows } from "@/lib/bank-statement/spreadsheet";
import { checkBillAllocations, type OpenBill } from "@/lib/bank-statement/bill-allocation";
import {
  existingDedupeKeys,
  loadAllocatedBills,
  loadCustomerNames,
  loadOpenBills,
  loadOpenCandidates,
  loadStatementTransactions,
  readAllPages,
  type OpenReceivableCandidate,
} from "@/lib/bank-statement/store";
import { allocateReceivableReferences } from "@/lib/collections/reference-sequence";
import { loadCollectionsSettings } from "@/lib/collections/settings";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { encodePdfBase64 } from "@/lib/purchase-import/storage";
import { sanitizeFileName } from "@/lib/sanitize-file-name";
import { adjustCompanyFileStorageBytes, assertStorageAllowance } from "@/lib/storage-quota/server";
import { requireTenantId } from "@/lib/tenant-scope";
import type { BankStatement, BankStatementTransaction } from "@/types/database";

const VIEW = "collections.bank_statement.view" as PermissionKey;
const UPLOAD = "collections.bank_statement.upload" as PermissionKey;
const PREPARE = "collections.bank_statement.prepare" as PermissionKey;
const APPLY = "collections.bank_statement.apply" as PermissionKey;
const DELETE = "collections.bank_statement.delete" as PermissionKey;

// Not exported: a "use server" module may only export async functions.
const MAX_BANK_STATEMENT_PDF_BYTES = 6 * 1024 * 1024;
const MAX_BANK_STATEMENT_SHEET_BYTES = 2 * 1024 * 1024;

const LIST_COLUMNS =
  "id,fileName,sourceKind,templateId,status,openingBalance,closingBalance,totalCredits,totalDebits,rowCount,reconciliation,error,createdAt,appliedAt,periodFrom,periodTo";
const DETAIL_COLUMNS =
  `${LIST_COLUMNS},tenantId,mimeType,uploadedBy,updatedAt`;

export type BankStatementRecord = Omit<BankStatement, "fileData" | "reconciliation"> & {
  reconciliation: BankStatementReconciliation | null;
};

export type BankStatementListRow = BankStatementRecord;

export type BankStatementDetail = {
  statement: BankStatementRecord;
  transactions: BankStatementTransaction[];
  candidates: { id: string; label: string; outstanding: number }[];
  /** Customers a credit can be assigned to, also after the statement is applied. */
  clients: { id: string; name: string }[];
  /** Open electricity and monthly rental bills of every client, for splitting a credit across them. */
  bills: OpenBill[];
  /** The bills credits were paid on (paid or not), with what is still owed after each payment. */
  allocatedBills: OpenBill[];
  canApply: boolean;
  canPrepare: boolean;
  canDelete: boolean;
};

function revalidateBankStatements(_id?: string) {
  revalidatePath("/collections/bank-statements");
  revalidatePath("/collections/bank-statements", "layout");
  revalidatePath("/collections/board");
  revalidatePath("/collections/receivables");
  revalidatePath("/collections/payments");
}

function parseReconciliation(raw: string): BankStatementReconciliation | null {
  if (!raw || raw === "{}") return null;
  try {
    return JSON.parse(raw) as BankStatementReconciliation;
  } catch {
    return null;
  }
}

function toRecord(row: Partial<BankStatement>): BankStatementRecord {
  const { reconciliation, ...rest } = row;
  return { ...rest, reconciliation: parseReconciliation(reconciliation ?? "{}") } as BankStatementRecord;
}

function toParsed(row: BankStatementTransaction): ParsedTransaction {
  return {
    rowIndex: row.rowIndex,
    txnDate: row.txnDate,
    description: row.description,
    reference: row.reference,
    debit: Number(row.debit) || 0,
    credit: Number(row.credit) || 0,
    balance: row.balance === null || row.balance === undefined ? null : Number(row.balance),
    flags: row.flags ? row.flags.split(",").filter(Boolean) : [],
  };
}

export async function listBankStatements(): Promise<BankStatementListRow[]> {
  const ctx = await requireSessionPermissions();
  guardPermission(VIEW, ctx.permissions);
  const rows = await db.bankStatement.findMany({
    select: LIST_COLUMNS,
    orderBy: { createdAt: "desc" },
  });
  return (rows as Partial<BankStatement>[]).map((row) => toRecord(row) as BankStatementListRow);
}

/**
 * Resolves the file-name slug to the statement the list links to: the most recent one that was not
 * a failed read, so a failed attempt with the same name never hides the usable statement.
 */
export async function getBankStatementBySlug(slug: string): Promise<BankStatementDetail | null> {
  const ctx = await requireSessionPermissions();
  guardPermission(VIEW, ctx.permissions);
  const fileName = decodeURIComponent(slug);
  const matches = (await db.bankStatement.findMany({
    where: { fileName },
    select: "id,fileName,status,createdAt",
    orderBy: { createdAt: "desc" },
  })) as Array<{ id: string; fileName: string; status: string; createdAt: string }>;
  const best = pickBestStatement(matches);
  return best ? getBankStatement(best.id) : null;
}

export async function getBankStatement(id: string): Promise<BankStatementDetail | null> {
  const ctx = await requireSessionPermissions();
  guardPermission(VIEW, ctx.permissions);
  const row = await db.bankStatement.findFirst({ where: { id }, select: DETAIL_COLUMNS });
  if (!row) return null;
  const [transactions, rawCandidates, rawClients, bills] = await Promise.all([
    loadStatementTransactions(id),
    loadOpenCandidates(),
    loadCustomerNames(),
    loadOpenBills(),
  ]);
  const candidates = rawCandidates
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, 500)
    .map((candidate: OpenReceivableCandidate) => ({ id: candidate.id, label: candidate.label, outstanding: candidate.outstanding }));
  const clients = rawClients.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 1000);
  const allocatedBills = await loadAllocatedBills(
    transactions.flatMap((txn) => (txn.billAllocations ?? []).map((item) => item.receivableId)),
  );
  return {
    statement: toRecord(row as Partial<BankStatement>),
    transactions,
    candidates,
    clients,
    bills,
    allocatedBills,
    canApply: hasPermission(APPLY, ctx.permissions),
    canPrepare: hasPermission(PREPARE, ctx.permissions) || hasPermission(APPLY, ctx.permissions),
    canDelete: hasPermission(DELETE, ctx.permissions) && ctx.user.role !== "staff",
  };
}

export async function getBankStatementsHubData(range: { from: string; to: string } | null = null): Promise<{
  dashboard: BankStatementDashboard;
  statements: BankStatementListRow[];
  canUpload: boolean;
  canDelete: boolean;
  firecrawlCredits: FirecrawlCredits | null;
}> {
  const ctx = await requireSessionPermissions();
  guardPermission(VIEW, ctx.permissions);
  const tenantId = await requireTenantId("BankStatement");
  const [rows, rawStatements, firecrawlCredits] = await Promise.all([
    readAllPages((page) =>
      db.bankStatementTransaction.findMany({
        select: "txnDate,credit,debit,clientName,ignored,paymentId,receivableId,matchedReceivableId",
        orderBy: { id: "asc" },
        range: page,
      }),
    ),
    db.bankStatement.findMany({
      select: LIST_COLUMNS,
      orderBy: { createdAt: "desc" },
    }),
    getFirecrawlCredits(tenantId),
  ]);
  const statementRows = (rawStatements as Partial<BankStatement>[]).map((row) => toRecord(row) as BankStatementListRow);
  const dashboard = buildBankStatementDashboard(
    (rows as Partial<BankStatementTransaction>[]).map((row) => ({
      txnDate: row.txnDate ?? null,
      credit: Number(row.credit) || 0,
      debit: Number(row.debit) || 0,
      clientName: row.clientName ?? "",
      ignored: Boolean(row.ignored),
      paymentId: row.paymentId ?? null,
      receivableId: row.receivableId ?? null,
      matchedReceivableId: row.matchedReceivableId ?? null,
    })),
    statementRows.map((row) => ({
      id: String(row.id),
      fileName: row.fileName ?? "",
      status: row.status ?? "",
      createdAt: row.createdAt ?? "",
      appliedAt: row.appliedAt ?? null,
      periodFrom: row.periodFrom ?? null,
      periodTo: row.periodTo ?? null,
      closingBalance: row.closingBalance === null || row.closingBalance === undefined ? null : Number(row.closingBalance),
      rowCount: Number(row.rowCount) || 0,
      totalCredits: Number(row.totalCredits) || 0,
    })),
    range,
  );
  return {
    dashboard,
    statements: statementRows,
    canUpload: hasPermission(UPLOAD, ctx.permissions),
    canDelete: hasPermission(DELETE, ctx.permissions) && ctx.user.role !== "staff",
    firecrawlCredits,
  };
}

export async function getBankStatementDashboard(range: { from: string; to: string } | null = null): Promise<BankStatementDashboard> {
  const ctx = await requireSessionPermissions();
  guardPermission(VIEW, ctx.permissions);
  const [rows, statements] = await Promise.all([
    readAllPages((page) =>
      db.bankStatementTransaction.findMany({
        select: "txnDate,credit,debit,clientName,ignored,paymentId,receivableId,matchedReceivableId",
        orderBy: { id: "asc" },
        range: page,
      }),
    ),
    db.bankStatement.findMany({
      select: "id,fileName,status,createdAt,appliedAt,periodFrom,periodTo,closingBalance,rowCount,totalCredits",
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return buildBankStatementDashboard(
    (rows as Partial<BankStatementTransaction>[]).map((row) => ({
      txnDate: row.txnDate ?? null,
      credit: Number(row.credit) || 0,
      debit: Number(row.debit) || 0,
      clientName: row.clientName ?? "",
      ignored: Boolean(row.ignored),
      paymentId: row.paymentId ?? null,
      receivableId: row.receivableId ?? null,
      matchedReceivableId: row.matchedReceivableId ?? null,
    })),
    (statements as Partial<BankStatement>[]).map((row) => ({
      id: String(row.id),
      fileName: row.fileName ?? "",
      status: row.status ?? "",
      createdAt: row.createdAt ?? "",
      appliedAt: row.appliedAt ?? null,
      periodFrom: row.periodFrom ?? null,
      periodTo: row.periodTo ?? null,
      closingBalance: row.closingBalance === null || row.closingBalance === undefined ? null : Number(row.closingBalance),
      rowCount: Number(row.rowCount) || 0,
      totalCredits: Number(row.totalCredits) || 0,
    })),
    range,
  );
}

export type BankStatementUploadResult = { ok: boolean; id?: string; fileName?: string; message: string };

export async function uploadBankStatement(formData: FormData): Promise<BankStatementUploadResult> {
  const ctx = await requireSessionPermissions();
  guardPermission(UPLOAD, ctx.permissions);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose a PDF, XLSX or CSV bank statement." };
  }
  const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
  const isSheet = /\.(xlsx|csv)$/i.test(file.name);
  if (!isPdf && !isSheet) return { ok: false, message: "Only PDF, XLSX or CSV statements are supported." };
  const limit = isPdf ? MAX_BANK_STATEMENT_PDF_BYTES : MAX_BANK_STATEMENT_SHEET_BYTES;
  if (file.size > limit) return { ok: false, message: `${isPdf ? "PDF" : "Spreadsheet"} must be ${limit / (1024 * 1024)} MB or smaller.` };

  const tenantId = await requireTenantId("BankStatement");
  if (isPdf) {
    const allowance = await assertStorageAllowance(tenantId, file.size);
    if (!allowance.ok) return { ok: false, message: allowance.message };
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const fileName = sanitizeFileName(file.name, "bank-statement");
  const sourceKind = isPdf ? "pdf" : "excel";

  await db.bankStatement.create({
    data: {
      id,
      tenantId,
      fileName,
      mimeType: isPdf ? "application/pdf" : /\.csv$/i.test(file.name) ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sourceKind,
      fileData: isPdf ? encodePdfBase64(bytes) : "",
      markdown: "",
      status: "processing",
      reconciliation: "{}",
      error: "",
      uploadedBy: ctx.user.id,
      createdAt: now,
      updatedAt: now,
    },
  });
  if (isPdf) {
    await adjustCompanyFileStorageBytes(tenantId, "documentUploadsBytes", bytes.length, 1);
  }

  try {
    const markdown = isPdf ? await scrapeStatementMarkdown({ statementId: id, tenantId }) : "";
    const source = isPdf
      ? markdownToSource(markdown)
      : sheetToSource(await readSpreadsheetRows(bytes, file.name));
    // The company's own layout: a granted template whose headers match, else its default, else the generic parser.
    const [templates, candidates, customers] = await Promise.all([
      loadCompanyBankTemplates(tenantId).catch(() => []),
      loadOpenCandidates(),
      loadCustomerNames(),
    ]);
    const template = pickTemplateByFingerprint(templates, headerCellsOf(source)) ?? templates.find((t) => t.isDefault) ?? null;
    const definition = template?.definition;
    const extracted = extractStatement(source, definition ? mapOptionsOf(definition) : {});
    if (!extracted.transactions.length) {
      throw new BankStatementExtractionError("No transactions were found in this file.");
    }

    const keys = extracted.transactions.map((txn) => dedupeKeyOf(txn));
    const existing = await existingDedupeKeys(tenantId, keys);
    const parties = customers.map((party) => ({ id: party.id, name: party.name }));
    const suggestions = suggestForCredits(
      extracted.transactions.map((txn, index) => ({
        credit: txn.credit,
        description: txn.description,
        reference: txn.reference,
        ignored: existing.has(keys[index]),
      })),
      candidates,
      parties,
      definition ? { stopWords: definition.stopWords, minWordLength: definition.minWordLength } : {},
    );

    const rows = extracted.transactions.map((txn, index) => {
      const duplicate = existing.has(keys[index]);
      const ignored = duplicate;
      const suggestion = suggestions[index]!;
      return {
        id: crypto.randomUUID(),
        tenantId,
        statementId: id,
        rowIndex: txn.rowIndex,
        txnDate: txn.txnDate,
        description: txn.description.slice(0, 500),
        reference: txn.reference.slice(0, 200),
        debit: txn.debit,
        credit: txn.credit,
        balance: txn.balance,
        dedupeKey: keys[index],
        flags: [...new Set([...txn.flags, ...(duplicate ? ["duplicate"] : [])])].join(","),
        ignored,
        matchedReceivableId: suggestion.receivableId,
        matchSource: suggestion.receivableId ? "suggested" : "",
        clientName: suggestion.clientName.slice(0, 200),
        partyId: suggestion.partyId,
        receivableId: null,
        paymentId: null,
        applyError: "",
      };
    });
    await db.bankStatementTransaction.createMany({ data: rows });

    const dates = extracted.transactions.map((txn) => txn.txnDate).filter((date): date is string => Boolean(date)).sort();
    const reconciliation = { ...extracted.reconciliation, sourceTransactionLines: extracted.stated.sourceTransactionLines };
    await db.bankStatement.update({
      where: { id },
      data: {
        status: "needs_review",
        templateId: template?.id ?? "",
        markdown,
        periodFrom: dates[0] ?? null,
        periodTo: dates[dates.length - 1] ?? null,
        openingBalance: extracted.stated.opening,
        closingBalance: extracted.stated.closing,
        totalCredits: reconciliation.totalCredits,
        totalDebits: reconciliation.totalDebits,
        rowCount: rows.length,
        reconciliation: JSON.stringify(reconciliation),
        error: "",
        updatedAt: new Date().toISOString(),
      },
    });
    revalidateBankStatements(id);
    return { ok: true, id, fileName, message: `${rows.length} row(s) read. Check them before approving.` };
  } catch (error) {
    const message =
      error instanceof BankStatementExtractionError ? error.message : "Could not read this statement. Check the file and try again.";
    console.error("[bank-statement] extraction failed", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    await db.bankStatement.update({
      where: { id },
      data: { status: "failed", error: message, updatedAt: new Date().toISOString() },
    });
    revalidateBankStatements(id);
    return { ok: false, id, fileName, message };
  }
}

export type BankStatementRowPatch = {
  txnDate?: string | null;
  description?: string;
  reference?: string;
  debit?: number;
  credit?: number;
  balance?: number | null;
  ignored?: boolean;
  /** Receivable id to apply the credit to, or null to clear the match. */
  matchedReceivableId?: string | null;
  /** Free-text note. Allowed at any time, including after the statement is applied. */
  notes?: string;
};

export type BankStatementRowUpdateResult = {
  ok: boolean;
  message: string;
  transactions?: BankStatementTransaction[];
  reconciliation?: BankStatementReconciliation;
};

function cleanAmount(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, ""));
  if (!Number.isFinite(number) || number < 0) return null;
  return round2(number);
}

export async function updateBankStatementRow(
  statementId: string,
  transactionId: string,
  patch: BankStatementRowPatch,
): Promise<BankStatementRowUpdateResult> {
  const ctx = await requireSessionPermissions();
  if (!hasPermission(APPLY, ctx.permissions)) guardPermission(PREPARE, ctx.permissions);

  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,status,openingBalance,closingBalance,reconciliation" });
  if (!statement) return { ok: false, message: "Statement not found." };
  const notesOnly = Object.keys(patch).every((key) => key === "notes");
  if (statement.status === "applied" && !notesOnly) return { ok: false, message: "This statement is already applied and can no longer be edited." };

  const transactions = await loadStatementTransactions(statementId);
  const target = transactions.find((row) => row.id === transactionId);
  if (!target) return { ok: false, message: "Row not found." };

  if (notesOnly) {
    const notes = (patch.notes ?? "").trim().slice(0, 300);
    await db.bankStatementTransaction.update({ where: { id: transactionId }, data: { notes } });
    const updated = transactions.map((row) => (row.id === transactionId ? { ...row, notes } : row));
    revalidateBankStatements(statementId);
    return { ok: true, message: "Note saved.", transactions: updated, reconciliation: parseReconciliation(statement.reconciliation) ?? undefined };
  }

  const next: BankStatementTransaction = { ...target };
  if (patch.txnDate !== undefined) {
    if (patch.txnDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(patch.txnDate)) return { ok: false, message: "Use a date as YYYY-MM-DD." };
    next.txnDate = patch.txnDate;
  }
  if (patch.description !== undefined) next.description = patch.description.trim().slice(0, 500);
  if (patch.reference !== undefined) next.reference = patch.reference.trim().slice(0, 200);
  if (patch.debit !== undefined) {
    const debit = cleanAmount(patch.debit);
    if (debit === null) return { ok: false, message: "Debit must be zero or a positive amount." };
    next.debit = debit;
  }
  if (patch.credit !== undefined) {
    const credit = cleanAmount(patch.credit);
    if (credit === null) return { ok: false, message: "Credit must be zero or a positive amount." };
    next.credit = credit;
  }
  if (patch.balance !== undefined) {
    if (patch.balance === null) next.balance = null;
    else {
      const balance = Number(patch.balance);
      if (!Number.isFinite(balance)) return { ok: false, message: "Balance must be a number." };
      next.balance = round2(balance);
    }
  }

  if (patch.ignored === true) {
    next.ignored = true;
    next.matchedReceivableId = null;
    next.matchSource = "";
  } else if (patch.ignored === false) {
    next.ignored = false;
  }

  if (patch.matchedReceivableId !== undefined) {
    if (patch.matchedReceivableId === null) {
      next.matchedReceivableId = null;
      next.matchSource = "";
    } else {
      if (next.credit <= 0) return { ok: false, message: "Only money-in rows can be matched to a receivable." };
      const candidates = await loadOpenCandidates();
      if (!candidates.some((candidate) => candidate.id === patch.matchedReceivableId)) {
        return { ok: false, message: "That receivable is no longer open. Refresh and choose again." };
      }
      next.matchedReceivableId = patch.matchedReceivableId;
      next.matchSource = "manual";
      const picked = candidates.find((candidate) => candidate.id === patch.matchedReceivableId);
      if (picked?.partyName) next.clientName = picked.partyName;
      if (picked?.partyId) next.partyId = picked.partyId;
    }
  }
  if (next.ignored) {
    next.matchedReceivableId = null;
    next.matchSource = "";
  }

  const duplicate = target.flags.split(",").includes("duplicate");
  next.flags = rowFlags(next, { duplicate }).join(",");

  await db.bankStatementTransaction.update({
    where: { id: transactionId },
    data: {
      txnDate: next.txnDate,
      description: next.description,
      reference: next.reference,
      debit: next.debit,
      credit: next.credit,
      balance: next.balance,
      flags: next.flags,
      ignored: next.ignored,
      matchedReceivableId: next.matchedReceivableId,
      matchSource: next.matchSource,
      partyId: next.partyId,
      clientName: next.clientName,
      notes: next.notes,
      applyError: "",
    },
  });

  const updated = transactions.map((row) => (row.id === transactionId ? next : row));
  const previous = parseReconciliation(statement.reconciliation);
  const matchOnly = Object.keys(patch).every((key) => key === "matchedReceivableId");
  if (matchOnly && previous) {
    revalidatePath(`/collections/bank-statements/${statementId}`);
    return { ok: true, message: "Row saved.", transactions: updated, reconciliation: previous };
  }
  const reconciliation = reverify(updated.map(toParsed), {
    opening: statement.openingBalance === null ? null : Number(statement.openingBalance),
    closing: statement.closingBalance === null ? null : Number(statement.closingBalance),
    sourceTransactionLines: previous?.sourceTransactionLines ?? updated.length,
  });
  await db.bankStatement.update({
    where: { id: statementId },
    data: {
      totalCredits: reconciliation.totalCredits,
      totalDebits: reconciliation.totalDebits,
      reconciliation: JSON.stringify({ ...reconciliation, sourceTransactionLines: previous?.sourceTransactionLines ?? updated.length }),
      updatedAt: new Date().toISOString(),
    },
  });

  revalidateBankStatements(statementId);
  return { ok: true, message: "Row saved.", transactions: updated, reconciliation };
}

/** Confirms multiple suggested receivable matches in one server call so bulk accept avoids N sequential round-trips. */
export async function acceptBankStatementSuggestions(
  statementId: string,
  transactionIds: string[],
): Promise<BankStatementRowUpdateResult & { accepted: number; failed: number }> {
  const ctx = await requireSessionPermissions();
  if (!hasPermission(APPLY, ctx.permissions)) guardPermission(PREPARE, ctx.permissions);

  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,status,reconciliation" });
  if (!statement) return { ok: false, message: "Statement not found.", accepted: 0, failed: 0 };
  if (statement.status === "applied") return { ok: false, message: "This statement is already applied.", accepted: 0, failed: 0 };

  const targetIds = new Set(transactionIds);
  const [transactions, candidates] = await Promise.all([loadStatementTransactions(statementId), loadOpenCandidates()]);
  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  let accepted = 0;
  let failed = 0;
  const updates: Array<{ id: string; clientName: string }> = [];
  for (const row of transactions) {
    if (!targetIds.has(row.id)) continue;
    if (row.ignored || Number(row.credit) <= 0 || !row.matchedReceivableId) continue;
    const candidate = candidateMap.get(row.matchedReceivableId);
    if (!candidate) {
      failed += 1;
      continue;
    }
    updates.push({ id: row.id, clientName: candidate.partyName || row.clientName });
    accepted += 1;
  }

  if (updates.length > 0) {
    await Promise.all(
      updates.map((u) =>
        db.bankStatementTransaction.update({
          where: { id: u.id },
          data: { matchSource: "manual", clientName: u.clientName, applyError: "" },
        }),
      ),
    );
  }
  const updateMap = new Map(updates.map((u) => [u.id, u]));
  const updatedTransactions: BankStatementTransaction[] = transactions.map((row) => {
    const hit = updateMap.get(row.id);
    return hit ? { ...row, matchSource: "manual" as const, clientName: hit.clientName, applyError: "" } : row;
  });

  if (updates.length > 0) revalidateBankStatements(statementId);
  return {
    ok: failed === 0,
    message: failed
      ? `${accepted} accepted, ${failed} could not be matched. Refresh and try again.`
      : `${accepted} ${accepted === 1 ? "suggestion" : "suggestions"} accepted.`,
    transactions: updatedTransactions,
    reconciliation: parseReconciliation(statement.reconciliation) ?? undefined,
    accepted,
    failed,
  };
}

export type BankStatementDeleteResult = { ok: boolean; message: string };

/**
 * Deletes a statement and its rows. Receivables that were created from its unmatched credits (the Bank
 * statement lane) are removed with it. Payments recorded on existing receivables are left alone: the
 * app has no payment-reversal flow, so those stay on the receivable's history.
 */
export async function deleteBankStatement(statementId: string): Promise<BankStatementDeleteResult> {
  const ctx = await requireSessionPermissions();
  guardPermission(DELETE, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can delete a bank statement." };

  const statement = await db.bankStatement.findFirst({
    where: { id: statementId },
    select: "id,tenantId,fileName,status,fileData",
  });
  if (!statement) return { ok: false, message: "Statement not found." };
  const removedFileBytes = statement.fileData ? Math.ceil((statement.fileData.length * 3) / 4) : 0;

  const transactions = await loadStatementTransactions(statementId);
  const createdIds = [...new Set(transactions.map((row) => row.receivableId).filter((id): id is string => Boolean(id)))];
  const keptPayments = transactions.filter((row) => row.paymentId && !row.receivableId).length;

  // Only receivables this feature created, never one that has since been worked on under another source.
  const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
  const owned: string[] = [];
  for (const part of chunk(createdIds, 80)) {
    const found = await db.receivable.findMany({ where: { id: { in: part }, source: "bank_statement" }, select: "id" });
    owned.push(...(found as { id: string }[]).map((item) => item.id));
  }
  for (const part of chunk(owned, 80)) {
    await Promise.all([
      db.receivablePayment.deleteMany({ where: { receivableId: { in: part } } }),
      db.receivableStatusHistory.deleteMany({ where: { receivableId: { in: part } } }),
    ]);
    await db.receivable.deleteMany({ where: { id: { in: part } } });
  }
  // The statement's rows go with it (ON DELETE CASCADE).
  await db.bankStatement.deleteMany({ where: { id: statementId } });
  if (removedFileBytes > 0 && statement.tenantId) {
    await adjustCompanyFileStorageBytes(statement.tenantId, "documentUploadsBytes", -removedFileBytes, -1);
  }

  revalidateBankStatements();
  const extra = keptPayments
    ? ` ${keptPayments} payment(s) recorded on existing receivables were kept.`
    : "";
  return {
    ok: true,
    message: `Deleted ${statement.fileName}${createdIds.length ? ` and ${createdIds.length} receivable(s) it created` : ""}.${extra}`,
  };
}

export type BankStatementApplyResult = { ok: boolean; message: string; applied: number; failed: number };

const clientFromDescription = (description: string) =>
  description.replace(/\s+/g, " ").trim().slice(0, 80) || "Bank credit";

/**
 * Credits that matched no open receivable become already-paid receivables in the Bank statement lane.
 * A whole batch is written with a few bulk inserts instead of several queries per credit.
 */
async function recordLaneCredits(
  rows: BankStatementTransaction[],
  fileName: string,
  userId: string,
  userName: string,
): Promise<BankStatementApplyRowResult[]> {
  const asResult = (row: BankStatementTransaction, ok: boolean, message: string): BankStatementApplyRowResult => ({
    id: row.id, ok, kind: "lane", clientName: row.clientName, amount: Number(row.credit), message,
  });
  if (!rows.length) return [];

  const settings = await loadCollectionsSettings();
  const prefix = settings.referencePrefix || "RCV";
  const existing = await readAllPages((range) =>
    db.receivable.findMany({ select: "referenceNo", orderBy: { id: "asc" }, range }),
  );
  const references = allocateReceivableReferences(
    (existing as { referenceNo: string }[]).map((item) => item.referenceNo),
    rows.length,
    prefix,
  );
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const items = rows.map((row, index) => ({
    row,
    receivableId: crypto.randomUUID(),
    paymentId: crypto.randomUUID(),
    referenceNo: references[index]!,
    amount: round2(Number(row.credit)),
    paidOn: row.txnDate ?? today,
  }));
  const receivableIds = items.map((item) => item.receivableId);
  const note = `Bank statement: ${fileName}`.slice(0, 500);

  try {
    await db.receivable.createMany({
      data: items.map((item) => ({
        id: item.receivableId,
        tenantId: item.row.tenantId,
        referenceNo: item.referenceNo,
        partyType: "company",
        partyId: item.row.partyId,
        partyName: item.row.clientName.trim() || clientFromDescription(item.row.description),
        contactName: "",
        contactEmail: "",
        contactPhone: "",
        description: item.row.description.slice(0, 300),
        projectRef: "",
        workDate: null,
        invoiceDate: item.paidOn,
        dueDate: null,
        taxId: "",
        currency: "PKR",
        amountTotal: item.amount,
        amountPaid: item.amount,
        taxRate: 0,
        taxAmount: 0,
        status: "paid",
        boardPosition: 0,
        createdBy: userId,
        source: "bank_statement",
        notes: note.slice(0, 300),
        tags: "",
        cadence: "once",
        createdAt: now,
        updatedAt: now,
      })),
    });
    try {
      await Promise.all([
        db.receivablePayment.createMany({
          data: items.map((item) => ({
            id: item.paymentId,
            tenantId: item.row.tenantId,
            receivableId: item.receivableId,
            amount: item.amount,
            paidOn: item.paidOn,
            method: "bank_transfer",
            reference: (item.row.reference || item.row.description).slice(0, 120),
            notes: note,
            confirmedBy: userId,
            confirmedAt: now,
            approvalStatus: "approved",
          })),
        }),
        db.receivableStatusHistory.createMany({
          data: items.map((item) => ({
            tenantId: item.row.tenantId,
            receivableId: item.receivableId,
            fromStatus: "",
            toStatus: "paid",
            changedBy: userId,
            changedByName: userName,
            changedAt: now,
            reason: "Created from bank statement credit",
            via: "system",
          })),
        }),
      ]);
      await Promise.all(
        items.map((item) =>
          db.bankStatementTransaction.update({
            where: { id: item.row.id },
            data: { paymentId: item.paymentId, receivableId: item.receivableId, applyError: "" },
          }),
        ),
      );
    } catch (error) {
      // Leave nothing half-made: remove what was just created so a retry starts clean.
      await db.receivablePayment.deleteMany({ where: { receivableId: { in: receivableIds } } }).catch(() => undefined);
      await db.receivableStatusHistory.deleteMany({ where: { receivableId: { in: receivableIds } } }).catch(() => undefined);
      await db.receivable.deleteMany({ where: { id: { in: receivableIds } } }).catch(() => undefined);
      throw error;
    }
    return items.map((item) => asResult(item.row, true, ""));
  } catch (error) {
    const message = (error instanceof Error ? error.message : "Could not create the receivables.").slice(0, 300);
    await Promise.all(rows.map((row) => db.bankStatementTransaction.update({ where: { id: row.id }, data: { applyError: message } }).catch(() => undefined)));
    return rows.map((row) => asResult(row, false, message));
  }
}

export type BankStatementClientResult = { ok: boolean; message: string; transaction?: BankStatementTransaction };

/**
 * Sets the client of a credit, before or after the statement is applied. When the credit already created a
 * receivable in the Bank statement lane, that receivable is renamed to the client too. A credit that was
 * recorded on an existing receivable keeps that receivable's party and cannot be changed here.
 */
export async function setBankStatementCreditClient(
  statementId: string,
  transactionId: string,
  partyId: string,
): Promise<BankStatementClientResult> {
  const ctx = await requireSessionPermissions();
  if (!hasPermission(APPLY, ctx.permissions)) guardPermission(PREPARE, ctx.permissions);

  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,status" });
  if (!statement) return { ok: false, message: "Statement not found." };
  if (statement.status === "applied" && !hasPermission(APPLY, ctx.permissions)) {
    return { ok: false, message: "Only a finance reviewer can change an applied statement." };
  }
  const row = (await loadStatementTransactions(statementId)).find((item) => item.id === transactionId);
  if (!row) return { ok: false, message: "Row not found." };
  if (Number(row.credit) <= 0) return { ok: false, message: "Only money-in rows have a client." };
  if (row.matchedReceivableId) {
    return { ok: false, message: "This credit is recorded on an existing receivable. Change the client on that receivable." };
  }

  const party = await db.party.findFirst({ where: { id: partyId }, select: "id,name,kind" });
  if (!party || !party.name || party.kind === "vendor") return { ok: false, message: "Choose a customer from the list." };

  // Bills belong to one client. Changing the client drops the bill split made for the old one.
  const clearedBills = row.partyId !== party.id && (row.billAllocations?.length ?? 0) > 0;
  if (clearedBills && (row.billAllocations ?? []).some((item) => item.paymentId)) {
    return { ok: false, message: "Some of these bills are already paid, so the client cannot change. There is no payment reversal yet." };
  }
  if (clearedBills) {
    await db.bankStatementAllocation.deleteMany({ where: { transactionId } }).catch(() => undefined);
  }

  if (row.receivableId) {
    const receivable = await db.receivable.findFirst({ where: { id: row.receivableId }, select: "id,source" });
    if (receivable?.source === "bank_statement") {
      await db.receivable.update({
        where: { id: receivable.id },
        data: { partyName: party.name, partyId: party.id, updatedAt: new Date().toISOString() },
      });
    }
  }
  const updated = await db.bankStatementTransaction.update({
    where: { id: transactionId },
    data: { clientName: party.name, partyId: party.id },
  });
  revalidateBankStatements(statementId);
  revalidatePath("/collections/board");
  revalidatePath("/collections/receivables");
  return {
    ok: true,
    message: `Client set to ${party.name}.`,
    transaction: { ...updated, billAllocations: clearedBills ? [] : (row.billAllocations ?? []) },
  };
}

/**
 * Splits a credit across the chosen client's open bills (electricity and monthly rental). The amounts must
 * add up to the whole credit. An empty list clears the split. Applying the statement pays each bill.
 */
export async function setBankStatementCreditBills(
  statementId: string,
  transactionId: string,
  allocations: { receivableId: string; amount: number }[],
): Promise<BankStatementClientResult> {
  const ctx = await requireSessionPermissions();
  if (!hasPermission(APPLY, ctx.permissions)) guardPermission(PREPARE, ctx.permissions);

  const applyAllowed = hasPermission(APPLY, ctx.permissions);
  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,status,fileName" });
  if (!statement) return { ok: false, message: "Statement not found." };
  if (statement.status === "applied" && !applyAllowed) {
    return { ok: false, message: "Only a finance reviewer can change an applied statement." };
  }
  const row = (await loadStatementTransactions(statementId)).find((item) => item.id === transactionId);
  if (!row) return { ok: false, message: "Row not found." };
  if (row.ignored) return { ok: false, message: "This row is skipped." };
  if (Number(row.credit) <= 0) return { ok: false, message: "Only money-in rows can be linked to bills." };
  // Bills already paid stay as they are: they must be kept with the same amount. Only unpaid bills change.
  const paidBills = (row.billAllocations ?? []).filter((item) => item.paymentId);
  const billsPaidSoFar = round2(paidBills.reduce((sum, item) => sum + Number(item.amount), 0));
  if (paidBills.length > 0 && billsPaidSoFar >= round2(Number(row.credit)) - 0.005) {
    return { ok: false, message: "This credit is fully paid on its bills. There is no payment reversal yet." };
  }
  const keptPaid = paidBills.every((paid) =>
    allocations.some((item) => item.receivableId === paid.receivableId && Math.abs(item.amount - Number(paid.amount)) < 0.005),
  );
  if (!keptPaid) return { ok: false, message: "Bills that are already paid cannot be changed. There is no payment reversal yet." };
  const paidTotal = round2(paidBills.reduce((sum, item) => sum + Number(item.amount), 0));
  const newAllocations = allocations.filter((item) => !paidBills.some((paid) => paid.receivableId === item.receivableId));
  if (row.matchedReceivableId) return { ok: false, message: "This credit is matched to a receivable. Clear that match first." };
  // A credit with a payment and no lane receivable was recorded on an existing receivable: not moved here.
  if (row.paymentId && !row.receivableId) {
    return { ok: false, message: "This credit is recorded on an existing receivable. Change it on that receivable." };
  }
  if (row.paymentId && !applyAllowed) return { ok: false, message: "Only a finance reviewer can move a recorded credit." };

  const bills = new Map((await loadOpenBills()).map((bill) => [bill.receivableId, bill]));
  const check = checkBillAllocations({
    credit: round2(Number(row.credit) - paidTotal),
    partyId: row.partyId,
    allocations: newAllocations,
    billsById: bills,
  });
  if (!check.ok) return { ok: false, message: check.message };

  // A credit already in the Bank statement lane: its lane receivable (made only for this credit) is removed,
  // so the payment can move to the bills. Refused when someone else has added payments to that receivable.
  let movedFromLane = false;
  if (row.paymentId && row.receivableId) {
    if (allocations.length === 0) return { ok: false, message: "Choose at least one bill to move this credit to." };
    const lane = await db.receivable.findFirst({ where: { id: row.receivableId }, select: "id,source" });
    if (!lane || lane.source !== "bank_statement") {
      return { ok: false, message: "This credit's receivable was changed. Change it on the Collection Board." };
    }
    const payments = (await db.receivablePayment.findMany({ where: { receivableId: row.receivableId } })) as { amount: number | string }[];
    const laneTotal = round2(payments.reduce((sum, item) => sum + Number(item.amount), 0));
    // The lane holds only what the bills do not cover: the whole credit when no bill is paid yet.
    const laneShare = round2(Number(row.credit) - paidTotal);
    if (payments.length !== 1 || Math.abs(laneTotal - laneShare) > 0.005) {
      return { ok: false, message: "This receivable has other payments. Change it on the Collection Board." };
    }
    movedFromLane = true;
  }

  const now = new Date().toISOString();
  try {
    const unpaidIds = (row.billAllocations ?? []).filter((item) => !item.paymentId).map((item) => item.id);
    if (unpaidIds.length > 0) await db.bankStatementAllocation.deleteMany({ where: { id: { in: unpaidIds } } });
    if (newAllocations.length > 0) {
      await db.bankStatementAllocation.createMany({
        data: newAllocations.map((allocation) => {
          const bill = bills.get(allocation.receivableId)!;
          return {
            id: crypto.randomUUID(),
            tenantId: row.tenantId,
            statementId,
            transactionId,
            receivableId: bill.receivableId,
            billKind: bill.kind,
            referenceNo: bill.referenceNo,
            amount: round2(allocation.amount),
            paymentId: null,
            createdAt: now,
          };
        }),
      });
    }
  } catch {
    return { ok: false, message: "Could not save the bill links. Check that the bill allocation migration is applied." };
  }

  // The split is saved. Now remove the lane receivable and its payment, so the money can go to the bills.
  if (movedFromLane && row.receivableId) {
    await Promise.all([
      db.receivablePayment.deleteMany({ where: { receivableId: row.receivableId } }),
      db.receivableStatusHistory.deleteMany({ where: { receivableId: row.receivableId } }),
    ]);
    await db.receivable.deleteMany({ where: { id: row.receivableId } });
    await db.bankStatementTransaction.update({
      where: { id: transactionId },
      data: { paymentId: null, receivableId: null, applyError: "" },
    });
    if (statement.status === "applied") {
      await db.bankStatement.update({
        where: { id: statementId },
        data: { status: "needs_review", appliedAt: null, updatedAt: new Date().toISOString() },
      });
    }
  }

  // The bills are paid now, so each fully paid bill moves to the Paid column on the board.
  let paidResult: { ok: boolean; message: string } = { ok: true, message: "" };
  if (allocations.length > 0) {
    paidResult = await payCreditBills({ ...row, paymentId: null, receivableId: null }, statement.fileName);
  }

  revalidateBankStatements(statementId);
  const fresh = (await loadStatementTransactions(statementId)).find((item) => item.id === transactionId);
  if (!paidResult.ok) {
    return { ok: false, message: `Bills saved, but not all were paid: ${paidResult.message}`, transaction: fresh };
  }
  return {
    ok: true,
    message: allocations.length
      ? `Saved ${allocations.length} bill(s).${unassignedNote(Number(row.credit), allocations)}${movedFromLane ? " Moved out of the statement lane." : ""}`
      : "Bill links cleared.",
    transaction: fresh,
  };
}

export type BankStatementApplyKind = "payment" | "lane";

export type BankStatementApplyPlan = {
  ok: boolean;
  message: string;
  /** Credits still to record, matched ones first. */
  rows: { id: string; kind: BankStatementApplyKind; clientName: string; amount: number }[];
  /** Rows in the statement, for the "checking rows" step. */
  rowCount: number;
  creditCount: number;
};

export type BankStatementApplyRowResult = {
  id: string;
  ok: boolean;
  kind: BankStatementApplyKind;
  clientName: string;
  amount: number;
  message: string;
};

const APPLY_BATCH_MAX = 30;

/** Step 1 of applying: checks the statement and lists the credits to record, so the screen can show progress. */
export async function prepareBankStatementApply(
  statementId: string,
  options: { acknowledgeFailedChecks?: boolean } = {},
): Promise<BankStatementApplyPlan> {
  const ctx = await requireSessionPermissions();
  guardPermission(APPLY, ctx.permissions);
  const empty = { rows: [], rowCount: 0, creditCount: 0 };

  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,status,reconciliation" });
  if (!statement) return { ok: false, message: "Statement not found.", ...empty };
  if (statement.status === "applied") return { ok: false, message: "This statement is already applied.", ...empty };

  const reconciliation = parseReconciliation(statement.reconciliation);
  if (reconciliation && !reconciliation.pass && !options.acknowledgeFailedChecks) {
    return { ok: false, message: "Some checks failed. Fix the flagged rows, or confirm you want to apply anyway.", ...empty };
  }

  const transactions = await loadStatementTransactions(statementId);
  const eligible = transactions.filter((row) => !row.ignored && Number(row.credit) > 0 && !row.paymentId);
  if (!eligible.length) return { ok: false, message: "No credits to apply.", ...empty };

  const toRow = (row: BankStatementTransaction, kind: BankStatementApplyKind) => ({
    id: row.id,
    kind,
    clientName: row.clientName,
    amount: Number(row.credit),
  });
  return {
    ok: true,
    message: "",
    rows: [
      ...eligible.filter((row) => row.matchedReceivableId || row.billAllocations?.length).map((row) => toRow(row, "payment")),
      ...eligible.filter((row) => !row.matchedReceivableId && !row.billAllocations?.length).map((row) => toRow(row, "lane")),
    ],
    rowCount: transactions.length,
    creditCount: transactions.filter((row) => !row.ignored && Number(row.credit) > 0).length,
  };
}

/**
 * Step 2: records a batch of credits. Matched credits become approved payments through the normal
 * mark-paid path; the rest become paid receivables in the Bank statement lane, written in bulk. A row that
 * already has a payment is skipped, so a retry or a second tab cannot record it twice.
 */
export async function applyBankStatementBatch(
  statementId: string,
  rowIds: string[],
): Promise<{ ok: boolean; message: string; results: BankStatementApplyRowResult[] }> {
  const ctx = await requireSessionPermissions();
  guardPermission(APPLY, ctx.permissions);
  const ids = [...new Set(rowIds)].slice(0, APPLY_BATCH_MAX);
  if (!ids.length) return { ok: true, message: "", results: [] };

  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,fileName,status" });
  if (!statement) return { ok: false, message: "Statement not found.", results: [] };
  if (statement.status === "applied") return { ok: false, message: "This statement is already applied.", results: [] };

  // Only the rows asked for, not the whole statement.
  const rows = await db.bankStatementTransaction.findMany({ where: { statementId, id: { in: ids } } });
  const todo = rows.filter((row) => !row.ignored && Number(row.credit) > 0 && !row.paymentId);
  const today = new Date().toISOString().slice(0, 10);
  const results: BankStatementApplyRowResult[] = [];

  // Credits split across bills are paid bill by bill. A failed bill leaves the rest for a retry.
  const allocations = (await loadBillAllocationsForRows(statementId, todo.map((row) => row.id)));
  const billRows = todo.filter((row) => allocations.some((allocation) => allocation.transactionId === row.id));
  for (const row of billRows) {
    const base = { id: row.id, kind: "payment" as const, clientName: row.clientName, amount: Number(row.credit) };
    const paid = await payCreditBills(row, statement.fileName);
    if (!paid.ok) {
      results.push({ ...base, ok: false, message: paid.message });
      continue;
    }
    // Whatever the bills do not cover goes to the Bank statement lane, the same as an unmatched credit.
    const assigned = allocations.filter((item) => item.transactionId === row.id).reduce((sum, item) => sum + Number(item.amount), 0);
    const unassigned = round2(Number(row.credit) - assigned);
    if (unassigned <= 0.005) {
      results.push({ ...base, ok: true, message: "" });
      continue;
    }
    const [lane] = await recordLaneCredits(
      [{ ...row, credit: unassigned, paymentId: null, receivableId: null }],
      statement.fileName,
      ctx.user.id,
      ctx.user.name,
    );
    results.push({ ...base, ok: lane?.ok ?? false, message: lane?.message ?? "Could not record the rest of the credit." });
  }
  const billRowIds = new Set(billRows.map((row) => row.id));
  const others = todo.filter((row) => !billRowIds.has(row.id));

  for (const row of others.filter((item) => item.matchedReceivableId)) {
    const base = { id: row.id, kind: "payment" as const, clientName: row.clientName, amount: Number(row.credit) };
    const result = await transitionReceivable({
      id: row.matchedReceivableId!,
      to: "paid",
      via: "api",
      payment: {
        amount: Number(row.credit),
        paidOn: row.txnDate ?? today,
        method: "bank_transfer",
        reference: (row.reference || row.description).slice(0, 120),
        notes: `Bank statement: ${statement.fileName}`.slice(0, 500),
        skipThanks: true,
      },
    });
    if (result.ok && result.paymentId) {
      await db.bankStatementTransaction.update({ where: { id: row.id }, data: { paymentId: result.paymentId, applyError: "" } });
      results.push({ ...base, ok: true, message: "" });
    } else {
      await db.bankStatementTransaction.update({ where: { id: row.id }, data: { applyError: result.message.slice(0, 300) } });
      results.push({ ...base, ok: false, message: result.message });
    }
  }

  results.push(...(await recordLaneCredits(others.filter((item) => !item.matchedReceivableId), statement.fileName, ctx.user.id, ctx.user.name)));
  return { ok: true, message: "", results };
}

/**
 * Records a credit's bill split: pays each bill that is not yet paid through the normal mark-paid path.
 * A failed bill leaves the rest unpaid, so a later apply or retry picks them up.
 */
async function payCreditBills(row: BankStatementTransaction, fileName: string): Promise<{ ok: boolean; message: string }> {
  const today = new Date().toISOString().slice(0, 10);
  const paidOn = row.txnDate ?? today;
  const allocations = await loadBillAllocationsOf(row.id);
  let failure = "";
  for (const allocation of allocations.filter((item) => !item.paymentId)) {
    const result = await transitionReceivable({
      id: allocation.receivableId,
      to: "paid",
      via: "api",
      payment: {
        amount: Number(allocation.amount),
        paidOn,
        method: "bank_transfer",
        reference: (row.reference || row.description).slice(0, 120),
        notes: `Bank statement: ${fileName}`.slice(0, 500),
        skipThanks: true,
      },
    });
    if (result.ok && result.paymentId) {
      await db.bankStatementAllocation.update({ where: { id: allocation.id }, data: { paymentId: result.paymentId } });
    } else {
      failure = result.message;
      break;
    }
  }
  const after = await loadBillAllocationsOf(row.id);
  if (after.some((item) => !item.paymentId)) {
    const message = failure || "Some bills are not recorded yet.";
    await db.bankStatementTransaction.update({ where: { id: row.id }, data: { applyError: message.slice(0, 300) } });
    return { ok: false, message };
  }
  // The credit counts as recorded only when every rupee is assigned. A partial split waits for the rest.
  const assigned = round2(after.reduce((sum, item) => sum + Number(item.amount), 0));
  const fullyAssigned = after.length > 0 && Math.abs(assigned - round2(Number(row.credit))) < 0.005;
  const lastPaymentId = after.map((item) => item.paymentId).filter(Boolean).pop() ?? null;
  await db.bankStatementTransaction.update({
    where: { id: row.id },
    data: { ...(fullyAssigned ? { paymentId: lastPaymentId } : {}), applyError: "" },
  });
  return { ok: true, message: "" };
}

/** " Rs X not assigned yet." when the bills do not cover the whole credit, otherwise " Fully assigned." */
function unassignedNote(credit: number, allocations: { amount: number }[]) {
  const unassigned = round2(credit - allocations.reduce((sum, item) => sum + item.amount, 0));
  if (unassigned <= 0.005) return " Fully assigned.";
  const money = unassigned.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return ` Rs ${money} not assigned yet.`;
}

async function loadBillAllocationsOf(transactionId: string) {
  return db.bankStatementAllocation.findMany({ where: { transactionId }, orderBy: { id: "asc" } }).catch(() => []) as Promise<
    { id: string; transactionId: string; receivableId: string; amount: number | string; paymentId: string | null }[]
  >;
}

async function loadBillAllocationsForRows(statementId: string, transactionIds: string[]) {
  if (transactionIds.length === 0) return [];
  const rows = await db.bankStatementAllocation
    .findMany({ where: { statementId, transactionId: { in: transactionIds } }, orderBy: { id: "asc" } })
    .catch(() => []);
  return rows as { id: string; transactionId: string; receivableId: string; amount: number | string; paymentId: string | null }[];
}

/** Step 3: marks the statement applied when every credit is recorded, and refreshes Overview and Board. */
export async function finishBankStatementApply(statementId: string): Promise<BankStatementApplyResult> {
  const ctx = await requireSessionPermissions();
  guardPermission(APPLY, ctx.permissions);

  const statement = await db.bankStatement.findFirst({ where: { id: statementId }, select: "id,status" });
  if (!statement) return { ok: false, message: "Statement not found.", applied: 0, failed: 0 };

  const transactions = await loadStatementTransactions(statementId);
  const credits = transactions.filter((row) => !row.ignored && Number(row.credit) > 0);
  const applied = credits.filter((row) => row.paymentId).length;
  const failed = credits.length - applied;

  if (failed === 0 && statement.status !== "applied") {
    await db.bankStatement.update({
      where: { id: statementId },
      data: { status: "applied", appliedAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    });
  }
  revalidateBankStatements(statementId);
  return {
    ok: failed === 0,
    message: failed === 0 ? `${applied} credit(s) recorded.` : `${applied} recorded, ${failed} need attention.`,
    applied,
    failed,
  };
}

async function prepareDebitReceivablesCore(
  tenantId: string,
  user: { id: string; name: string },
  transactionIds: string[],
): Promise<{ ok: boolean; message: string; receivableIds?: string[]; statementId?: string }> {
  if (transactionIds.length === 0) return { ok: true, message: "No paid-out rows selected.", receivableIds: [] };

  const rows = (await db.bankStatementTransaction.findMany({
    where: { id: { in: transactionIds }, tenantId },
    select: "id,tenantId,statementId,txnDate,description,clientName,partyId,debit,credit,receivableId",
  })) as Array<{
    id: string; tenantId: string; statementId: string; txnDate: string | null; description: string; clientName: string;
    partyId: string | null; debit: number | string; credit: number | string; receivableId: string | null;
  }>;
  const debits = rows.filter((row) => Number(row.debit) > 0 && !(Number(row.credit) > 0));
  const existingIds = debits.filter((row) => row.receivableId).map((row) => row.receivableId as string);
  const fresh = debits.filter((row) => !row.receivableId);
  if (fresh.length === 0) return { ok: true, message: "Paid-out rows ready.", receivableIds: existingIds };

  const [settings, existing] = await Promise.all([
    loadCollectionsSettings(),
    readAllPages((range) => db.receivable.findMany({ select: "referenceNo", orderBy: { id: "asc" }, range })),
  ]);
  const prefix = settings.referencePrefix || "RCV";
  const references = allocateReceivableReferences(
    (existing as { referenceNo: string }[]).map((item) => item.referenceNo),
    fresh.length,
    prefix,
  );
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const items = fresh.map((row, index) => ({
    row,
    receivableId: crypto.randomUUID(),
    referenceNo: references[index]!,
    amount: round2(Number(row.debit)),
    paidOn: row.txnDate ?? today,
  }));
  const note = "Bank statement debit (paid out)".slice(0, 500);

  try {
    await db.receivable.createMany({
      data: items.map((item) => ({
        id: item.receivableId,
        tenantId: item.row.tenantId,
        referenceNo: item.referenceNo,
        partyType: "company",
        partyId: item.row.partyId,
        partyName: item.row.clientName.trim() || (item.row.description.replace(/\s+/g, " ").trim().slice(0, 80) || "Bank debit"),
        contactName: "",
        contactEmail: "",
        contactPhone: "",
        description: item.row.description.slice(0, 300),
        projectRef: "",
        workDate: null,
        invoiceDate: item.paidOn,
        dueDate: null,
        taxId: "",
        currency: "PKR",
        amountTotal: item.amount,
        amountPaid: item.amount,
        taxRate: 0,
        taxAmount: 0,
        status: "paid",
        boardPosition: 0,
        createdBy: user.id,
        source: "bank_statement_debit",
        notes: note,
        tags: "",
        cadence: "once",
        createdAt: now,
        updatedAt: now,
      })),
    });
    await db.receivableStatusHistory.createMany({
      data: items.map((item) => ({
        tenantId: item.row.tenantId,
        receivableId: item.receivableId,
        fromStatus: "",
        toStatus: "paid",
        changedBy: user.id,
        changedByName: user.name,
        changedAt: now,
        reason: "Created from bank statement debit",
        via: "system",
      })),
    });
    await Promise.all(items.map((item) => db.bankStatementTransaction.update({ where: { id: item.row.id }, data: { receivableId: item.receivableId } })));
  } catch {
    return { ok: false, message: "Could not record the paid-out rows. Please try again." };
  }
  return {
    ok: true,
    message: `${items.length} paid-out row(s) recorded.`,
    receivableIds: [...existingIds, ...items.map((item) => item.receivableId)],
    statementId: fresh[0]!.statementId,
  };
}

/**
 * Debit (paid out) rows get a receivable so they can sit on the board in the "Bank statement debit" column.
 * A row that already has one is reused, so moving it again does not create a duplicate.
 */
export async function prepareDebitReceivables(
  transactionIds: string[],
): Promise<{ ok: boolean; message: string; receivableIds?: string[] }> {
  const ctx = await requireSessionPermissions();
  guardPermission(APPLY, ctx.permissions);
  const tenantId = await requireTenantId("BankStatement");
  const prepared = await prepareDebitReceivablesCore(tenantId, ctx.user, transactionIds);
  if (prepared.ok && prepared.statementId) revalidateBankStatements(prepared.statementId);
  return { ok: prepared.ok, message: prepared.message, receivableIds: prepared.receivableIds };
}

/**
 * Single-roundtrip action for moving selected bank statement credits and debits onto the Collection Board.
 */
export async function moveBankStatementRowsToBoard(
  creditReceivableIds: string[],
  debitTransactionIds: string[],
): Promise<{ ok: boolean; message: string; moved?: number; skipped?: number }> {
  const ctx = await requireSessionPermissions();
  guardPermission(APPLY, ctx.permissions);
  const tenantId = await requireTenantId("BankStatement");
  let debitReceivableIds: string[] = [];
  if (debitTransactionIds.length > 0) {
    const prepared = await prepareDebitReceivablesCore(tenantId, ctx.user, debitTransactionIds);
    if (!prepared.ok) return { ok: false, message: prepared.message };
    debitReceivableIds = prepared.receivableIds ?? [];
  }
  return moveReceivablesToBankStatementsColumn(creditReceivableIds, debitReceivableIds);
}
