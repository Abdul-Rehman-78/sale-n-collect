import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDashboardData } from "@/lib/dashboard-metrics";
import { toSkeletonFootprint } from "@/lib/dashboard/layout-schema";
import { buildPresetLayout } from "@/lib/dashboard/presets";
import { DashboardGridSkeleton } from "./dashboard/widget-skeletons";
import { DashboardWorkspace } from "./dashboard/dashboard-workspace";
import { DashboardOverview } from "./dashboard-overview";
import { DashboardPeriodProvider } from "./dashboard-period";
import { JadeedXLoader } from "./jadeedx-loader";

const request = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => request.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/language-provider", async () => {
  const { createTranslator } = await import("@/lib/i18n/translate");
  return { useI18n: () => ({ locale: "en", dir: "ltr", t: createTranslator("en") }) };
});
vi.mock("@/components/loading/app-link", () => ({ AppLink: "a" }));

beforeEach(() => { request.pathname = "/"; });

describe("Dashboard initial loading", () => {
  it("renders the skeleton even when all Dashboard data is immediately available", () => {
    const data = buildDashboardData({ sales: [], purchases: [], customers: [], parties: [] });
    const html = renderToString(createElement(DashboardPeriodProvider, null,
      createElement(DashboardOverview, { data }),
    ));
    expect(html).toContain("data-dashboard-skeleton");
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading dashboard…");
    expect(html).not.toContain("No recent documents yet.");
  });

  it("does not render the full-page fallback on Dashboard entry", () => {
    expect(renderToString(createElement(JadeedXLoader))).not.toContain("data-loading-fallback");
  });

  it("preserves the full-page fallback for other routes", () => {
    request.pathname = "/docs/sale_invoice";
    expect(renderToString(createElement(JadeedXLoader))).toContain("data-loading-fallback");
  });

  it("keeps language feedback available on the Dashboard", () => {
    const html = renderToString(createElement(JadeedXLoader, { kind: "language" }));
    expect(html).toContain("data-loading-fallback");
  });

  it("renders layout-aware DashboardGridSkeleton on initial SSR entry of DashboardWorkspace", () => {
    const caps = {
      canViewInsights: true,
      canAskAi: true,
      canGenerateReport: true,
      canViewDashboard: true,
      canViewSales: true,
      canRetryFbr: true,
      canViewPurchases: true,
      canViewCollectionsOverview: true,
      canViewReceivables: true,
      canViewCollections: true,
      canViewBankRec: true,
      canViewWhatsAppBilling: true,
      canViewWhatsAppInbox: true,
      canViewEmailCenter: true,
      canViewEmailBilling: true,
      canViewEmailInbox: true,
      canViewUsage: true,
      canViewUsers: true,
      canViewInventory: true,
      canViewApprovals: true,
      canViewSalesImports: true,
      canViewPurchaseImports: true,
    };
    const html = renderToString(
      createElement(
        DashboardPeriodProvider,
        null,
        createElement(DashboardWorkspace, {
          initial: {
            period: "monthly",
            loadedAt: "2026-06-15T00:00:00Z",
            layout: buildPresetLayout("executive", caps),
            layoutMeta: {
              source: "default",
              hasPersonalOverride: false,
              hasCompanyDefault: false,
              canSaveCompanyDefault: true,
            },
            capabilities: caps,
            slices: {},
            companyName: "Amekit Sales and Collect Demo",
          },
        })
      )
    );
    expect(html).toContain("data-dashboard-skeleton");
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading dashboard…");
  });

  it("renders desktop, tablet, and mobile mirrored skeletons for all 4 dashboard presets", () => {
    const caps = {
      canViewInsights: true,
      canAskAi: true,
      canGenerateReport: true,
      canViewDashboard: true,
      canViewSales: true,
      canRetryFbr: true,
      canViewPurchases: true,
      canViewCollectionsOverview: true,
      canViewReceivables: true,
      canViewCollections: true,
      canViewBankRec: true,
      canViewWhatsAppBilling: true,
      canViewWhatsAppInbox: true,
      canViewEmailCenter: true,
      canViewEmailBilling: true,
      canViewEmailInbox: true,
      canViewUsage: true,
      canViewUsers: true,
      canViewInventory: true,
      canViewApprovals: true,
      canViewSalesImports: true,
      canViewPurchaseImports: true,
    };

    for (const presetId of ["executive", "collections", "sales", "purchases"] as const) {
      const footprint = toSkeletonFootprint(buildPresetLayout(presetId, caps).items);
      const html = renderToString(
        createElement(
          DashboardPeriodProvider,
          null,
          createElement(DashboardGridSkeleton, { footprint })
        )
      );
      expect(html).toContain("dash-grid-12");
      expect(html).toContain("dash-grid-6");
      expect(html).toContain('data-mobile="true"');
      expect(html).toContain("grid-cols-2");
    }
  });
});
