import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COMPANY_TABS } from "@/lib/superadmin-nav";
import { CompanyDetailNav } from "./company-detail-nav";
import { resolveCompanyTabView } from "./company-detail-shell";
import { CompanyDetailTabSkeleton } from "./company-detail-tab-skeleton";

describe("resolveCompanyTabView", () => {
  it("shows committed urlTab and no pending skeleton when tabs match", () => {
    expect(resolveCompanyTabView("details", "details")).toEqual({
      displayedTab: "details",
      pendingTab: null,
    });
    expect(resolveCompanyTabView("access", "access")).toEqual({
      displayedTab: "access",
      pendingTab: null,
    });
  });

  it("immediately switches displayedTab and pendingTab while navigation is in flight", () => {
    expect(resolveCompanyTabView("details", "access")).toEqual({
      displayedTab: "access",
      pendingTab: "access",
    });
    expect(resolveCompanyTabView("details", "usage")).toEqual({
      displayedTab: "usage",
      pendingTab: "usage",
    });
  });
});

describe("CompanyDetailNav", () => {
  it("marks the displayed tab as current and preserves link hrefs", () => {
    const html = renderToString(
      createElement(CompanyDetailNav, {
        tenantId: "mabcmas-35f15d84",
        activeTab: "access",
      }),
    );
    expect(html).toContain('href="/superadmin/companies/mabcmas-35f15d84?tab=access"');
    expect(html).toContain('aria-current="page"');
  });
});

describe("CompanyDetailTabSkeleton", () => {
  it("renders a skeleton for every company tab", () => {
    for (const tab of COMPANY_TABS) {
      const html = renderToString(createElement(CompanyDetailTabSkeleton, { tab: tab.id }));
      expect(html.length).toBeGreaterThan(0);
    }
  });

  it("uses dedicated skeletons for AI and Email tabs matching their loaded states", () => {
    const aiHtml = renderToString(createElement(CompanyDetailTabSkeleton, { tab: "ai" }));
    expect(aiHtml).toContain("data-llm-settings-skeleton");

    const emailHtml = renderToString(createElement(CompanyDetailTabSkeleton, { tab: "email" }));
    expect(emailHtml).toContain("Loading email settings");
  });
});
