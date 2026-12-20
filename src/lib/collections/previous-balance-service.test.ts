import { describe, expect, it } from "vitest";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "./invoice-html";
import { previousBalanceItemSchema } from "./recurring/validation";
import { DEFAULT_TEMPLATE_LAYOUT } from "./templates";
import {
  normalizePreviousBalanceItems,
  PREVIOUS_BALANCE_SERVICE_MAX,
  previousBalanceLineDescription,
  validatePreviousBalanceItems,
} from "./previous-balance";

function invoice(previousBalanceItems: CollectionInvoicePrintData["previousBalanceItems"]): CollectionInvoicePrintData {
  const previousBalance = (previousBalanceItems ?? []).reduce((sum, item) => sum + item.amount, 0);
  return {
    invoiceNo: "COL-44",
    templateId: "standard",
    type: "standard",
    issueDate: "2026-12-03",
    dueDate: "2026-12-03",
    partyName: "Agha Bazaid Khan",
    contactName: "",
    subtotal: 7000,
    tax: 0,
    previousBalance,
    previousBalanceItems,
    total: 7000 + previousBalance,
    version: 1,
    status: "final",
    lines: [{ description: "Retainership Fee (Service period: December 2026)", qty: 1, rate: 7000, amount: 7000 }],
    company: { name: "Amekit Sales and Collect", address: "Lahore", phone: "", secondaryPhone: "", logoUrl: "" },
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showBankDetails: false, terms: "", headerText: "", footerText: "" },
    flyer: null,
  };
}

describe("previous balance service", () => {
  it("keeps the service through the recurring plan schema (zod would otherwise strip it)", () => {
    const parsed = previousBalanceItemSchema.parse({ month: "2026-11", amount: 12000, service: "  Air freight " });
    expect(parsed).toEqual({ month: "2026-11", amount: 12000, service: "Air freight" });
    const blank = previousBalanceItemSchema.parse({ month: "2026-10", amount: 34000 });
    expect(blank.service).toBeUndefined();
  });

  it("keeps a trimmed per-month service and drops blank ones", () => {
    const items = normalizePreviousBalanceItems([
      { month: "2026-10", amount: 80000, service: "  Retainership Fee  " },
      { month: "2026-09", amount: 8000, service: "   " },
    ]);
    expect(items).toEqual([
      { month: "2026-10", amount: 80000, service: "Retainership Fee" },
      { month: "2026-09", amount: 8000 },
    ]);
  });

  it("validates the service length against the cap", () => {
    const tooLong = "x".repeat(PREVIOUS_BALANCE_SERVICE_MAX + 1);
    const result = validatePreviousBalanceItems([{ month: "2026-10", amount: 100, service: tooLong }], "2026-12");
    expect(result.ok).toBe(false);

    const ok = validatePreviousBalanceItems([{ month: "2026-10", amount: 100, service: "Support" }], "2026-12");
    expect(ok).toEqual({ ok: true, items: [{ month: "2026-10", amount: 100, service: "Support" }], total: 100 });
  });

  it("uses the row's own service, or the current charge's service when blank", () => {
    expect(previousBalanceLineDescription("Retainership Fee (Service period: December 2026)", "2026-10", "Audit"))
      .toBe("Audit (Service period: October 2026)");
    expect(previousBalanceLineDescription("Retainership Fee (Service period: December 2026)", "2026-10"))
      .toBe("Retainership Fee (Service period: October 2026)");
  });

  it("groups previous rows under one titled, tinted header, with each row's own service", () => {
    const html = renderCollectionInvoiceHtml(invoice([
      { month: "2026-10", amount: 80000 },
      { month: "2026-09", amount: 8000, service: "Tax filing" },
    ]));
    // One titled header row sits above the tinted previous rows.
    expect(html.match(/<tr class="prev-head">/g)).toHaveLength(1);
    expect(html).toContain('<span class="prev-head-title">Previous balances</span>');
    expect(html.match(/class="prev-row"/g)).toHaveLength(2);
    // Each row's own service is the title; its month sits in the shared month column.
    expect(html).toContain('<div class="desc-title">Retainership Fee</div>');
    expect(html).toContain('<div class="desc-title">Tax filing</div>');
    expect(html).toContain('<td class="month-cell">October 2026</td>');
    expect(html).toContain('<td class="month-cell">September 2026</td>');
    expect(html).not.toContain("Previous balance</span>");
  });

  it("leaves current charges untinted when there is no previous balance", () => {
    const html = renderCollectionInvoiceHtml(invoice(undefined));
    expect(html).not.toContain('class="prev-head"');
    expect(html).not.toContain('class="prev-row"');
    expect(html).not.toContain('class="prev-row"');
  });
});
