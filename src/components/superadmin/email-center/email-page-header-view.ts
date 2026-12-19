/**
 * Header view model for the superadmin Email page. PURE.
 *
 * Two headers serve every route state. The app header (breadcrumb row) holds the primary tabs,
 * and on the organization detail the organization switcher and Test Emails. The body header
 * shows the page title and description; on the organization detail it shows the organization
 * name and slug with the back link and the section tabs, on one row.
 */

import { platformEmailHref, type PlatformEmailTab } from "./email-tabs";

export type EmailHeaderState =
  | "platform"
  | "organizations"
  | "organization-detail"
  | "organization-not-found"
  | "templates"
  | "requests";

export type EmailHeaderTitle = { kind: "page" } | { kind: "organization"; name: string; tenantId: string };

export type EmailHeaderView = {
  state: EmailHeaderState;
  title: EmailHeaderTitle;
  /**
   * Message key for the subtitle. The organization detail does not show it: it is the body
   * header's accessible description, and the slug sits beside the name.
   */
  subtitleKey: "emailSuper.page.description" | "emailSuper.org.detail_subtitle";
  /** Organization id on the organization detail, otherwise null. Selects the switcher value. */
  tenantId: string | null;
  backHref: string | null;
  showOrgSwitcher: boolean;
  showSectionTabs: boolean;
  showTestEmails: boolean;
};

export type EmailHeaderInput = {
  tab: PlatformEmailTab;
  /** The organization in the URL, resolved against the organization list. Null when not found. */
  org: { tenantId: string; companyName: string } | null;
  /** True when the URL names an organization (the org query value is not blank). */
  orgRequested: boolean;
};

const PAGE_VIEW = {
  title: { kind: "page" },
  subtitleKey: "emailSuper.page.description",
  tenantId: null,
  backHref: null,
  showOrgSwitcher: false,
  showSectionTabs: false,
  showTestEmails: false,
} as const;

/** Header for the current route. The organization fields apply on the Organizations tab only. */
export function buildEmailHeaderView(input: EmailHeaderInput): EmailHeaderView {
  if (input.tab === "organizations" && input.orgRequested) {
    if (!input.org) {
      return { ...PAGE_VIEW, state: "organization-not-found" };
    }
    const { tenantId, companyName } = input.org;
    return {
      state: "organization-detail",
      title: { kind: "organization", name: companyName || tenantId, tenantId },
      subtitleKey: "emailSuper.org.detail_subtitle",
      tenantId,
      backHref: platformEmailHref("organizations"),
      showOrgSwitcher: true,
      showSectionTabs: true,
      showTestEmails: true,
    };
  }

  const state: EmailHeaderState =
    input.tab === "organizations"
      ? "organizations"
      : input.tab === "templates"
        ? "templates"
        : input.tab === "requests"
          ? "requests"
          : "platform";
  return { ...PAGE_VIEW, state };
}
