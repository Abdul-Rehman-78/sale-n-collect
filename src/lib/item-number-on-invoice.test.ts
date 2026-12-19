import { describe, expect, it } from "vitest";
import { catalogLinePatch } from "@/lib/catalog-line-patch";
import { catalogItemRecordFromRow } from "@/lib/catalog-item-utils";
import { itemNumberCellText, showItemNumberInPlaceOfSerial } from "@/lib/item-number-on-invoice";
import { savedLineInput } from "@/lib/sale-invoice-input";
import type { LineInput } from "@/actions/documents";

describe("item number on sales invoices", () => {
  it("replaces the serial column only for sales invoice types with a flagged line", () => {
    const flagged = [{ showItemNumber: false }, { showItemNumber: true }];
    expect(showItemNumberInPlaceOfSerial("sale_invoice", flagged)).toBe(true);
    expect(showItemNumberInPlaceOfSerial("sale_invoice_nontax", flagged)).toBe(true);
  });

  it("never changes purchase or other sales documents", () => {
    const flagged = [{ showItemNumber: true }];
    expect(showItemNumberInPlaceOfSerial("purchase_order", flagged)).toBe(false);
    expect(showItemNumberInPlaceOfSerial("purchase_invoice", flagged)).toBe(false);
    expect(showItemNumberInPlaceOfSerial("sale_quotation", flagged)).toBe(false);
    expect(showItemNumberInPlaceOfSerial("sale_order", flagged)).toBe(false);
  });

  it("keeps the serial column when no line is flagged", () => {
    expect(showItemNumberInPlaceOfSerial("sale_invoice", [])).toBe(false);
    expect(showItemNumberInPlaceOfSerial("sale_invoice", [{}, { showItemNumber: false }])).toBe(false);
  });

  it("shows the code for flagged lines and a dash otherwise", () => {
    expect(itemNumberCellText({ showItemNumber: true, itemCode: "ITM-0007" })).toBe("ITM-0007");
    expect(itemNumberCellText({ showItemNumber: true, itemCode: "" })).toBe("—");
    expect(itemNumberCellText({ showItemNumber: false, itemCode: "ITM-0007" })).toBe("—");
    expect(itemNumberCellText({ itemCode: "ITM-0007" })).toBe("—");
  });

  it("keeps the flag when a sales line is saved", () => {
    const line = {
      itemId: "item-1",
      itemCode: "ITM-0007",
      description: "papers",
      uomCode: "pcs",
      qty: 1,
      rate: 1000,
      taxRate: 18,
      hsCode: "4802.5590",
      showItemNumber: true,
    } as LineInput;
    expect(savedLineInput(line).showItemNumber).toBe(true);
    expect(savedLineInput({ ...line, showItemNumber: undefined }).showItemNumber).toBe(false);
  });

  it("copies the catalog flag onto a line when the item is picked", () => {
    const item = { sku: "ITM-0007", saleRate: 1000, purchaseRate: 800, taxRate: 18, hsCode: "4802.5590", showItemNumberOnInvoice: true };
    const patch = catalogLinePatch(item, { taxRate: 18, hsCode: "" }, true, "sale");
    expect(patch.showItemNumber).toBe(true);
    expect(patch.itemCode).toBe("ITM-0007");
    const unflagged = catalogLinePatch({ ...item, showItemNumberOnInvoice: undefined }, { taxRate: 18, hsCode: "" }, true, "sale");
    expect(unflagged.showItemNumber).toBe(false);
  });

  it("reads the flag from catalog rows and defaults it to off", () => {
    const row = { id: "i1", name: "papers", sku: "ITM-0007", barcode: "", hsCode: "", taxRate: 18, saleRate: 1000, purchaseRate: 0 };
    expect(catalogItemRecordFromRow(row).showItemNumberOnInvoice).toBe(false);
    expect(catalogItemRecordFromRow({ ...row, showItemNumberOnInvoice: true }).showItemNumberOnInvoice).toBe(true);
  });
});
