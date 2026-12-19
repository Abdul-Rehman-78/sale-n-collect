import "server-only";

import { BOARD_DEFAULT_LABELS } from "@/lib/collections/board";
import { BOARD_LAYOUT_SETTING_KEY, parseBoardLayout, type BoardLayout } from "@/lib/collections/board-layout";
import { COLLECTIONS_SETTINGS_KEY, parseRequireReasonOnBackwardMove } from "@/lib/collections/settings";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";

/**
 * The two settings the board page needs, in one database read instead of one each (the board layout and
 * the "reason on backward move" rule). The caller has already checked the board view permission.
 */
export async function loadBoardPageSettings(): Promise<{ layout: BoardLayout; requireReasonOnBackward: boolean }> {
  const tenantId = await requireTenantId("AppSetting");
  const rows = (await db.appSetting.findMany({
    where: { tenantId, key: { in: [BOARD_LAYOUT_SETTING_KEY, COLLECTIONS_SETTINGS_KEY] } },
    select: "key,value",
  })) as Array<{ key: string; value: string | null }>;
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  return {
    layout: parseBoardLayout(byKey.get(BOARD_LAYOUT_SETTING_KEY), BOARD_DEFAULT_LABELS),
    requireReasonOnBackward: parseRequireReasonOnBackwardMove(byKey.get(COLLECTIONS_SETTINGS_KEY)),
  };
}
