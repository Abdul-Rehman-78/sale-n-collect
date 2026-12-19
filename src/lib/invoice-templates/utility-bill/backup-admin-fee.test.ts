import { describe, expect, it } from "vitest";
import { BACKUP_BILL_TEMPLATE_ID, billDefaultConfigFor, utilityBillConfigFrom } from "@/lib/invoice-templates/utility-bill/config";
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

function resolveBackup(values: Record<string, string | number> = {}, adminFee = 500) {
  return resolveUtilityBill({
    templateId: BACKUP_BILL_TEMPLATE_ID,
    values: {
      "doc.date": "2026-12-01",
      "meter.previousReading": 243654,
      "meter.currentReading": 247423,
      ...values,
    },
    openedKeys: new Set(),
    creationDate: "2026-12-01",
    party,
    config: { ...billDefaultConfigFor(BACKUP_BILL_TEMPLATE_ID), adminFee },
  });
}

describe("backup bill administrative fee (PKR)", () => {
  it("takes the company's fee and charges it after the due date, not within it", () => {
    const r = resolveBackup();
    expect(r.calc.adminFee).toBe(500);
    expect(r.calc.lateSurcharge).toBe(500);
    expect(r.calc.payableAfterDueDate).toBe(r.calc.totalPayable + 500);
    expect(r.calc.totalPayable).toBe(r.calc.currentBill + r.calc.arrears + r.calc.adjustment);
  });

  it("uses a fee typed on the bill over the company default", () => {
    const r = resolveBackup({ "totals.adminFee": 750 });
    expect(r.calc.adminFee).toBe(750);
    expect(r.calc.payableAfterDueDate).toBe(r.calc.totalPayable + 750);
  });

  it("shows the company fee on the card and keeps it out of the percentage surcharge", () => {
    const r = resolveBackup();
    expect(r.effective("totals.adminFee")).toBe("500");
    expect(BACKUP_BILL_MANIFEST.inputs.some((input) => input.key === "totals.lateSurchargePercent")).toBe(false);
  });

  it("keeps the typed arrears out of the administrative fee", () => {
    const r = resolveBackup({ "totals.arrears": 1200 });
    expect(r.calc.arrears).toBe(1200);
    expect(r.calc.adminFee).toBe(500);
    expect(r.calc.totalPayable).toBe(r.calc.currentBill + 1200 + r.calc.adjustment);
  });

  it("prints the bill's arrears on the backup bill", () => {
    const render = (arrears: number) => {
      const resolution = resolveBackup({ "totals.arrears": arrears });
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
      return (data.totals as { arrearsBalance: string }).arrearsBalance;
    };
    expect(render(30000)).toBe("30,000");
    expect(render(0)).not.toBe("30,000");
  });

  it("reads and writes the fee in company settings", () => {
    const config = utilityBillConfigFrom({ adminFee: 300 }, BACKUP_BILL_TEMPLATE_ID);
    expect(config.adminFee).toBe(300);
    expect(utilityBillConfigFrom({}, BACKUP_BILL_TEMPLATE_ID).adminFee).toBe(0);
  });
});
