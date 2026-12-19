import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompanyDetailTabSkeleton } from "./company-detail-tab-skeleton";
import { CompanyUsageTabSkeleton } from "./company-usage-skeleton";

describe("CompanyUsageTabSkeleton", () => {
  it("renders a status skeleton with erp-ld-bone tones matching CompanyUsageWorkspace", () => {
    const html = renderToString(createElement(CompanyUsageTabSkeleton));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-ink");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).toContain("data-company-usage-skeleton");
  });

  it("is wired to the usage tab in CompanyDetailTabSkeleton", () => {
    const html = renderToString(createElement(CompanyDetailTabSkeleton, { tab: "usage" }));
    expect(html).toContain("data-company-usage-skeleton");
  });
});
