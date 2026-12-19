import { describe, expect, it } from "vitest";
import { SALE_SHEET_MAX_BYTES, saleSheetTooLarge } from "./limits";

describe("sale sheet size limits", () => {
  it("uses a 2 MiB cap and accepts exactly that size", () => {
    expect(SALE_SHEET_MAX_BYTES).toBe(2_097_152);
    expect(saleSheetTooLarge(2_097_152)).toBe(false);
    expect(saleSheetTooLarge(2_097_153)).toBe(true);
    expect(saleSheetTooLarge(0)).toBe(true);
  });
});
