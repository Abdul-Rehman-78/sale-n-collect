import { describe, expect, it } from "vitest";
import {
  formatPreviousBalanceBanner,
  formatPreviousBalanceNote,
  isValidPreviousBalanceMonth,
  previousMonthOptions,
  validatePreviousBalanceItems,
} from "./previous-balance";
import { validateReceivableForm } from "./receivable-form";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "./invoice-html";
import { DEFAULT_TEMPLATE_LAYOUT } from "./templates";

function sampleInvoice(overrides: Partial<CollectionInvoicePrintData> = {}): CollectionInvoicePrintData {
  return {
    invoiceNo: "COL-0099",
    templateId: "standard",
    type: "standard",
    issueDate: "2027-01-01",
    dueDate: "2027-01-15",
    partyName: "Acme Client",
    contactName: "",
    subtotal: 5000,
    tax: 0,
    previousBalance: 15000,
    previousBalanceItems: [
      { month: "2026-12", amount: 6000 },
      { month: "2026-11", amount: 5000 },
      { month: "2026-10", amount: 4000 },
    ],
    total: 20000,
    version: 1,
    status: "final",
    lines: [{ description: "Monthly Retainer (Service period: January 2027)", qty: 1, rate: 5000, amount: 5000 }],
    company: { name: "Amekit Sales and Collect", address: "Lahore", phone: "", secondaryPhone: "", logoUrl: "" },
    layout: { ...DEFAULT_TEMPLATE_LAYOUT },
    flyer: null,
    ...overrides,
  };
}

describe("previous balance month rules", () => {
  it("excludes current and future months relative to the billing/invoice month", () => {
    expect(isValidPreviousBalanceMonth("2026-12", "2027-01")).toBe(true);
    expect(isValidPreviousBalanceMonth("2027-01", "2027-01")).toBe(false);
    expect(isValidPreviousBalanceMonth("2027-02", "2027-01")).toBe(false);

    const janOptions = previousMonthOptions("2027-01", 3);
    expect(janOptions.map((o) => o.value)).toEqual(["2026-12", "2026-11", "2026-10"]);

    const decOptions = previousMonthOptions("2026-12", 2);
    expect(decOptions.map((o) => o.value)).toEqual(["2026-11", "2026-10"]);
  });

  it("validates multiple previous months, sorts newest-first, and rejects current/future/duplicates", () => {
    const ok = validatePreviousBalanceItems(
      [
        { month: "2026-10", amount: 4000 },
        { month: "2026-12", amount: 6000 },
        { month: "2026-11", amount: 5000 },
      ],
      "2027-01",
    );
    expect(ok).toEqual({
      ok: true,
      items: [
        { month: "2026-12", amount: 6000 },
        { month: "2026-11", amount: 5000 },
        { month: "2026-10", amount: 4000 },
      ],
      total: 15000,
    });

    const currentMonthErr = validatePreviousBalanceItems([{ month: "2027-01", amount: 5000 }], "2027-01");
    expect(currentMonthErr.ok).toBe(false);

    const dupErr = validatePreviousBalanceItems(
      [
        { month: "2026-11", amount: 3000 },
        { month: "2026-11", amount: 2000 },
      ],
      "2027-01",
    );
    expect(dupErr.ok).toBe(false);
  });

  it("validates previousBalanceItems inside receivable form against invoiceDate", () => {
    const base = {
      partyName: "Acme Client",
      contactPhone: "03001234567",
      description: "Retainer",
      amountTotal: 5000,
      invoiceDate: "2026-12-03",
      dueDate: "2026-12-15",
    };
    const bad = validateReceivableForm({
      ...base,
      previousBalanceItems: [{ month: "2026-12", amount: 10000 }],
    });
    expect(bad.ok).toBe(false);

    const good = validateReceivableForm({
      ...base,
      previousBalanceItems: [
        { month: "2026-11", amount: 6000 },
        { month: "2026-10", amount: 4000 },
      ],
    });
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.value.previousBalance).toBe(10000);
      expect(good.value.previousBalanceItems).toEqual([
        { month: "2026-11", amount: 6000 },
        { month: "2026-10", amount: 4000 },
      ]);
    }
  });

  it("formats clear single-month and multi-month invoice notes and banners", () => {
    expect(formatPreviousBalanceNote([{ month: "2026-11", amount: 10000 }])).toBe(
      "This invoice includes a previous balance for November 2026 (PKR 10,000).",
    );
    expect(
      formatPreviousBalanceNote([
        { month: "2026-12", amount: 6000 },
        { month: "2026-11", amount: 5000 },
        { month: "2026-10", amount: 4000 },
      ]),
    ).toBe(
      "This invoice includes previous balances for December 2026 (PKR 6,000), November 2026 (PKR 5,000), and October 2026 (PKR 4,000).",
    );
    expect(
      formatPreviousBalanceBanner(
        [
          { month: "2026-12", amount: 6000 },
          { month: "2026-11", amount: 5000 },
        ],
        11000,
      ),
    ).toBe("Includes previous balance for Dec 2026, Nov 2026 (PKR 11,000)");
  });

  it("renders previous balance months as line items and sums them in the totals block", () => {
    const html = renderCollectionInvoiceHtml(sampleInvoice());
    expect(html).toContain("Monthly Retainer");
    expect(html).toContain('<td class="month-cell">January 2027</td>');
    expect(html).not.toContain("· January 2027");
    // All months sit in one untitled column, on the same row as the amount.
    expect(html).toContain('<th class="month-col-head" aria-label="Month"></th>');
    expect(html).not.toContain('<th class="month-col-head">Previous balances</th>');
    expect(html).toContain('<td class="month-cell">December 2026</td>');
    expect(html).toContain('<td class="month-cell">November 2026</td>');
    expect(html).toContain('<td class="month-cell">October 2026</td>');
    expect(html).toContain('<td class="month-cell">January 2027</td>');
    expect(html).not.toContain('<div class="words prev-months">');
    expect(html).not.toContain('<div class="desc-period">December 2026</div>');
    expect(html).not.toContain("Service period:");
    expect(html).toContain("Previous balances");
    expect(html).not.toContain("December + November + October");
    expect(html).toContain("15,000");
    expect(html).toContain("PKR 20,000");
    // The descriptive note is not printed on the default invoice.
    expect(html).not.toContain("This invoice includes previous balances");
    expect(html).not.toContain('class="prev-note"');

    const salesHtml = renderCollectionInvoiceHtml(sampleInvoice({ templateId: "sales_standard" }));
    expect(salesHtml).toContain("Monthly Retainer (Service period: December 2026)");
    expect(salesHtml).toContain("Monthly Retainer (Service period: November 2026)");
    expect(salesHtml).toContain("Monthly Retainer (Service period: October 2026)");
    expect(salesHtml).toContain("Previous balances");
    expect(salesHtml).not.toContain("December + November + October");
    expect(salesHtml).toContain("<strong>Note:</strong>");
  });
});
