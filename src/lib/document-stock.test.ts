import { describe, expect, it } from "vitest";
import { chainAlreadyMovedStock } from "./document-stock";

describe("chain stock", () => {
  it("skips a purchase invoice when its posted goods receipt already received stock", () => {
    expect(
      chainAlreadyMovedStock(
        { type: "purchase_invoice" },
        [{ type: "goods_receipt", status: "posted", cancelled: false }],
      ),
    ).toBe(true);
  });

  it("still receives stock on a direct purchase invoice", () => {
    expect(chainAlreadyMovedStock({ type: "purchase_invoice" }, [])).toBe(false);
  });

  it("receives stock when the goods receipt is still a draft", () => {
    expect(
      chainAlreadyMovedStock(
        { type: "purchase_invoice" },
        [{ type: "goods_receipt", status: "draft" }],
      ),
    ).toBe(false);
  });

  it("skips a later goods receipt when the invoice was posted first", () => {
    expect(
      chainAlreadyMovedStock(
        { type: "goods_receipt" },
        [{ type: "purchase_invoice", status: "posted" }],
      ),
    ).toBe(true);
  });

  it("lets a sale invoice and a delivery challan share one outbound move", () => {
    expect(
      chainAlreadyMovedStock(
        { type: "sale_invoice" },
        [{ type: "delivery_challan", status: "posted" }],
      ),
    ).toBe(true);
  });

  it("does not treat a return as the same move as the original invoice", () => {
    expect(
      chainAlreadyMovedStock(
        { type: "sale_return" },
        [{ type: "sale_invoice", status: "posted" }],
      ),
    ).toBe(false);
  });
});
