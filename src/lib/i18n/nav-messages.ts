import { DOCUMENT_META, NAV_GROUPS } from "@/lib/nav";
import type { Messages } from "@/lib/i18n/types";

export function buildNavMessages(): Messages {
  const m: Messages = {};

  m["nav.item./"] = "Dashboard";
  m["nav.item./ai"] = "Insights";
  m["nav.item./email/inbox"] = "Email Inbox";
  m["nav.item./superadmin/companies"] = "Platform Console";
  m["nav.item./cash/receipts"] = "Receipts";
  m["nav.item./cash/payments"] = "Payments";
  m["nav.item./add-inventory"] = "Add/Edit Inventory";

  for (const group of NAV_GROUPS) {
    m[`nav.group.${group.id}`] = group.label;
    for (const item of group.items) {
      m[`nav.item.${item.href}`] = item.label;
    }
  }

  for (const [type, meta] of Object.entries(DOCUMENT_META)) {
    m[`doc.${type}.title`] = meta.title;
    if (meta.listHint) {
      m[`doc.${type}.listHint`] = meta.listHint;
    }
  }

  return m;
}

export function navItemKey(href: string): string {
  return `nav.item.${href}`;
}

export function navGroupKey(id: string): string {
  return `nav.group.${id}`;
}

export function docTitleKey(type: string): string {
  return `doc.${type}.title`;
}
