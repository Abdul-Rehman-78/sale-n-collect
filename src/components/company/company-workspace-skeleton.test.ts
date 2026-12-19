import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CompanySettingsLoading from "@/app/(erp)/settings/company/loading";
import { CompanyWorkspaceSkeleton } from "./company-workspace-skeleton";

let mockTab: string | null = null;

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({
    get: (key: string) => (key === "tab" ? mockTab : null),
  }),
}));

vi.mock("@/components/language-provider", () => ({
  useI18n: () => ({
    t: (key: string) => (key === "common.loadingWorkspace" ? "Loading your workspace..." : key),
  }),
}));

describe("CompanyWorkspaceSkeleton", () => {
  it("renders accessible status semantics and details layout by default", () => {
    mockTab = null;
    const html = renderToString(createElement(CompanySettingsLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading your workspace..."');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-company-workspace-skeleton");
    expect(html).toContain("max-w-[80rem]");
    expect(html).toContain("zoom:0.9");
    expect(html).toContain("lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]");
    expect(html).toContain("bg-[var(--color-forest)]");
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-light");
  });

  it("renders accounting tab skeleton when ?tab=accounting", () => {
    mockTab = "accounting";
    const html = renderToString(createElement(CompanySettingsLoading));
    expect(html).toContain("lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]");
    expect(html).toContain("xl:grid-cols-5");
    expect(html).toContain("erp-ld-bone");
  });

  it("renders whatsapp tab skeleton when ?tab=whatsapp", () => {
    mockTab = "whatsapp";
    const html = renderToString(createElement(CompanySettingsLoading));
    expect(html).toContain("bg-[var(--color-forest)]");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).not.toContain("xl:grid-cols-5");
  });

  it("supports explicit tab prop", () => {
    const html = renderToString(createElement(CompanyWorkspaceSkeleton, { label: "Loading company", tab: "accounting" }));
    expect(html).toContain('aria-label="Loading company"');
    expect(html).toContain("xl:grid-cols-5");
  });
});
