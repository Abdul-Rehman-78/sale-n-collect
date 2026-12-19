import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BoardLoading from "@/app/(erp)/collections/board/loading";
import { CollectionsBoardSkeleton } from "./collections-board-skeleton";

describe("CollectionsBoardSkeleton", () => {
  it("renders accessible status semantics without the full-page fallback", () => {
    const html = renderToString(createElement(BoardLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading collection board"');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-collections-board-skeleton");
    expect(html).not.toContain("data-loading-fallback");
  });

  it("matches the updated collection board layout, columns and card skeletons", () => {
    const html = renderToString(createElement(CollectionsBoardSkeleton));
    expect(html).toContain("erp-english-only-pane");
    expect(html).toContain("collections-board");
    expect(html).toContain("collections-board-scroll");
    expect(html).toContain("collections-board-column");
    expect(html).toContain("md:w-[274px]");
    expect(html).toContain("w-14");
    expect(html).toContain("linear-gradient(180deg, color-mix(in oklab,");
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).toContain("rounded-full!");
  });

  it("respects a custom label prop", () => {
    const html = renderToString(createElement(CollectionsBoardSkeleton, { label: "Loading custom board" }));
    expect(html).toContain('aria-label="Loading custom board"');
    expect(html).toContain(">Loading custom board</span>");
  });
});
