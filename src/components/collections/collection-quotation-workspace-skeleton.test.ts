import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CollectionsQuotationsLoading from "@/app/(erp)/collections/quotations/loading";
import { CollectionQuotationWorkspaceSkeleton } from "./collection-quotation-workspace-skeleton";

vi.mock("next/navigation", () => ({
  usePathname: () => "/collections/quotations",
}));

describe("CollectionQuotationWorkspaceSkeleton", () => {
  it("renders accessible status semantics without the full-page fallback", () => {
    const html = renderToString(createElement(CollectionsQuotationsLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading quotations"');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-collection-quotations-skeleton");
    expect(html).not.toContain("data-loading-fallback");
  });

  it("matches the quotation workspace layout and bone surface tokens", () => {
    const html = renderToString(createElement(CollectionQuotationWorkspaceSkeleton));
    expect(html).toContain("erp-english-only-pane");
    expect(html).toContain("[zoom:0.9]");
    expect(html).toContain("bg-[var(--color-lime)]");
    expect(html).toContain("bg-violet-50");
    expect(html).toContain("border-violet-400");
    expect(html).toContain("xl:grid-cols-[minmax(0,1fr)_21rem]");
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).toContain("rounded-full!");
  });

  it("respects a custom label prop", () => {
    const html = renderToString(createElement(CollectionQuotationWorkspaceSkeleton, { label: "Loading custom label" }));
    expect(html).toContain('aria-label="Loading custom label"');
    expect(html).toContain(">Loading custom label</span>");
  });
});
