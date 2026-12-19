import type { ElementType } from "react";

export type NavItemData = {
  id: string;
  title: string;
  icon: ElementType;
  href?: string;
  /** When true, active only on an exact pathname match (not nested routes). */
  exactHref?: boolean;
  badge?: number | string;
  shortcut?: string;
  /** Sub-heading id inside a long group (shown only when the group has more than 7 pages). */
  subgroup?: string;
  children?: NavItemData[];
};

export type NavGroupData = {
  heading?: string;
  /** i18n id for the section label shown above this group: `sidebar.section.<id>`. */
  headingId?: string;
  items: NavItemData[];
};
