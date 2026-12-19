import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ParentGroupsLoading from "@/app/(erp)/collections/parents/loading";
import { CollectionParentsWorkspaceSkeleton } from "./collection-parents-workspace-skeleton";

vi.mock("next/navigation", () => ({
  usePathname: () => "/collections/parents",
}));

describe("CollectionParentsWorkspaceSkeleton", () => {
  it("renders accessible status semantics without the full-page fallback", () => {
    const html = renderToString(createElement(ParentGroupsLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading parent groups"');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-collection-parents-skeleton");
    expect(html).not.toContain("data-loading-fallback");
  });

  it("matches the parent groups workspace layout and surface tokens", () => {
    const html = renderToString(createElement(CollectionParentsWorkspaceSkeleton));
    expect(html).toContain("erp-english-only-pane");
    expect(html).toContain("[zoom:0.9]");
    expect(html).toContain("bg-[var(--color-lime)]");
    expect(html).toContain("bg-[var(--color-violet-soft)]");
    expect(html).toContain("bg-[var(--color-ink-solid)]");
    expect(html).toContain("bg-[var(--color-violet-soft)]");
    expect(html).toContain("bg-[var(--color-forest)]");
    expect(html).toContain("lg:w-[26rem]");
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-ink");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).toContain("rounded-full!");
  });

  it("respects a custom label prop", () => {
    const html = renderToString(createElement(CollectionParentsWorkspaceSkeleton, { label: "Loading custom parents" }));
    expect(html).toContain('aria-label="Loading custom parents"');
    expect(html).toContain(">Loading custom parents</span>");
  });
});
