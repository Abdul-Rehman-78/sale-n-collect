import { describe, expect, it } from "vitest";
import { buildEmailHeaderView } from "./email-page-header-view";

const ORG = { tenantId: "acme-co", companyName: "Acme Co" };
const PAGE_DESCRIPTION = "emailSuper.page.description";
const DETAIL_SUBTITLE = "emailSuper.org.detail_subtitle";
const ORG_LIST_HREF = "/superadmin/settings/email?tab=organizations";

describe("buildEmailHeaderView", () => {
  it("platform tab: page title and description, no extras", () => {
    expect(buildEmailHeaderView({ tab: "platform", org: null, orgRequested: false })).toEqual({
      state: "platform",
      title: { kind: "page" },
      subtitleKey: PAGE_DESCRIPTION,
      tenantId: null,
      backHref: null,
      showOrgSwitcher: false,
      showSectionTabs: false,
      showTestEmails: false,
    });
  });

  it("organizations list: page title and description, no back link or switcher", () => {
    const view = buildEmailHeaderView({ tab: "organizations", org: null, orgRequested: false });
    expect(view.state).toBe("organizations");
    expect(view.title).toEqual({ kind: "page" });
    expect(view.subtitleKey).toBe(PAGE_DESCRIPTION);
    expect(view.backHref).toBeNull();
    expect(view.showOrgSwitcher).toBe(false);
    expect(view.showSectionTabs).toBe(false);
    expect(view.showTestEmails).toBe(false);
  });

  it("organization detail: org name as the title, slug in the subtitle, back link, switcher, sub-tabs and Test Emails", () => {
    expect(buildEmailHeaderView({ tab: "organizations", org: ORG, orgRequested: true })).toEqual({
      state: "organization-detail",
      title: { kind: "organization", name: "Acme Co", tenantId: "acme-co" },
      subtitleKey: DETAIL_SUBTITLE,
      tenantId: "acme-co",
      backHref: ORG_LIST_HREF,
      showOrgSwitcher: true,
      showSectionTabs: true,
      showTestEmails: true,
    });
  });

  it("organization detail falls back to the slug when the company name is blank", () => {
    const view = buildEmailHeaderView({
      tab: "organizations",
      org: { tenantId: "acme-co", companyName: "" },
      orgRequested: true,
    });
    expect(view.title).toEqual({ kind: "organization", name: "acme-co", tenantId: "acme-co" });
  });

  it("organization requested but not found: reads as the page header with no extras", () => {
    const view = buildEmailHeaderView({ tab: "organizations", org: null, orgRequested: true });
    expect(view.state).toBe("organization-not-found");
    expect(view.title).toEqual({ kind: "page" });
    expect(view.backHref).toBeNull();
    expect(view.showOrgSwitcher).toBe(false);
    expect(view.showSectionTabs).toBe(false);
    expect(view.showTestEmails).toBe(false);
  });

  it("templates tab: page header even when an organization is in the URL", () => {
    const view = buildEmailHeaderView({ tab: "templates", org: ORG, orgRequested: true });
    expect(view.state).toBe("templates");
    expect(view.title).toEqual({ kind: "page" });
    expect(view.showOrgSwitcher).toBe(false);
    expect(view.showSectionTabs).toBe(false);
    expect(view.showTestEmails).toBe(false);
  });

  it("requests tab: page header with no extras", () => {
    const view = buildEmailHeaderView({ tab: "requests", org: null, orgRequested: false });
    expect(view.state).toBe("requests");
    expect(view.title).toEqual({ kind: "page" });
    expect(view.subtitleKey).toBe(PAGE_DESCRIPTION);
    expect(view.showOrgSwitcher).toBe(false);
    expect(view.showSectionTabs).toBe(false);
    expect(view.showTestEmails).toBe(false);
  });

  it("only the organization detail state shows the sub-tabs and Test Emails", () => {
    const states = [
      buildEmailHeaderView({ tab: "platform", org: null, orgRequested: false }),
      buildEmailHeaderView({ tab: "organizations", org: null, orgRequested: false }),
      buildEmailHeaderView({ tab: "organizations", org: null, orgRequested: true }),
      buildEmailHeaderView({ tab: "organizations", org: ORG, orgRequested: true }),
      buildEmailHeaderView({ tab: "templates", org: null, orgRequested: false }),
      buildEmailHeaderView({ tab: "requests", org: null, orgRequested: false }),
    ];
    const withSubTabs = states.filter((view) => view.showSectionTabs).map((view) => view.state);
    const withTestEmails = states.filter((view) => view.showTestEmails).map((view) => view.state);
    expect(withSubTabs).toEqual(["organization-detail"]);
    expect(withTestEmails).toEqual(["organization-detail"]);
  });
});
