import { describe, expect, it } from "vitest";
import { catalogItemMatchesQuery } from "./catalog-search";

describe("catalog-search", () => {
  it("matches catalog fields case-insensitively", () => {
    expect(
      catalogItemMatchesQuery({ name: "Widget", sku: "W-1", barcode: "", hsCode: "0101.2100" }, "0101"),
    ).toBe(true);
    expect(catalogItemMatchesQuery({ name: "Widget", sku: "W-1", barcode: "", hsCode: "" }, "bolt")).toBe(false);
  });

});
