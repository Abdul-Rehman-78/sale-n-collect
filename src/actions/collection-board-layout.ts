"use server";

import { revalidatePath } from "next/cache";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { BANK_PAID_STAGE, BOARD_BANK_STATEMENT_COLUMN, BOARD_DEFAULT_LABELS, BOARD_RECURRING_COLUMN, isBankCredit, isBankSourced, isInvoicesSentColumn, isRecurringSourced } from "@/lib/collections/board";
import {
  BOARD_LAYOUT_SETTING_KEY,
  boardLayoutProblem,
  newCustomColumnKey,
  isCustomColumnKey,
  parseBoardLayout,
  sanitizeBoardLayout,
  type BoardLayout,
} from "@/lib/collections/board-layout";
import { clearBillingReceivableMonthly } from "@/lib/collections/whatsapp-billing/service";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

const KEY = BOARD_LAYOUT_SETTING_KEY;

export async function loadBoardLayout(): Promise<BoardLayout> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.board.view" as PermissionKey, ctx.permissions);
  return parseBoardLayout(await getAppSetting(KEY), BOARD_DEFAULT_LABELS);
}

export async function saveBoardLayout(
  input: BoardLayout,
): Promise<{ ok: boolean; message: string; layout?: BoardLayout }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can change the board columns." };
  const layout = sanitizeBoardLayout(input, BOARD_DEFAULT_LABELS);
  const problem = boardLayoutProblem(layout);
  if (problem) return { ok: false, message: problem };
  await setAppSetting(KEY, JSON.stringify(layout));
  revalidatePath("/collections/board");
  return { ok: true, message: "Board columns saved.", layout };
}

const MISSING_COLUMN = "Custom columns need a database update. Apply the latest migration, then try again.";

/** Puts a receivable in a custom board column, or back in the column of its status (stage null). Status never changes. */
export async function setReceivableBoardStage(
  id: string,
  stage: string | null,
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requireSessionPermissions();
    guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);
    const tenantId = await requireTenantId("Collections");
    if (stage !== null && stage !== BANK_PAID_STAGE && stage !== BOARD_RECURRING_COLUMN) {
      const layout = parseBoardLayout(await getAppSetting(KEY), BOARD_DEFAULT_LABELS);
      const target = layout.columns.find((column) => column.key === stage);
      if (!isCustomColumnKey(stage) || !target) {
        return { ok: false, message: "That column no longer exists." };
      }
      if (isInvoicesSentColumn(target)) {
        return { ok: false, message: "Invoices Sent fills in automatically once an invoice is sent." };
      }
    }
    const row = await db.receivable.findFirst({ where: { tenantId, id, deletedAt: null }, select: "id,status,cadence,source" });
    if (!row) return { ok: false, message: "Receivable was not found." };
    if (stage === BANK_PAID_STAGE && !isBankCredit({ source: row.source })) {
      return { ok: false, message: "Only bank credits can be placed in Paid this way." };
    }
    if (stage === BOARD_RECURRING_COLUMN && !isRecurringSourced({ source: row.source })) {
      return { ok: false, message: "Only invoices generated from Recurring Invoicing belong in this column." };
    }
    if (stage !== null && row.status === "written_off") return { ok: false, message: "A written-off receivable has no board column." };
    // Bank credits are paid when matched, so they may move into a custom column; other paid receivables stay in Paid.
    if (stage !== null && row.status === "paid" && !isBankSourced({ source: row.source })) return { ok: false, message: "A paid receivable stays in Paid." };
    await db.receivable.update({ where: { id }, data: { boardStage: stage, updatedAt: nowIso() } });
    if (stage !== null && row.cadence === "monthly") await clearBillingReceivableMonthly(tenantId, id);
    // The board patches the moved card itself, so the board page is not re-rendered here.
    revalidatePath("/collections/whatsapp");
    return { ok: true, message: stage === null ? "Moved back to its stage." : "Moved." };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (/boardStage|42703|PGRST204/i.test(text)) return { ok: false, message: MISSING_COLUMN };
    return { ok: false, message: "Could not update this receivable. Please try again." };
  }
}

/** The column that holds bank credits moved from a statement. */
const BANK_STATEMENTS_COLUMN_LABEL = "Bank statement credit";
const LEGACY_BANK_COLUMN_LABEL = "Bank statements";
/** The column that holds paid-out (debit) rows. Created only when debit rows are moved. */
const BANK_DEBIT_COLUMN_LABEL = "Bank statement debit";

/**
 * Finds the board column with this name (or one of its older names), or creates it. An older name is renamed.
 * The built-in bank lane stays off the board.
 */
