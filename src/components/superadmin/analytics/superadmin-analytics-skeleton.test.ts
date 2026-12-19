import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SuperadminAnalyticsSkeleton } from "./superadmin-analytics-skeleton";

describe("SuperadminAnalyticsSkeleton", () => {
  it("renders a status skeleton with erp-ld-bone tones for storage and activity tabs", () => {
    const storageHtml = renderToString(createElement(SuperadminAnalyticsSkeleton, { tab: "storage" }));
    const activityHtml = renderToString(createElement(SuperadminAnalyticsSkeleton, { tab: "activity" }));

    for (const html of [storageHtml, activityHtml]) {
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain("erp-ld-bone");
      expect(html).toContain("erp-ld-bone-ink");
      expect(html).toContain("erp-ld-bone-light");
      expect(html).not.toContain("data-loading-fallback");
    }

    expect(storageHtml).not.toBe(activityHtml);
    expect(storageHtml).toContain("bg-[var(--color-lime)]");
    expect(activityHtml).toContain("bg-[var(--color-violet-soft)]");
  });
});
