import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/fbr-hs-uom", () => ({ resolveFbrItemUom: vi.fn(async () => "Numbers, pieces, units") }));
vi.mock("@/lib/fbr-refdata", () => ({ resolveUomDescription: () => "Numbers, pieces, units" }));
import { assembleFbrInvoicePayload, serializeFbrPayload } from "@/lib/fbr-payload";
import { invoiceForReview, normalizeInvoiceLine, savedLineInput } from "@/lib/sale-invoice-input";

const PRAL_ITEM_KEYS = [
  "hsCode",
  "productDescription",
  "rate",
  "uoM",
  "quantity",
  "totalValues",
  "valueSalesExcludingST",
  "fixedNotifiedValueOrRetailPrice",
  "salesTaxApplicable",
  "salesTaxWithheldAtSource",
  "extraTax",
  "furtherTax",
  "sroScheduleNo",
  "fedPayable",
  "discount",
  "saleType",
  "sroItemSerialNo",
];

const line = { itemId: "item", itemCode: "SKU", description: "Edited item", hsCode: "0101.2100", qty: 1, rate: 100, taxRate: 0, uomCode: "kg", saleType: "Exempt Goods", rateDesc: "Exempt", fedPayable: 0, fixedNotifiedValueOrRetailPrice: 0 };
const doc = invoiceForReview({ type: "sale_invoice", partyId: "buyer", date: "2026-10-06", action: "fiscalize", lines: [line] }, "SN001");
const input = { invoiceType: "Sale Invoice" as const, invoiceDate: doc.date, sellerNTNCNIC: "2248264", sellerBusinessName: "Seller", sellerProvince: "Punjab", sellerAddress: "Lahore", buyerNTNCNIC: "2046004", buyerBusinessName: "Chosen buyer", buyerProvince: "Sindh", buyerAddress: "Karachi", buyerRegistrationType: "Registered" as const, invoiceRefNo: "", scenarioId: "SN001", lines: doc.lines, fbrUoms: [] };

describe("reviewed invoice payload", () => {
  it("preserves edited HS/sale type/exempt zero tax and explicit zeros with fixture-fixed UOM", async () => {
    const payload = await assembleFbrInvoicePayload(input);
    expect(payload.items[0]).toMatchObject({ hsCode: "0101.2100", saleType: "Exempt Goods", rate: "Exempt", salesTaxApplicable: 0, fedPayable: 0, fixedNotifiedValueOrRetailPrice: 0, uoM: "Numbers, pieces, units" });
  });
  it("preserves non-tax zero rates in the fiscal wire format", async () => {
    const zero = normalizeInvoiceLine({ ...line, saleType: "Goods at Standard Rate (default)", taxRate: 18, rateDesc: "18%" }, false);
    const lines = invoiceForReview({ type: "sale_invoice_nontax", action: "fiscalize", lines: [zero] }, "SN001").lines;
    expect((await assembleFbrInvoicePayload({ ...input, lines })).items[0]).toMatchObject({ rate: "0%", salesTaxApplicable: 0 });
  });
  it("leaves production buyer fields intact and strips stored line metadata from editor input", async () => {
    const payload = await assembleFbrInvoicePayload({ ...input, scenarioId: undefined });
    expect(payload).toMatchObject({ buyerBusinessName: "Chosen buyer", buyerNTNCNIC: "2046004" });
    expect(payload).not.toHaveProperty("scenarioId");
    expect(savedLineInput({ ...line, id: "stored", documentId: "invoice", amount: 100 } as typeof line)).not.toHaveProperty("documentId");
  });
  it("keeps descriptionUr in saved line input and omits Urdu fields from the fiscal JSON", async () => {
    const urduLine = { ...line, descriptionUr: "اسٹینڈ" };
    expect(savedLineInput({ ...urduLine, documentId: "doc-1" } as typeof urduLine & { documentId: string })).toMatchObject({
      descriptionUr: "اسٹینڈ",
    });
    expect(savedLineInput({ ...urduLine, documentId: "doc-1" } as typeof urduLine & { documentId: string })).not.toHaveProperty("documentId");

    const reviewDoc = invoiceForReview(
      { type: "sale_invoice", partyId: "buyer", date: "2026-10-06", action: "fiscalize", lines: [urduLine] },
      "SN001"
    );
    const payload = await assembleFbrInvoicePayload({ ...input, lines: reviewDoc.lines });
    expect(payload.items[0].productDescription).toBe("Edited item");
    const wire = JSON.parse(serializeFbrPayload(payload)) as { items: Record<string, unknown>[] };
    expect(Object.keys(wire.items[0]).sort()).toEqual([...PRAL_ITEM_KEYS].sort());
    expect(JSON.stringify(wire)).not.toMatch(/descriptionUr|nameUr/);
  });
});
