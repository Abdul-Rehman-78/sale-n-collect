import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompanyUsagePageSkeleton } from "./company-usage-skeleton";

describe("CompanyUsagePageSkeleton", () => {
  it("renders storage tab skeleton with erp-ld-bone tones matching CompanyUsageView", () => {
    const html = renderToString(createElement(CompanyUsagePageSkeleton, { tab: "storage" }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-ink");
    expect(html).toContain("data-company-usage-page-skeleton");
  });

  it("renders activity tab skeleton with erp-ld-bone tones matching CompanyActivitySection", () => {
    const html = renderToString(createElement(CompanyUsagePageSkeleton, { tab: "activity" }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-ink");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).toContain("data-company-usage-page-skeleton");
  });
});
