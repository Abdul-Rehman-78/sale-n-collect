import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RecurringInvoicingLoading from "@/app/(erp)/collections/recurring/loading";
import { RecurringInvoicingSkeleton, RecurringTableSkeleton } from "./recurring-invoicing-skeleton";

describe("RecurringInvoicingSkeleton", () => {
  it("renders accessible status semantics for the route loading state", () => {
    const html = renderToString(createElement(RecurringInvoicingLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading recurring invoicing"');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-recurring-invoicing-skeleton");
  });

  it("matches the recurring invoicing workspace layout and bone tokens", () => {
    const html = renderToString(createElement(RecurringInvoicingSkeleton));
    expect(html).toContain("erp-english-only-pane");
    expect(html).toContain("bg-[var(--color-violet-soft)]");
    expect(html).toContain("grid-cols-4");
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-ink");
    expect(html).toContain("<table");
  });

  it("renders layout-accurate table skeletons with rows for every tab variant", () => {
    for (const variant of ["due", "upcoming", "plans", "invoices"] as const) {
      const html = renderToString(createElement(RecurringTableSkeleton, { variant, rows: 4 }));
      expect(html).toContain('role="status"');
      expect(html).toContain("data-recurring-table-skeleton");
      expect(html).toContain("<table");
      expect(html).toContain("<tbody");
      expect(html).toContain("erp-ld-bone");
    }
  });
});
