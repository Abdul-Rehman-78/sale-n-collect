import { describe, expect, it } from "vitest";
import { BACKUP_BILL_TEMPLATE_ID, billDefaultConfigFor } from "@/lib/invoice-templates/utility-bill/config";
import { pendingBillHistoryRows, PENDING_HISTORY_MAX_ROWS } from "@/lib/invoice-templates/utility-bill/pending-history";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";
import { buildUtilityBillRenderData } from "@/lib/invoice-templates/utility-bill/render";
import { BACKUP_BILL_MANIFEST } from "@/lib/invoice-templates/utility-bill/manifest";

const party: UtilityBillPartyData = {
  name: "MALIK & AZ LLP",
  cnic: "",
  ntn: "2018031634",
  address: "",
  houseNo: "",
  tariffCategory: "Commercial",
  meter: { number: "", type: "", previousReading: null },
};

function resolveBackup(partyData: UtilityBillPartyData | null, values: Record<string, string | number> = {}) {
  return resolveUtilityBill({
    templateId: BACKUP_BILL_TEMPLATE_ID,
    values: { "doc.date": "2026-12-01", ...values },
    openedKeys: new Set(),
    creationDate: "2026-12-01",
    party: partyData,
    config: billDefaultConfigFor(BACKUP_BILL_TEMPLATE_ID),
  });
}

describe("pendingBillHistoryRows", () => {
  it("lists the bills still owed, newest month first, formatted as printed", () => {
    const rows = pendingBillHistoryRows([
      { billingPeriod: "2026-09", outstanding: 4200.4, consumedUnits: 610.2 },
      { billingPeriod: "2026-11", outstanding: 15000, consumedUnits: 3769 },
      { billingPeriod: "2026-10", outstanding: 9800, consumedUnits: 2100 },
    ]);
    expect(rows).toEqual([
      { month: "Nov-26", pending: 15000, units: 3769 },
      { month: "Oct-26", pending: 9800, units: 2100 },
      { month: "Sep-26", pending: 4200, units: 610 },
    ]);
  });

  it("leaves out bills with nothing owed and bills without a billing month", () => {
    const rows = pendingBillHistoryRows([
      { billingPeriod: "2026-10", outstanding: 0, consumedUnits: 500 },
      { billingPeriod: "2026-09", outstanding: 0.001, consumedUnits: 400 },
      { billingPeriod: "", outstanding: 800, consumedUnits: 100 },
      { billingPeriod: "2026-08", outstanding: 700, consumedUnits: 90 },
    ]);
    expect(rows).toEqual([{ month: "Aug-26", pending: 700, units: 90 }]);
  });

  it("keeps only the newest rows the bill table has room for", () => {
    const candidates = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"].map((billingPeriod) => ({
      billingPeriod,
      outstanding: 100,
      consumedUnits: 10,
    }));
    const rows = pendingBillHistoryRows(candidates);
    expect(rows).toHaveLength(PENDING_HISTORY_MAX_ROWS);
    expect(rows.map((row) => row.month)).toEqual(["May-26", "Apr-26", "Mar-26"]);
  });

  it("returns no rows when nothing is pending", () => {
    expect(pendingBillHistoryRows([])).toEqual([]);
  });
});

describe("backup bill history inputs", () => {
  const pendingRows = [
    { month: "Nov-26", pending: 15000, units: 3769 },
    { month: "Oct-26", pending: 9800, units: 2100 },
  ];

  it("fills the history rows from the customer's pending bills, newest first", () => {
    const resolution = resolveBackup({ ...party, history: pendingRows });
    expect(resolution.effective("history.0.month")).toBe("Nov-26");
    expect(resolution.effective("history.0.pending")).toBe("15,000");
    expect(resolution.effective("history.0.units")).toBe("3769");
    expect(resolution.effective("history.1.month")).toBe("Oct-26");
    expect(resolution.effective("history.2.month")).toBe("");
  });

  it("leaves every history row empty when the customer has no pending bills", () => {
    const resolution = resolveBackup({ ...party, history: [] });
    for (let i = 0; i < PENDING_HISTORY_MAX_ROWS; i += 1) {
      expect(resolution.effective(`history.${i}.month`)).toBe("");
      expect(resolution.effective(`history.${i}.pending`)).toBe("");
      expect(resolution.effective(`history.${i}.units`)).toBe("");
    }
  });

  it("keeps a row the user typed over the system value", () => {
    const resolution = resolveBackup({ ...party, history: pendingRows }, { "history.0.month": "Sep-26" });
    expect(resolution.effective("history.0.month")).toBe("Sep-26");
    expect(resolution.effective("history.0.pending")).toBe("15,000");
  });

  it("shows the history inputs on the form even when they are filled from the system", () => {
    const resolution = resolveBackup({ ...party, history: pendingRows });
    const state = resolution.states.find((s) => s.input.key === "history.0.pending");
    expect(state?.hidden).toBe(false);
    expect(state?.autoValue).toBe("15,000");
    expect(BACKUP_BILL_MANIFEST.inputs.find((input) => input.key === "history.0.month")?.auto).toEqual({
      from: "party.history.0.month",
    });
  });

  it("prints only the rows that have something in them", () => {
    const resolution = resolveBackup({ ...party, history: pendingRows });
    const data = buildUtilityBillRenderData({
      templateId: BACKUP_BILL_TEMPLATE_ID,
      number: "SI-0100",
      fbrInvoiceNumber: "",
      fbrQrDataUrl: "",
      seller: { name: "Seller", ntn: "1234567", strn: "", address: "", province: "" },
      buyer: { name: party.name, cnicOrNtn: party.ntn, address: "", houseNo: "", tariffCategory: "Commercial" },
      resolution,
      config: billDefaultConfigFor(BACKUP_BILL_TEMPLATE_ID),
    });
    expect(data.history).toEqual([
      { month: "Nov-26", pending: "15,000", units: "3769" },
      { month: "Oct-26", pending: "9,800", units: "2100" },
    ]);
  });
});
