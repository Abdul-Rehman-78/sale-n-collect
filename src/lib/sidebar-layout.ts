import type { NavGroupData } from "@/lib/nav-types";

/**
 * A user's custom sidebar order. Ids are the nav item ids (route hrefs or
 * accordion group ids). Anything not listed keeps its default place, after
 * the listed items, so new menu entries still show up for existing users.
 */
export type SidebarLayout = {
  order?: string[];
  children?: Record<string, string[]>;
};

export const SIDEBAR_LAYOUT_SETTING_PREFIX = "sidebar_layout:";

const MAX_IDS = 300;
const MAX_ID_LENGTH = 200;

export function sidebarLayoutSettingKey(userId: string): string {
  return `${SIDEBAR_LAYOUT_SETTING_PREFIX}${userId}`;
}

function cleanIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || entry.length === 0 || entry.length > MAX_ID_LENGTH) continue;
    if (out.includes(entry)) continue;
    out.push(entry);
    if (out.length >= MAX_IDS) break;
  }
  return out;
}

/** Keep only well-formed ids from untrusted input (client or stored JSON). */
export function sanitizeSidebarLayout(value: unknown): SidebarLayout {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const layout: SidebarLayout = {};

  const order = cleanIds(record.order);
  if (order) layout.order = order;

  if (record.children && typeof record.children === "object" && !Array.isArray(record.children)) {
    const children: Record<string, string[]> = {};
    for (const [parentId, ids] of Object.entries(record.children as Record<string, unknown>)) {
      if (parentId.length === 0 || parentId.length > MAX_ID_LENGTH) continue;
      const cleaned = cleanIds(ids);
      if (cleaned) children[parentId] = cleaned;
    }
    if (Object.keys(children).length > 0) layout.children = children;
  }

  return layout;
}

export function parseSidebarLayout(raw: string | null | undefined): SidebarLayout {
  if (!raw) return {};
  try {
    return sanitizeSidebarLayout(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function isEmptySidebarLayout(layout: SidebarLayout): boolean {
  return !layout.order?.length && !layout.children;
}

/** Put items in the saved id order; items the saved order does not mention follow in their default order. */
export function orderByLayout<T extends { id: string }>(items: T[], savedIds: string[] | undefined): T[] {
  if (!savedIds?.length) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const picked: T[] = [];
  const used = new Set<string>();
  for (const id of savedIds) {
    const item = byId.get(id);
    if (item && !used.has(id)) {
      picked.push(item);
      used.add(id);
    }
  }
  for (const item of items) {
    if (!used.has(item.id)) picked.push(item);
  }
  return picked;
}

/** Apply a saved layout to nav groups. Returns the input unchanged when there is no layout. */
export function applySidebarLayout(groups: NavGroupData[], layout: SidebarLayout | null | undefined): NavGroupData[] {
  if (!layout || isEmptySidebarLayout(layout)) return groups;
  return groups.map((group) => ({
    ...group,
    items: orderByLayout(group.items, layout.order).map((item) => {
      if (!item.children?.length || !layout.children?.[item.id]) return item;
      return { ...item, children: orderByLayout(item.children, layout.children[item.id]) };
    }),
  }));
}

/** Move `fromId` to just before or after `targetId`. Returns a new array; unknown ids leave it unchanged. */
export function moveId(ids: string[], fromId: string, targetId: string, placeAfter: boolean): string[] {
  if (fromId === targetId) return ids;
  if (!ids.includes(fromId) || !ids.includes(targetId)) return ids;
  const next = ids.filter((id) => id !== fromId);
  let index = next.indexOf(targetId);
  if (placeAfter) index += 1;
  next.splice(index, 0, fromId);
  return next;
}
