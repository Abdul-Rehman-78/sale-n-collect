import type { NavGroupData, NavItemData } from "@/lib/nav-types";
import { canViewPath } from "./routes";
import type { ResolvedPermissions } from "./require";

function isNavItemAllowed(item: NavItemData, resolved: ResolvedPermissions): boolean {
  if (!item.href) return true;
  return canViewPath(item.href, resolved);
}

function filterNavItem(item: NavItemData, resolved: ResolvedPermissions): NavItemData | null {
  if (item.children?.length) {
    const children = item.children
      .map((child) => filterNavItem(child, resolved))
      .filter((child): child is NavItemData => child !== null);
    if (children.length === 0) return null;
    return { ...item, children };
  }
  return isNavItemAllowed(item, resolved) ? item : null;
}

/**
 * Filters sidebar nav groups to items the user may view.
 * Profile and other allowlisted routes are not in NAV_GROUPS.
 */
export function filterNavGroupsForPermissions(
  groups: NavGroupData[],
  resolved: ResolvedPermissions,
): NavGroupData[] {
  if (resolved.isSuperadminBypass) return groups;

  return groups
    .map((group) => ({
      ...group,
      items: group.items
        .map((item) => filterNavItem(item, resolved))
        .filter((item): item is NavItemData => item !== null),
    }))
    .filter((group) => group.items.length > 0);
}

/** Alias used in layout integration docs. */
export const filterNavGroupsByPermissions = filterNavGroupsForPermissions;

export function hasAnyViewPermission(resolved: ResolvedPermissions): boolean {
  if (resolved.isSuperadminBypass) return true;
  return resolved.keys.size > 0;
}
