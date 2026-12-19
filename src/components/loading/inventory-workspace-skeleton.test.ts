import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AddInventoryLoading from "@/app/(erp)/add-inventory/loading";
import { InventoryWorkspaceSkeleton } from "./catalog-skeletons";

vi.mock("@/components/language-provider", () => ({
  useI18n: () => ({
    t: (key: string) => (key === "common.loadingWorkspace" ? "Loading your workspace..." : key),
  }),
}));

describe("InventoryWorkspaceSkeleton", () => {
  it("renders accessible status semantics and add-inventory layout", () => {
    const html = renderToString(createElement(AddInventoryLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading your workspace..."');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-inventory-workspace-skeleton");
    expect(html).toContain("bg-[var(--color-violet-soft)]");
    expect(html).toContain("bg-[var(--color-warning-tint)]");
    expect(html).toContain("md:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]");
    expect(html).toContain("--n:4");
    expect(html).toContain("erp-ld-bone");
  });

  it("supports explicit label prop", () => {
    const html = renderToString(createElement(InventoryWorkspaceSkeleton, { label: "Loading inventory" }));
    expect(html).toContain('aria-label="Loading inventory"');
  });
});
