import { describe, expect, it } from "vitest";
import { basicInvoiceIssues } from "@/lib/sale-invoice-input";
import { ledgerAmounts, lineTotals } from "@/lib/document-totals";
import { chainAlreadyMovedStock, stockDirection } from "@/lib/document-stock";
import { documentMutationError } from "@/lib/sale-invoice-workflow";
import { DOCUMENT_META, PREFIX } from "@/lib/nav";
import { partySchema } from "@/lib/validations/party";
import {
  duplicateLineBelow,
  effectiveDocumentTaxOn,
  isPurchaseInvoiceType,
  isPurchaseWorkspaceType,
  lockPurchaseLineTax,
  purchaseTaxOn,
} from "@/lib/purchase-document-workspace";

describe("purchase document workspace", () => {
  it("routes every purchase invoice type through the shared workspace", () => {
    for (const type of ["purchase_invoice", "purchase_invoice_nontax", "import_purchase"]) {
      expect(isPurchaseWorkspaceType(type)).toBe(true);
      expect(isPurchaseInvoiceType(type)).toBe(true);
    }
  });

  it("keeps order and receipt in the workspace but out of the invoice-only reference row", () => {
    expect(isPurchaseWorkspaceType("purchase_order")).toBe(true);
    expect(isPurchaseWorkspaceType("goods_receipt")).toBe(true);
    expect(isPurchaseInvoiceType("purchase_order")).toBe(false);
    expect(isPurchaseInvoiceType("goods_receipt")).toBe(false);
  });

  it("routes returns through the shared workspace without the invoice reference row", () => {
    expect(isPurchaseWorkspaceType("purchase_return")).toBe(true);
    expect(isPurchaseWorkspaceType("purchase_return_nontax")).toBe(true);
    expect(isPurchaseInvoiceType("purchase_return")).toBe(false);
    expect(isPurchaseInvoiceType("purchase_return_nontax")).toBe(false);
  });

  it("turns sales tax off only for non-tax types", () => {
    expect(purchaseTaxOn("purchase_invoice")).toBe(true);
    expect(purchaseTaxOn("purchase_order")).toBe(true);
    expect(purchaseTaxOn("purchase_return")).toBe(true);
    expect(purchaseTaxOn("import_purchase")).toBe(true);
    expect(purchaseTaxOn("purchase_invoice_nontax")).toBe(false);
    expect(purchaseTaxOn("purchase_return_nontax")).toBe(false);
  });

  it("NAV-008 NAV-009 NAV-010 keeps invoice references and locks non-tax rates", () => {
    for (const type of ["purchase_invoice", "purchase_invoice_nontax", "import_purchase"]) {
      expect(isPurchaseInvoiceType(type)).toBe(true);
    }
    for (const type of ["purchase_order", "goods_receipt", "purchase_return", "purchase_return_nontax"]) {
      expect(isPurchaseInvoiceType(type)).toBe(false);
    }
    expect(effectiveDocumentTaxOn("purchase_invoice_nontax", true)).toBe(false);
    expect(effectiveDocumentTaxOn("purchase_return_nontax", true)).toBe(false);
    expect(effectiveDocumentTaxOn("purchase_invoice", false)).toBe(false);
    expect(effectiveDocumentTaxOn("purchase_invoice", undefined)).toBe(true);
    const locked = lockPurchaseLineTax("purchase_invoice_nontax", {
      taxRate: 18,
      rateDesc: "18%",
      furtherTax: 5,
      extraTax: 2,
      fedPayable: 1,
      qty: 2,
      rate: 10,
    });
    expect(locked.taxRate).toBe(0);
    expect(locked.furtherTax).toBe(0);
    expect(locked.extraTax).toBe(0);
    expect(locked.fedPayable).toBe(0);
    expect(locked.qty).toBe(2);
  });

  it("DUP-033 DUP-034 DUP-037 copies a line under the source without reusing its id", () => {
    const lines = [
      { clientId: "line-0", itemId: "item-a", qty: 2, rate: 125, taxRate: 18, hsCode: "1111", discount: 1 },
      { clientId: "line-1", itemId: "item-b", qty: 1, rate: 9, taxRate: 0, hsCode: "", discount: 0 },
    ];
    const next = duplicateLineBelow(lines, "line-0", "line-2");
    expect(next).toHaveLength(3);
    expect(next?.map((line) => line.clientId)).toEqual(["line-0", "line-2", "line-1"]);
    expect(next?.[1]).toMatchObject({ itemId: "item-a", qty: 2, rate: 125, hsCode: "1111", discount: 1 });
    expect(next?.[0]).toEqual(lines[0]);
    expect(lines).toHaveLength(2);
    const kept = next!.filter((line) => line.clientId !== "line-0");
    expect(kept[0]).toMatchObject({ clientId: "line-2", itemId: "item-a", rate: 125 });
    expect(duplicateLineBelow(lines, "missing", "line-9")).toBeNull();
  });

  it("DUP-003 MNY-001 keeps independent duplicate rates and a balanced payable", () => {
    const totals = lineTotals(
      [
        { qty: 2, rate: 100, taxRate: 18, discount: 0 },
        { qty: 2, rate: 150, taxRate: 18, discount: 0 },
      ],
      true,
      0,
    );
    expect(totals.subtotal).toBe(500);
    expect(totals.salesTax).toBe(90);
    expect(totals.grandTotal).toBe(590);
    const single = lineTotals([{ qty: 2, rate: 100, taxRate: 18 }], true, 0);
    expect(single).toMatchObject({ subtotal: 200, salesTax: 36, grandTotal: 236 });
    const headerOff = lineTotals([{ qty: 2, rate: 100, taxRate: 18 }], true, 20);
    expect(headerOff).toMatchObject({ subtotal: 200, salesTax: 36, grandTotal: 216 });
    expect(ledgerAmounts({ subtotal: 200, taxAmount: 36, discount: 20 })).toEqual({ net: 180, tax: 36 });
    const lineOff = lineTotals([{ qty: 2, rate: 100, taxRate: 18, discount: 10 }], true, 0);
    expect(lineOff.subtotal).toBe(190);
    expect(lineOff.salesTax).toBeCloseTo(34.2);
    expect(lineOff.grandTotal).toBeCloseTo(224.2);
    const journal = ledgerAmounts({ subtotal: totals.subtotal, taxAmount: totals.taxAmount, discount: 0 });
    expect(journal.net + journal.tax).toBe(totals.grandTotal);
    const nontax = lineTotals([{ qty: 2, rate: 100, taxRate: 18, furtherTax: 4 }], false, 0);
    expect(nontax.taxAmount).toBe(0);
    expect(nontax.grandTotal).toBe(200);
    const discounted = lineTotals([{ qty: 1, rate: 100, taxRate: 0, discount: 10 }], true, 5);
    expect(discounted.subtotal).toBe(90);
    expect(discounted.grandTotal).toBe(85);
  });

  it("STK-001 GRN and PI both receive unless a posted chain already moved stock the same way", () => {
    expect(stockDirection("purchase_order")).toBeNull();
    expect(stockDirection("goods_receipt")).toBe("in");
    expect(stockDirection("purchase_invoice")).toBe("in");
    expect(stockDirection("import_purchase")).toBe("in");
    expect(stockDirection("purchase_return")).toBe("out");
    expect(stockDirection("purchase_return_nontax")).toBe("out");
    expect(chainAlreadyMovedStock({ type: "purchase_invoice" }, [])).toBe(false);
    expect(
      chainAlreadyMovedStock({ type: "purchase_invoice" }, [{ type: "goods_receipt", status: "posted" }]),
    ).toBe(true);
    expect(
      chainAlreadyMovedStock({ type: "purchase_invoice" }, [{ type: "goods_receipt", status: "draft" }]),
    ).toBe(false);
    expect(
      chainAlreadyMovedStock({ type: "purchase_return" }, [{ type: "purchase_invoice", status: "posted" }]),
    ).toBe(false);
    expect(PREFIX.purchase_order).toBe("PO");
    expect(PREFIX.purchase_return_nontax).toBe("NPR");
    expect(DOCUMENT_META.purchase_order.stock).toBeUndefined();
    expect(DOCUMENT_META.purchase_return.stock).toBe("out");
  });

  it("LIF-001 a posted purchase document can be updated and cannot be posted again", () => {
    const posted = { status: "posted", fbrStatus: "draft", cancelled: false };
    expect(documentMutationError(posted, "post")).toMatch(/already posted/);
    expect(documentMutationError(posted, "update")).toBeNull();
    expect(documentMutationError({ status: "draft", fbrStatus: "draft", cancelled: false }, "update")).toMatch(/Only posted/);
    expect(documentMutationError({ status: "posted", fbrStatus: "draft", cancelled: true }, "update")).toMatch(/Cancelled/);
  });

  it("VAL-001 review rules accept a zero rate and reject a blank line", () => {
    const base = {
      type: "purchase_invoice",
      action: "post" as const,
      date: "2026-10-24",
      partyId: "vendor-1",
      taxOn: true,
      discount: 0,
      lines: [{ itemId: "a", itemCode: "", description: "Bolt", uomCode: "pcs", qty: 1, rate: 0, taxRate: 0, hsCode: "" }],
    };
    expect(basicInvoiceIssues(base)).toEqual([]);
    expect(
      basicInvoiceIssues({ ...base, lines: [{ ...base.lines[0], qty: 1_000_000_000_000 }] }).some(
        (issue) => issue.code === "line_qty_limit",
      ),
    ).toBe(true);
    expect(basicInvoiceIssues({ ...base, lines: [{ ...base.lines[0], qty: 0 }] })[0]?.field).toBe("qty");
    expect(basicInvoiceIssues({ ...base, lines: [{ ...base.lines[0], rate: -1 }] })[0]?.field).toBe("rate");
    expect(basicInvoiceIssues({ ...base, lines: [{ ...base.lines[0], description: "  " }] })[0]?.field).toBe("productDescription");
    expect(basicInvoiceIssues({ ...base, partyId: "" })[0]?.field).toBe("partyId");
    expect(basicInvoiceIssues({ ...base, discount: 50 })[0]?.field).toBe("discount");
  });

  it("CAT-020 CAT-021 rejects a bad CNIC and a blank vendor name", () => {
    const vendor = {
      kind: "vendor" as const,
      name: "A-V1",
      ntn: "",
      strn: "",
      phone: "",
      address: "",
      registrationType: "Unregistered" as const,
    };
    expect(partySchema.safeParse({ ...vendor, cnic: "123" }).success).toBe(false);
    expect(partySchema.safeParse({ ...vendor, cnic: "1234567890123" }).success).toBe(true);
    expect(partySchema.safeParse({ ...vendor, cnic: "" }).success).toBe(true);
    expect(partySchema.safeParse({ ...vendor, name: "   " }).success).toBe(false);
  });
});