async function ensureBoardColumn(
  label: string,
  aliases: string[],
  role: string,
): Promise<{ ok: true; key: string } | { ok: false; message: string }> {
  const layout = parseBoardLayout(await getAppSetting(KEY), BOARD_DEFAULT_LABELS);
  const names = new Set([label, ...aliases].map((name) => name.trim().toLowerCase()));
  const isMatch = (value: string) => names.has(value.trim().toLowerCase());
  const existing = layout.columns.find((item) => isMatch(item.label));
  if (!existing && role === "staff") return { ok: false, message: "Only an admin can add a board column." };
  const columns = layout.columns.map((item) =>
    item.key === BOARD_BANK_STATEMENT_COLUMN
      ? { ...item, hidden: true }
      : isMatch(item.label)
        ? { ...item, label, hidden: false }
        : item,
  );
  const withColumn = existing ? columns : [...columns, { key: newCustomColumnKey(), label, hidden: false }];
  // Keep the columns the company deleted, so a move does not bring them back.
  const next = sanitizeBoardLayout({ columns: withColumn, removedBuiltIns: layout.removedBuiltIns }, BOARD_DEFAULT_LABELS);
  const problem = boardLayoutProblem(next);
  if (problem) return { ok: false, message: problem };
  await setAppSetting(KEY, JSON.stringify(next));
  const column = next.columns.find((item) => item.label.trim().toLowerCase() === label.trim().toLowerCase());
  if (!column) return { ok: false, message: `Could not create the ${label} column.` };
  return { ok: true, key: column.key };
}

/**
 * Moves receivables into the board. Credits go to "Bank statement credit", paid-out (debit) receivables go to
 * "Bank statement debit". Each column is created the first time it is needed, and only when rows for it are moved.
 */
export async function moveReceivablesToBankStatementsColumn(
  receivableIds: string[],
  debitReceivableIds: string[] = [],
): Promise<{ ok: boolean; message: string; moved?: number; skipped?: number }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.receivables.view" as PermissionKey, ctx.permissions);
  const total = receivableIds.length + debitReceivableIds.length;
  if (total === 0) return { ok: false, message: "No receivable could be moved." };

  const groups: Array<{ ids: string[]; label: string; aliases: string[] }> = [
    { ids: receivableIds, label: BANK_STATEMENTS_COLUMN_LABEL, aliases: [LEGACY_BANK_COLUMN_LABEL] },
    { ids: debitReceivableIds, label: BANK_DEBIT_COLUMN_LABEL, aliases: [] },
  ];
  const allIds = [...new Set([...receivableIds, ...debitReceivableIds])];
  const tenantId = await requireTenantId("Collections");
  const rows = (await db.receivable.findMany({
    where: { tenantId, id: { in: allIds }, deletedAt: null },
    select: "id,status,cadence,source",
  })) as Array<{ id: string; status: string; cadence: string; source: string }>;
  const byId = new Map(rows.map((row) => [row.id, row]));

  let moved = 0;
  let firstFailure: string | null = null;
  let touchedMonthly = false;
  const now = nowIso();

  for (const group of groups) {
    if (group.ids.length === 0) continue;
    const column = await ensureBoardColumn(group.label, group.aliases, ctx.user.role);
    if (!column.ok) return { ok: false, message: column.message };
    const eligibleIds: string[] = [];
    const monthlyIds: string[] = [];
    for (const id of group.ids) {
      const row = byId.get(id);
      if (!row) {
        firstFailure ??= "Receivable was not found.";
        continue;
      }
      if (row.status === "written_off") {
        firstFailure ??= "A written-off receivable has no board column.";
        continue;
      }
      if (row.status === "paid" && !isBankSourced({ source: row.source })) {
        firstFailure ??= "A paid receivable stays in Paid.";
        continue;
      }
      eligibleIds.push(id);
      if (row.cadence === "monthly") monthlyIds.push(id);
    }
    if (eligibleIds.length > 0) {
      await db.receivable.updateMany({
        where: { tenantId, id: { in: eligibleIds } },
        data: { boardStage: column.key, updatedAt: now },
      });
      if (monthlyIds.length > 0) {
        touchedMonthly = true;
        await Promise.all(monthlyIds.map((id) => clearBillingReceivableMonthly(tenantId, id)));
      }
      moved += eligibleIds.length;
    }
  }
  if (moved > 0) {
    revalidatePath("/collections/board");
    if (touchedMonthly) revalidatePath("/collections/whatsapp");
  }
  if (moved === 0) {
    return { ok: false, message: firstFailure ?? "No receivable could be moved.", moved, skipped: total };
  }
  return {
    ok: true,
    message: `Moved ${moved} to the board.${firstFailure ? ` ${total - moved} could not be moved: ${firstFailure}` : ""}`,
    moved,
    skipped: total - moved,
  };
}
