"use server";

import {
  buildDeliveryQuery,
  DELIVERY_PAGE_SIZE,
  type DeliveryFilters,
  type DeliveryQuery,
} from "@/lib/collections/recurring/delivery-filters";
import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import type { RecurringDeliveryLog } from "@/types/database";

export type RecurringDeliveryPage = {
  rows: RecurringDeliveryLog[];
  /** Full matching row set when small enough for instant client-side search; omitted for very large histories. */
  allRows?: RecurringDeliveryLog[];
  /** Rows matching the filters across all pages. */
  total: number;
  /** Rows matching the filters per status, for the summary chips. */
  counts: { sent: number; failed: number; skipped: number };
  offset: number;
};

const CLIENT_SEARCH_CAP = 1000;
const EMPTY: RecurringDeliveryPage = { rows: [], total: 0, counts: { sent: 0, failed: 0, skipped: 0 }, offset: 0 };

/** One page of recurring delivery attempts, newest first, for the Delivery history tab. */
export async function listRecurringDeliveries(
  input: DeliveryFilters & { offset?: number } = {},
): Promise<RecurringDeliveryPage> {
  return meterCpu("action:collections-recurring.deliveries", async () => {
    const ctx = await requireSessionPermissions();
    guardPermission("collections.recurring.view" as PermissionKey, ctx.permissions);
    const tenantId = await requireTenantId("RecurringDeliveryLog");

    const offset = Math.max(0, Math.trunc(input.offset ?? 0) || 0);
    const query = buildDeliveryQuery(input);
    const scoped: DeliveryQuery["where"] = { ...query.where, tenantId };
    // Status counts follow every filter except the status filter itself, so the chips still show what each status would give.
    const withoutStatus: DeliveryQuery["where"] = { ...scoped };
    delete withoutStatus.status;
    const wantClientRows = offset === 0 && !(input.search ?? "").trim();
    const fetchLimit = wantClientRows ? CLIENT_SEARCH_CAP : DELIVERY_PAGE_SIZE;

    try {
      const [fetched, total, sent, failed, skipped] = await Promise.all([
        db.recurringDeliveryLog.findMany({
          where: scoped,
          search: query.search,
          orderBy: { createdAt: "desc" },
          range: { from: offset, to: offset + fetchLimit - 1 },
        }),
        db.recurringDeliveryLog.count({ where: scoped, search: query.search }),
        db.recurringDeliveryLog.count({ where: { ...withoutStatus, status: "sent" }, search: query.search }),
        db.recurringDeliveryLog.count({ where: { ...withoutStatus, status: "failed" }, search: query.search }),
        db.recurringDeliveryLog.count({ where: { ...withoutStatus, status: "skipped" }, search: query.search }),
      ]);
      const allRows = wantClientRows && total <= CLIENT_SEARCH_CAP ? fetched : undefined;
      const rows = allRows ? allRows.slice(0, DELIVERY_PAGE_SIZE) : fetched.slice(0, DELIVERY_PAGE_SIZE);
      return { rows, ...(allRows ? { allRows } : {}), total, counts: { sent, failed, skipped }, offset };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error ?? "");
      // Before the migration is applied the table is missing; show an empty tab, not an error page.
      if (/RecurringDeliveryLog/i.test(text) && /PGRST205|42P01|schema cache|does not exist/i.test(text)) return EMPTY;
      throw error;
    }
  });
}
