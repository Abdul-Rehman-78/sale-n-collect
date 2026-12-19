import { describe, expect, it, vi } from "vitest";
import {
  buildBulkAddQtyPricingFields,
  normalizeManualHsCode,
  resolveBulkRowHsCode,
  rowHasBulkInventoryContent,
  validateBulkAddInventoryInputRow,
} from "./add-inventory-bulk";

describe("add-inventory bulk helpers", () => {
  it("detects rows with content but no name", () => {
    expect(rowHasBulkInventoryContent({ name: "", saleRate: 100 })).toBe(true);
    expect(rowHasBulkInventoryContent({ name: "  ", hsCode: "0101" })).toBe(true);
    expect(rowHasBulkInventoryContent({ name: "", qtyPricingEnabled: true, qtyPricingQty: 5 })).toBe(
      true,
    );
    expect(rowHasBulkInventoryContent({ name: "" })).toBe(false);
  });

  it("rejects blank name when row has other fields", () => {
    const result = validateBulkAddInventoryInputRow({
      rowIndex: 2,
      name: "  ",
      saleRate: 50,
    });
    expect(result).toEqual({ ok: false, message: "Enter an item name." });
  });

  it("accepts named rows", () => {
    const result = validateBulkAddInventoryInputRow({
      rowIndex: 0,
      name: " Widget ",
      hsManual: true,
      hsCode: " 8414.5110 ",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.row.name).toBe("Widget");
    }
  });

  it("keeps manual HS including empty when user cleared Auto", async () => {
    const lookup = vi.fn(async () => "9999.0000");
    await expect(resolveBulkRowHsCode("Fan", "", true, lookup)).resolves.toBe("");
    expect(lookup).not.toHaveBeenCalled();
    await expect(resolveBulkRowHsCode("Fan", "0101.2100", true, lookup)).resolves.toBe("0101.2100");
  });

  it("auto-resolves HS when not manual", async () => {
    const lookup = vi.fn(async () => "8414.5110");
    await expect(resolveBulkRowHsCode("Steel pipe", undefined, false, lookup)).resolves.toBe(
      "8414.5110",
    );
    expect(lookup).toHaveBeenCalledWith("Steel pipe");
  });

  it("stores qtyPricingRate as zero and validates stock qty copy", () => {
    expect(buildBulkAddQtyPricingFields({ saleRate: 100, qtyPricingEnabled: true, qtyPricingQty: 0 }))
      .toMatchObject({
        qtyPricingRate: 0,
        stockError: "Enter a stock quantity.",
      });
    expect(
      buildBulkAddQtyPricingFields({ saleRate: 100, qtyPricingEnabled: true, qtyPricingQty: 3 }),
    ).toEqual({
      qtyPricingEnabled: true,
      qtyPricingQty: 3,
      qtyPricingRate: 0,
    });
  });

  it("normalizes manual HS whitespace", () => {
    expect(normalizeManualHsCode(" 0101.2100 ")).toBe("0101.2100");
  });
});
