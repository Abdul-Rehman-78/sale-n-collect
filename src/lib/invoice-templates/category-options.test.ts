import { describe, expect, it } from "vitest";
import {
  DEFAULT_INVOICE_CATEGORY_OPTIONS,
  normalizeCategoryLabel,
  parseCategoryOptions,
  withCategoryAdded,
} from "./category-options";

describe("category options", () => {
  it("falls back to the defaults when nothing usable is stored", () => {
    expect(parseCategoryOptions(null)).toEqual([...DEFAULT_INVOICE_CATEGORY_OPTIONS]);
    expect(parseCategoryOptions("[]")).toEqual([...DEFAULT_INVOICE_CATEGORY_OPTIONS]);
    expect(parseCategoryOptions("not json")).toEqual([...DEFAULT_INVOICE_CATEGORY_OPTIONS]);
  });

  it("normalizes labels and rejects empty or overlong ones", () => {
    expect(normalizeCategoryLabel("  Hotel   Group ")).toBe("Hotel Group");
    expect(normalizeCategoryLabel("   ")).toBe("");
    expect(normalizeCategoryLabel("x".repeat(61))).toBe("");
    expect(normalizeCategoryLabel(42)).toBe("");
  });

  it("dedupes stored values case-insensitively", () => {
    expect(parseCategoryOptions(JSON.stringify(["Commercial", "commercial", "Hotel"]))).toEqual(["Commercial", "Hotel"]);
  });

  it("adds a new label once and ignores duplicates", () => {
    const list = withCategoryAdded(["Residential"], "Hotel");
    expect(list).toEqual(["Residential", "Hotel"]);
    expect(withCategoryAdded(list, "hotel")).toEqual(list);
  });
});
