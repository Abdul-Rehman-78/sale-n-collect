import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BillHistoryCard, isBillHistoryKey } from "@/components/sale-invoice/bill-history-card";
import { BACKUP_BILL_TEMPLATE_ID, billDefaultConfigFor } from "@/lib/invoice-templates/utility-bill/config";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";

const party: UtilityBillPartyData = {
  name: "MALIK & AZ LLP",
  cnic: "",
  ntn: "2018031634",
  address: "",
  houseNo: "",
  tariffCategory: "Commercial",
  meter: { number: "", type: "", previousReading: null },
};

function resolveWith(history: UtilityBillPartyData["history"]) {
  return resolveUtilityBill({
    templateId: BACKUP_BILL_TEMPLATE_ID,
    values: { "doc.date": "2026-12-01" },
    openedKeys: new Set(),
    creationDate: "2026-12-01",
    party: { ...party, history },
    config: billDefaultConfigFor(BACKUP_BILL_TEMPLATE_ID),
  });
}

function render(history: UtilityBillPartyData["history"]) {
  return renderToStaticMarkup(
    createElement(BillHistoryCard, { resolution: resolveWith(history), onChange: () => undefined }),
  );
}

describe("BillHistoryCard", () => {
  it("claims only the history manifest keys", () => {
    expect(isBillHistoryKey("history.0.month")).toBe(true);
    expect(isBillHistoryKey("meter.previousReading")).toBe(false);
  });

  it("shows the pending bills as table rows inside a collapsible card", () => {
    const html = render([
      { month: "Nov-26", pending: 15000, units: 3769 },
      { month: "Oct-26", pending: 9800, units: 2100 },
    ]);
    expect(html).toContain("History");
    // Open card: the count summary is hidden, the table shows the rows instead.
    expect(html).not.toContain("2 pending bills");
    expect(html).toContain("Pending (PKR)");
    expect(html).toContain('value="Nov-26"');
    expect(html).toContain('value="15,000"');
    expect(html).toContain('value="2100"');
    expect(html).not.toContain("No pending bills for this customer");
  });

  it("has no rows when nothing is pending", () => {
    const html = render([]);
    expect(html).toContain("No pending bills");
    // Collapsed when nothing is pending: the table is not rendered until the card is opened.
    expect(html).not.toContain("<table");
    expect(html).not.toContain('value="Nov-26"');
  });
});
