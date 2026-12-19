import type { RecurringDeliveryLog } from "@/types/database";

/**
 * One send of one invoice goes out on up to two channels at the same moment. Those rows are shown as one line:
 * same run, same trigger, same attempt, same minute. A page boundary can never split a group because the grouping
 * runs over every loaded row.
 */
export type DeliveryGroup = { key: string; first: RecurringDeliveryLog; rows: RecurringDeliveryLog[] };

export function groupDeliveries(rows: readonly RecurringDeliveryLog[]): DeliveryGroup[] {
  const groups = new Map<string, DeliveryGroup>();
  for (const row of rows) {
    const key = [row.runId, row.trigger, row.attempt ?? "-", row.createdAt.slice(0, 16)].join("|");
    const existing = groups.get(key);
    if (existing) existing.rows.push(row);
    else groups.set(key, { key, first: row, rows: [row] });
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => (a.channel === b.channel ? 0 : a.channel === "email" ? -1 : 1));
  }
  return [...groups.values()];
}

