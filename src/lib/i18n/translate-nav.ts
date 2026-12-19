import type { NavGroupData, NavItemData } from "@/lib/nav-types";
import { navGroupKey, navItemKey } from "@/lib/i18n/nav-messages";
import { isEnglishOnlyErpRoute } from "@/lib/i18n/english-only-routes";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { TFunction } from "@/lib/i18n/types";

function resolveTitle(key: string, fallback: string, t: TFunction): string {
  const value = t(key as MessageKey);
  return value === key ? fallback : value;
}

function translateItem(item: NavItemData, t: TFunction): NavItemData {
  let title = item.title;
  if (item.href != null && isEnglishOnlyErpRoute(item.href) && !item.href.startsWith("/collections")) {
    title = item.title;
  } else if (item.href != null) {
    title = resolveTitle(navItemKey(item.href), item.title, t);
  } else if (item.children?.length) {
    title = resolveTitle(navGroupKey(item.id), item.title, t);
  }

  const children = item.children?.map((child) => translateItem(child, t));

  return { ...item, title, children };
}

export function translateNavGroups(groups: NavGroupData[], t: TFunction): NavGroupData[] {
  return groups.map((group) => ({
    ...group,
    items: group.items.map((item) => translateItem(item, t)),
  }));
}
