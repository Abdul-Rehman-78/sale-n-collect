import { describe, expect, it } from "vitest";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import { DEFAULT_TEMPLATE_LAYOUT } from "@/lib/collections/templates";

function invoice(overrides: Partial<CollectionInvoicePrintData> = {}): CollectionInvoicePrintData {
  return {
    invoiceNo: "COL-0042",
    templateId: "minimal",
    type: "standard",
    issueDate: "2026-12-07",
    dueDate: "2026-12-20",
    partyName: "Sample Client",
    contactName: "",
    subtotal: 3400,
    tax: 0,
    previousBalance: 17900,
    previousBalanceItems: [
      { month: "2026-11", amount: 7800 },
      { month: "2026-10", amount: 4500 },
      { month: "2026-09", amount: 5600 },
    ],
    payments: [
      { date: "2026-11-12", amount: 2000 },
      { date: "2026-12-03", amount: 1500 },
    ],
    total: 21300,
    version: 1,
    status: "final",
    lines: [{ description: "Netflix (Service period: December 2026)", qty: 1, rate: 3400, amount: 3400 }],
    company: { name: "Amekit Sales and Collect", address: "Lahore", phone: "", secondaryPhone: "", logoUrl: "" },
    layout: { ...DEFAULT_TEMPLATE_LAYOUT },
    flyer: null,
    ...overrides,
  };
}

describe("minimal invoice layout", () => {
  it("lists payments with their dates and shows the remaining previous balance", () => {
    const html = renderCollectionInvoiceHtml(invoice());
    expect(html).toContain('<span class="prev-head-title">Payments received</span>');
    expect(html).toContain('<td class="month-cell">12 Nov 2026</td>');
    expect(html).toContain('<td class="month-cell">03 Dec 2026</td>');
    expect(html).toContain('<td class="num amt">(2,000)</td>');
    expect(html).toContain('<td class="num amt">(1,500)</td>');
    expect(html).toContain("<span>Less payments received</span><span>(3,500)</span>");
    expect(html).toContain("<span>Remaining previous balance</span><span>14,400</span>");
    // Total due = remaining previous balance (14,400) + current charges (3,400).
    expect(html).toContain('<span class="grand-val">PKR 17,800</span>');
  });

  it("drops the previous-balances table and the amount-due block", () => {
    const html = renderCollectionInvoiceHtml(invoice());
    expect(html).not.toContain("PW Email Billing");
    expect(html).not.toContain("November 2026</td>");
    expect(html).not.toContain('class="amount-cell"');
    expect(html).toContain('<div class="band">');
    expect(html).toContain('<div class="label">Issue date</div>');
    expect(html).toContain('<div class="label">Due date</div>');
  });

  it("keeps the descriptive layout's header, footer and amount in words for the new total", () => {
    const html = renderCollectionInvoiceHtml(invoice());
    expect(html).toContain("System-generated document. No signature required.");
    expect(html).toContain("Seventeen Thousand Eight Hundred Rupees Only");
  });

  it("leaves the total unchanged when there are no payments", () => {
    const html = renderCollectionInvoiceHtml(invoice({ payments: [] }));
    expect(html).not.toContain("Payments received");
    expect(html).toContain('<span class="grand-val">PKR 21,300</span>');
  });

  it("does not change the Standard template", () => {
    const html = renderCollectionInvoiceHtml(invoice({ templateId: "standard" }));
    expect(html).toContain('class="amount-cell"');
    expect(html).not.toContain("Payments received");
    expect(html).toContain('<span class="grand-val">PKR 21,300</span>');
  });
});
