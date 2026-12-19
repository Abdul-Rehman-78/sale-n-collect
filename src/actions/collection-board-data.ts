"use server";

import { listReceivables, type ReceivableListRow } from "@/actions/collections";
import { meterCpu } from "@/lib/cpu-meter";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";

const BOARD_LIST = { includeSparklines: false, includeTotals: false, includeMeta: false, includeSentStatus: true, fresh: true } as const;

/**
 * The board's rows again, without re-rendering the page and layout around them. The board calls this a few
 * seconds after a burst of moves instead of `router.refresh()`, so derived fields (invoice sent, invoices) catch up.
 */
export async function refreshBoardRows(): Promise<{ rows: ReceivableListRow[]; hiddenPaidCount: number }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.board.view" as PermissionKey, ctx.permissions);
  return meterCpu("action:collections.refreshBoardRows", async () => {
    const { rows, hiddenPaidCount } = await listReceivables({}, { ...BOARD_LIST, board: "recent" });
    return { rows, hiddenPaidCount: hiddenPaidCount ?? 0 };
  });
}

/** Paid receivables older than the board's paid window, loaded when the user asks for them in the Paid column. */
export async function loadOlderPaidBoardRows(): Promise<{ rows: ReceivableListRow[] }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.board.view" as PermissionKey, ctx.permissions);
  return meterCpu("action:collections.loadOlderPaidBoardRows", async () => {
    const { rows } = await listReceivables({}, { ...BOARD_LIST, board: "older" });
    return { rows };
  });
}
