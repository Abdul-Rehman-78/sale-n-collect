import { describe, expect, it } from "vitest";
import {
  RENTAL_BILL_TEMPLATE_ID,
  UTILITY_BILL_TEMPLATE_ID,
  billDefaultConfigFor,
  isBillTemplateId,
} from "@/lib/invoice-templates/utility-bill/config";
import { RENTAL_BILL_MANIFEST } from "@/lib/invoice-templates/utility-bill/manifest";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";
import { renderBillPreviewHtml } from "@/lib/invoice-templates/utility-bill/preview-sample";
import { renderRentalBillSampleHtml } from "@/lib/invoice-templates/utility-bill/sample";
import { normalizeUtilityBillSettings, utilityBillSettingsInputFrom } from "@/lib/invoice-templates/utility-bill/settings";

const TENANT_PARTY: UtilityBillPartyData = {
  name: "Tenant One",
  cnic: "35202-2349171-7",
  ntn: "",
  address: "Street 4, Lahore",
  houseNo: "",
  tariffCategory: "",
  meter: { number: "", type: "", previousReading: null },
};

const COMPANY = { name: "Lake City", ntn: "7234288", strn: "", address: "13-KM Raiwind Road", province: "Punjab" };

describe("monthly rental bill template", () => {
  it("is a bill template with no meter inputs and an optional property number", () => {
    expect(isBillTemplateId(RENTAL_BILL_TEMPLATE_ID)).toBe(true);
    expect(isBillTemplateId(UTILITY_BILL_TEMPLATE_ID)).toBe(true);
    const keys = RENTAL_BILL_MANIFEST.inputs.map((input) => input.key);
    // Category is the customer tariff category (meter.type key); the readings are not asked.
    expect(keys.some((key) => key.startsWith("meter.") && key !== "meter.type")).toBe(false);
    expect(keys).not.toContain("doc.readingDate");
    // The property number and invoice number are optional inputs; the property prints only when filled in.
    expect(keys).toContain("buyer.houseNo");
    expect(keys).toContain("doc.number");
    expect(keys).toEqual(expect.arrayContaining(["doc.date", "doc.dueDate", "lines.rate"]));
  });

  it("prints without meter readings, HS code or electricity wording", () => {
    const html = renderRentalBillSampleHtml();
    expect(html).toContain("MONTHLY RENTAL BILL");
    expect(html).toContain("Property No.");
    for (const word of ["Meter", "HS Code", "kWh", "Electricity", "Reading Date", "Consumed"]) {
      expect(html).not.toContain(word);
    }
  });

  it("prints the rent totals without sales, further or income tax rows", () => {
    const html = renderRentalBillSampleHtml();
    for (const label of ["Sales Tax", "Further Tax", "Income Tax"]) {
      expect(html).not.toContain(label);
    }
    expect(html).toContain("Rent Charge");
    expect(html).toContain("Current Bill");
  });

  it("bills a monthly quantity of one at the typed rent with no sales tax", () => {
    const resolution = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: { "lines.rate": 45000, "doc.billingPeriod": "2026-11" },
      openedKeys: new Set(),
      creationDate: "2026-11-01",
      party: TENANT_PARTY,
      config: billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID),
    });
    expect(resolution.line.qty).toBe(1);
    expect(resolution.line.valueExSt).toBe(45000);
    expect(resolution.line.taxRate).toBe(0);
    expect(resolution.calc.salesTax).toBe(0);
    expect(resolution.calc.totalPayable).toBe(45000);
    expect(resolution.missing).toEqual([]);
  });

  it("leaves an unset company rent at zero, so the save rule (rent above zero) decides", () => {
    const resolution = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: { "doc.billingPeriod": "2026-11" },
      openedKeys: new Set(),
      creationDate: "2026-11-01",
      party: TENANT_PARTY,
      config: billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID),
    });
    expect(resolution.missing.some((label) => label.includes("Electricity tariff"))).toBe(false);
    expect(resolution.line.rate).toBe(0);
    expect(resolution.calc.totalPayable).toBe(0);
  });

  it("starts a new rental bill at zero even if company settings contain a stored rent rate", () => {
    const baseConfig = billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID);
    const configWithStoredRate = {
      ...baseConfig,
      electricity: { ...baseConfig.electricity, rate: 125000 },
    };
    const resolution = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: {},
      openedKeys: new Set(),
      creationDate: "2026-12-02",
      party: null,
      config: configWithStoredRate,
    });
    const rateState = resolution.states.find((s) => s.input.key === "lines.rate");
    expect(rateState?.hidden).toBe(false);
    expect(rateState?.effectiveValue).toBe("");
    expect(resolution.line.rate).toBe(0);
    expect(resolution.calc.currentBill).toBe(0);
    expect(resolution.calc.totalPayable).toBe(0);
    expect(resolution.calc.lateSurcharge).toBe(0);
    expect(resolution.calc.payableAfterDueDate).toBe(0);
    expect(resolution.missing).toContain("Monthly rent");
  });

  it("saves a typed property number back to the customer only for the rental bill", () => {
    const base = {
      values: { "buyer.houseNo": "Flat 4B", "lines.rate": 1000, "doc.billingPeriod": "2026-11" },
      openedKeys: new Set<string>(),
      creationDate: "2026-11-01",
      party: TENANT_PARTY,
    };
    const rental = resolveUtilityBill({ ...base, templateId: RENTAL_BILL_TEMPLATE_ID, config: billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID) });
    expect(rental.partyUpdates.houseNo).toBe("Flat 4B");
    expect(rental.partyUpdates.monthlyRent).toBe(1000);
    const electricity = resolveUtilityBill({
      ...base,
      templateId: UTILITY_BILL_TEMPLATE_ID,
      config: billDefaultConfigFor(UTILITY_BILL_TEMPLATE_ID),
    });
    expect(electricity.partyUpdates.houseNo).toBeUndefined();
    expect(electricity.partyUpdates.monthlyRent).toBeUndefined();
  });

  it("auto-fills monthly rent and property number from the selected client as visible fields", () => {
    const partyWithRent: UtilityBillPartyData = {
      ...TENANT_PARTY,
      houseNo: "C63",
      monthlyRent: 125000,
    };
    const resolution = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: { "doc.billingPeriod": "2026-12", "totals.adminFee": 12500 },
      openedKeys: new Set(),
      creationDate: "2026-12-02",
      party: partyWithRent,
      config: billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID),
    });
    const rateState = resolution.states.find((s) => s.input.key === "lines.rate");
    const houseState = resolution.states.find((s) => s.input.key === "buyer.houseNo");
    expect(rateState?.hidden).toBe(false);
    expect(rateState?.effectiveValue).toBe("125000");
    expect(houseState?.hidden).toBe(false);
    expect(houseState?.effectiveValue).toBe("C63");
    expect(resolution.line.rate).toBe(125000);
    expect(resolution.calc.currentBill).toBe(125000);
    expect(resolution.calc.adminFee).toBe(12500);
    expect(resolution.calc.lateSurcharge).toBe(12500);
    expect(resolution.calc.payableAfterDueDate).toBe(137500);
    expect(resolution.missing).toEqual([]);
    expect(resolution.partyUpdates).toEqual({});
  });

  it("records partyUpdates.monthlyRent only when the rent changes on a rental bill", () => {
    const partyWithRent: UtilityBillPartyData = {
      ...TENANT_PARTY,
      houseNo: "C63",
      monthlyRent: 125000,
    };
    const unchanged = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: { "lines.rate": 125000, "doc.billingPeriod": "2026-12" },
      openedKeys: new Set(),
      creationDate: "2026-12-02",
      party: partyWithRent,
      config: billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID),
    });
    expect(unchanged.partyUpdates.monthlyRent).toBeUndefined();

    const updated = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: { "lines.rate": 135000, "buyer.houseNo": "C64", "doc.billingPeriod": "2026-12" },
      openedKeys: new Set(),
      creationDate: "2026-12-02",
      party: partyWithRent,
      config: billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID),
    });
    expect(updated.line.rate).toBe(135000);
    expect(updated.partyUpdates.monthlyRent).toBe(135000);
    expect(updated.partyUpdates.houseNo).toBe("C64");
  });

  it("accepts an unset default rent in its settings, but the electricity tariff must stay positive", () => {
    const rentalInput = utilityBillSettingsInputFrom(billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID));
    expect(normalizeUtilityBillSettings(rentalInput, RENTAL_BILL_TEMPLATE_ID).ok).toBe(true);
    const electricityInput = utilityBillSettingsInputFrom(billDefaultConfigFor(UTILITY_BILL_TEMPLATE_ID));
    const unsetTariff = { ...electricityInput, electricity: { ...electricityInput.electricity, rate: 0 } };
    expect(normalizeUtilityBillSettings(unsetTariff, UTILITY_BILL_TEMPLATE_ID).ok).toBe(false);
  });

  it("starts the rental header with the logo at the top-left and the title centered", () => {
    expect(billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID).header).toEqual({
      logo: { x: 0, y: 1, widthMm: 25.4 },
      title: { x: 37, y: 1, scale: 1 },
    });
  });

  it("rejects header positions and sizes outside the page", () => {
    const input = utilityBillSettingsInputFrom(billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID));
    const tooWide = { ...input, header: { logo: { x: 0, y: 1, widthMm: 80 }, title: { x: 37, y: 1, scale: 1 } } };
    expect(normalizeUtilityBillSettings(tooWide, RENTAL_BILL_TEMPLATE_ID).ok).toBe(false);
    const offPage = { ...input, header: { logo: { x: 300, y: 1, widthMm: 23 }, title: { x: 37, y: 1, scale: 1 } } };
    expect(normalizeUtilityBillSettings(offPage, RENTAL_BILL_TEMPLATE_ID).ok).toBe(false);
  });

  it("prints the dragged logo and title positions and sizes", () => {
    const config = {
      ...billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID),
      header: { logo: { x: 50, y: 2, widthMm: 30 }, title: { x: 10, y: 3, scale: 1.2 } },
    };
    const html = renderBillPreviewHtml(config, COMPANY, RENTAL_BILL_TEMPLATE_ID);
    expect(html).toContain("--logo-x: 50mm");
    expect(html).toContain("--logo-w: 30mm");
    expect(html).toContain("--title-x: 10mm");
    expect(html).toContain("--title-w: 144mm");
    expect(html).toContain("--title-scale: 1.2");
  });

  it("adds drag handles only to the editor preview, never to the printed bill", () => {
    const config = billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID);
    expect(renderBillPreviewHtml(config, COMPANY, RENTAL_BILL_TEMPLATE_ID, { interactive: true })).toContain("bh-handle");
    expect(renderBillPreviewHtml(config, COMPANY, RENTAL_BILL_TEMPLATE_ID)).not.toContain("bh-handle");
    expect(renderRentalBillSampleHtml()).not.toContain("<script");
  });

  it("renders a live preview for the rental bill with its own sample", () => {
    const html = renderBillPreviewHtml(billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID), COMPANY, RENTAL_BILL_TEMPLATE_ID);
    expect(html).toContain("MONTHLY RENTAL BILL");
    expect(html).not.toContain("Meter No.");
  });
});

describe("rental bill administrative fee", () => {
  it("charges the company default admin fee in PKR after the due date, with no percentage input", () => {
    const config = { ...billDefaultConfigFor(RENTAL_BILL_TEMPLATE_ID), adminFee: 2000 };
    const resolution = resolveUtilityBill({
      templateId: RENTAL_BILL_TEMPLATE_ID,
      values: { "doc.billingPeriod": "2026-12" },
      openedKeys: new Set(),
      creationDate: "2026-12-02",
      party: { ...TENANT_PARTY, monthlyRent: 125000 },
      config,
    });
    expect(resolution.calc.adminFee).toBe(2000);
    expect(resolution.calc.lateSurcharge).toBe(2000);
    expect(resolution.calc.payableAfterDueDate).toBe(resolution.calc.totalPayable + 2000);
    expect(RENTAL_BILL_MANIFEST.inputs.some((input) => input.key === "totals.lateSurchargePercent")).toBe(false);
    expect(RENTAL_BILL_MANIFEST.inputs.some((input) => input.key === "totals.adminFee")).toBe(true);
  });
});
