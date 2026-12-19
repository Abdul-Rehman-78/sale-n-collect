import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PrintFormatsLoading from "@/app/(erp)/maintain/print-formats/loading";
import { PrintFormatsWorkspaceSkeleton } from "./print-formats-workspace-skeleton";

vi.mock("@/components/language-provider", () => ({
  useI18n: () => ({
    t: (key: string) => (key === "common.loadingWorkspace" ? "Loading your workspace..." : key),
  }),
}));

describe("PrintFormatsWorkspaceSkeleton", () => {
  it("renders accessible status semantics and print-formats layout", () => {
    const html = renderToString(createElement(PrintFormatsLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading your workspace..."');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-print-formats-workspace-skeleton");
    expect(html).toContain("bg-[var(--color-violet-soft)]");
    expect(html).toContain("rounded-2xl border bg-card");
    expect(html).toContain("lg:grid-cols-[300px_minmax(0,1fr)]");
    expect(html).toContain("max-w-[794px]");
        expect(html).toContain("erp-ld-bone");
  });

  it("supports explicit label prop", () => {
    const html = renderToString(createElement(PrintFormatsWorkspaceSkeleton, { label: "Loading print formats" }));
    expect(html).toContain('aria-label="Loading print formats"');
  });
});
