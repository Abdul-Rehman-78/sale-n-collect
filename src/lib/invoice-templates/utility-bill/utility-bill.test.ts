import { describe, expect, it } from "vitest";
import { formatBillDate, formatBillingPeriod, formatMoney, formatRate, roundPaisa, roundRupees } from "@/lib/invoice-templates/utility-bill/format";
import {
  UTILITY_BILL_DEFAULT_CONFIG,
  parseBillConfigSnapshot,
  serializeBillConfig,
  utilityBillConfigFrom,
} from "@/lib/invoice-templates/utility-bill/config";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";
import { buildUtilityBillRenderData, renderUtilityBillHtml } from "@/lib/invoice-templates/utility-bill/render";
import { pdfPageCount } from "@/lib/invoice-templates/utility-bill/pdf-pages";
import { fbrInvoiceQrDataUrl, pngDimensions } from "@/lib/invoice-templates/utility-bill/qr";
import { UTILITY_BILL_MANIFEST } from "@/lib/invoice-templates/utility-bill/manifest";
import { resolveInvoiceTemplateSave } from "@/lib/invoice-templates/save";

/** The reference bill (130-M1 elec.pdf). */
const referenceParty: UtilityBillPartyData = {
  name: "IRFANAHMAD",
  cnic: "35202-2349171-7",
  ntn: "",
  address: "",
  houseNo: "130-M1",
  tariffCategory: "Residential",
  meter: { number: "", type: "", previousReading: null },
};

const referenceValues = {
  "doc.billingPeriod": "2026-10",
  "doc.readingDate": "2026-10-26",
  "meter.number": "202013004008",
  "meter.previousReading": 38006,
  "meter.currentReading": 38731,
  // The bill's authoritative energy charge (725 kWh x 57.97 is 42,028.25 by rate alone).
  "lines.valueExSt": 42030,
};

function resolveReference(overrides: Record<string, string | number | undefined> = {}) {
  return resolveUtilityBill({
    values: { ...referenceValues, "doc.date": "2026-11-01", ...overrides },
    openedKeys: new Set(),
    creationDate: "2026-11-01",
    party: referenceParty,
    config: UTILITY_BILL_DEFAULT_CONFIG,
  });
}

describe("format", () => {
  it("formats money in whole rupees with separators", () => {
    expect(formatMoney(42030)).toBe("42,030");
    expect(formatMoney(7565.4)).toBe("7,565");
    expect(formatMoney(49595.5)).toBe("49,596");
    expect(formatMoney(-1500)).toBe("-1,500");
    expect(formatMoney(0)).toBe("0");
  });

  it("formats rates with up to two decimals", () => {
    expect(formatRate(57.97)).toBe("57.97");
    expect(formatRate(58)).toBe("58");
    expect(formatRate(12.5)).toBe("12.5");
  });

  it("formats bill dates and billing periods", () => {
    expect(formatBillDate("2026-11-01")).toBe("01-Nov-2026");
    expect(formatBillDate("2026-02-30")).toBe("");
    expect(formatBillingPeriod("2026-10")).toBe("Oct-26");
    expect(formatBillingPeriod("2026-13")).toBe("");
  });

  it("rounds rupees half away from zero and paisa without drift", () => {
    expect(roundRupees(4215.575)).toBe(4216);
    expect(roundRupees(7565.4)).toBe(7565);
    expect(roundPaisa(42028.25)).toBe(42028.25);
  });
});

describe("config", () => {
  it("uses defaults for missing or malformed stored values", () => {
    const config = utilityBillConfigFrom({ dueDays: "abc", lateSurchargePercent: -1, electricity: { rate: "57.97" } });
    expect(config.dueDays).toBe(15);
    expect(config.lateSurchargePercent).toBe(10);
    expect(config.electricity.rate).toBe(57.97);
    expect(config.bankAccounts.length).toBe(1);
  });

  it("uses stored bank accounts when present", () => {
    const config = utilityBillConfigFrom({
      bankAccounts: [{ bankName: "HBL", accountTitle: "Acme", branchCode: "1", accountNo: "", iban: "PK00HBL1" }],
    });
    expect(config.bankAccounts).toEqual([{ bankName: "HBL", accountTitle: "Acme", branchCode: "1", accountNo: "", iban: "PK00HBL1" }]);
  });
});

describe("resolveUtilityBill: reference bill", () => {
  it("reproduces the reference totals", () => {
    const r = resolveReference();
    expect(r.issues).toEqual([]);
    expect(r.missing).toEqual([]);
    expect(r.calc.consumedUnits).toBe(725);
    expect(r.calc.qty).toBe(725);
    expect(r.calc.valueExSt).toBe(42030);
    expect(r.calc.salesTax).toBe(7565.4);
    expect(r.calc.currentBill).toBe(49595);
    expect(r.calc.totalPayable).toBe(49595);
    expect(r.calc.lateSurcharge).toBe(4203);
    expect(r.calc.payableAfterDueDate).toBe(53798);
  });

  it("derives the due date from the invoice date and company due days", () => {
    const r = resolveReference();
    expect(r.columns.dueDate).toBe("2026-11-16");
    expect(r.columns.billingPeriod).toBe("2026-10");
  });

  it("hides inputs filled from company and party data, shows the rest", () => {
    const r = resolveReference();
    const visible = r.visible.map((s) => s.input.key);
    expect(visible).toContain("meter.currentReading");
    expect(visible).toContain("lines.valueExSt");
    expect(visible).toContain("doc.dueDate");
    expect(visible).toContain("lines.qty");
    expect(visible).toContain("lines.salesTax");
    expect(visible).not.toContain("lines.description");
    expect(r.autoFilled.map((s) => s.input.key)).not.toContain("buyer.houseNo");
  });

  it("uses the customer's last meter reading when the bill does not type one", () => {
    const r = resolveUtilityBill({
      values: { "doc.billingPeriod": "2026-10", "meter.currentReading": 38731, "doc.readingDate": "2026-10-26", "meter.number": "202013004008" },
      openedKeys: new Set(),
      creationDate: "2026-11-01",
      party: { ...referenceParty, meter: { number: "202013004008", type: "", previousReading: 38006 } },
      config: UTILITY_BILL_DEFAULT_CONFIG,
    });
    expect(r.readings.previousReading).toBe(38006);
    expect(r.readings.consumedUnits).toBe(725);
  });
});

describe("resolveUtilityBill: validation", () => {
  it("rejects a current reading below the previous reading", () => {
    const r = resolveReference({ "meter.currentReading": 30000 });
    expect(r.issues).toContain("Current reading cannot be less than the previous reading.");
  });

  it("reports missing required fields on an empty bill", () => {
    const r = resolveUtilityBill({ values: {}, openedKeys: new Set(), creationDate: "2026-11-01", party: null, config: UTILITY_BILL_DEFAULT_CONFIG });
    expect(r.missing).toEqual(expect.arrayContaining(["Meter number", "Current reading", "Customer"]));
  });

  it("rejects bank accounts with different A/C titles", () => {
    const r = resolveUtilityBill({
      values: { ...referenceValues, "doc.date": "2026-11-01" },
      openedKeys: new Set(),
      creationDate: "2026-11-01",
      party: referenceParty,
      config: {
        ...UTILITY_BILL_DEFAULT_CONFIG,
        bankAccounts: [
          ...UTILITY_BILL_DEFAULT_CONFIG.bankAccounts,
          { bankName: "HBL", accountTitle: "Other Title", branchCode: "1", accountNo: "", iban: "PK00HBL1" },
        ],
      },
    });
    expect(r.issues).toContain("All bank accounts on the bill must share one A/C title.");
  });

  it("blocks posting while the tariff rate is not configured", () => {
    const r = resolveUtilityBill({
      values: { ...referenceValues, "doc.date": "2026-11-01" },
      openedKeys: new Set(),
      creationDate: "2026-11-01",
      party: referenceParty,
      config: { ...UTILITY_BILL_DEFAULT_CONFIG, electricity: { ...UTILITY_BILL_DEFAULT_CONFIG.electricity, rate: 0 } },
    });
    expect(r.missing.some((m) => m.includes("tariff rate"))).toBe(true);
  });

  it("no longer has a house number field, so it never saves one back to the customer", () => {
    const r = resolveReference({ "buyer.houseNo": "130-M2" });
    expect(r.partyUpdates).not.toHaveProperty("houseNo");
  });

  it("enforces required inputs on save and allows an incomplete draft", () => {
    const post = resolveInvoiceTemplateSave({
      templateId: "inv_fbr_utility_bill",
      date: "2026-11-01",
      creationDate: "2026-11-01",
      values: {},
      party: null,
      config: UTILITY_BILL_DEFAULT_CONFIG,
      enforceRequired: true,
    });
    expect(post.ok).toBe(false);
    const draft = resolveInvoiceTemplateSave({
      templateId: "inv_fbr_utility_bill",
      date: "2026-11-01",
      creationDate: "2026-11-01",
      values: {},
      party: null,
      config: UTILITY_BILL_DEFAULT_CONFIG,
      enforceRequired: false,
    });
    expect(draft.ok).toBe(true);
  });

  it("saves the charge line, header values and reading for a complete bill", () => {
    const res = resolveInvoiceTemplateSave({
      templateId: "inv_fbr_utility_bill",
      date: "2026-11-01",
      creationDate: "2026-11-01",
      values: { ...referenceValues },
      party: referenceParty,
      config: UTILITY_BILL_DEFAULT_CONFIG,
      enforceRequired: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.line).toMatchObject({ description: "Electricity", hsCode: "2716.0000", qty: 725, rate: 57.97, taxRate: 18, valueExSt: 42030 });
    expect(res.columns.lateSurchargeAmount).toBe(4203);
    expect(res.meterReading?.consumedUnits).toBe(725);
  });
});

describe("render", () => {
  const resolution = resolveReference();
  const data = buildUtilityBillRenderData({
    number: "SI-0024",
    fbrInvoiceNumber: "7234288DIXSNND4710637",
    fbrQrDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    seller: { name: "LAKE CITY MANAGEMENT (PVT) LTD", ntn: "7234288", strn: "", address: "13-KM Raiwind Road Lahore", province: "" },
    buyer: { name: "IRFANAHMAD", cnicOrNtn: "35202-2349171-7", address: "", houseNo: "130-M1", tariffCategory: "Residential" },
    resolution,
    config: UTILITY_BILL_DEFAULT_CONFIG,
  });
  const html = renderUtilityBillHtml(data);

  it("prints the reference figures", () => {
    for (const figure of ["42,030", "7,565", "49,595", "4,203", "53,798", "725", "38006", "38731"]) {
      expect(html).toContain(figure);
    }
    expect(html).toContain("01-Nov-2026");
    expect(html).toContain("16-Nov-2026");
    expect(html).toContain("Oct-26");
    expect(html).toContain("BACKUP GENERATION BILL");
    expect(html).toContain("7234288DIXSNND4710637");
  });

  it("prints all three copies with the bank account in each", () => {
    expect(html).toContain("Customer Copy");
    expect(html).toContain("Bank Copy");
    expect(html).toContain("Office Copy");
    expect(html.split('class="receipt-bank-row"').length - 1).toBe(6);
    expect(html).toContain("PK19BAHL5001186503088401");
  });

  it("inlines the stylesheet and points images at the app's assets", () => {
    expect(html).toContain("<style>");
    expect(html).toContain('src="/invoice-templates/inv_fbr_utility_bill/assets/logo-fbr.png"');
    expect(html).toContain('src="/invoice-templates/inv_fbr_utility_bill/assets/logo-lake-city.png"');
    expect(html).not.toContain("styles.css");
    expect(html).not.toContain("{{");
  });

  it("escapes customer data", () => {
    const hostile = buildUtilityBillRenderData({
      number: "SI-1",
      fbrInvoiceNumber: "",
      fbrQrDataUrl: "",
      seller: { name: "Co", ntn: "", strn: "", address: "", province: "" },
      buyer: { name: "<script>alert(1)</script>", cnicOrNtn: "", address: "", houseNo: "", tariffCategory: "" },
      resolution,
      config: UTILITY_BILL_DEFAULT_CONFIG,
    });
    const out = renderUtilityBillHtml(hostile);
    expect(out).not.toContain("<script>alert(1)");
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("omits the QR image when the value is not a PNG data URL", () => {
    const noQr = buildUtilityBillRenderData({
      number: "SI-1",
      fbrInvoiceNumber: "",
      fbrQrDataUrl: "javascript:alert(1)",
      seller: { name: "Co", ntn: "", strn: "", address: "", province: "" },
      buyer: { name: "A", cnicOrNtn: "", address: "", houseNo: "", tariffCategory: "" },
      resolution,
      config: UTILITY_BILL_DEFAULT_CONFIG,
    });
    expect(renderUtilityBillHtml(noQr)).not.toContain('class="qr"');
  });

  it("uses only bare asset names for the seller logo", () => {
    const traversal = buildUtilityBillRenderData({
      number: "SI-1",
      fbrInvoiceNumber: "",
      fbrQrDataUrl: "",
      seller: { name: "Co", ntn: "", strn: "", address: "", province: "" },
      buyer: { name: "A", cnicOrNtn: "", address: "", houseNo: "", tariffCategory: "" },
      resolution,
      config: { ...UTILITY_BILL_DEFAULT_CONFIG, sellerLogo: "../secret.png" },
    });
    expect((traversal.seller as { logoUrl: string }).logoUrl).toBe("");
  });

  it("the bundle manifest declares every input the form needs", () => {
    const keys = UTILITY_BILL_MANIFEST.inputs.map((i) => i.key);
    expect(keys).toEqual(expect.arrayContaining(["meter.currentReading", "lines.valueExSt", "totals.lateSurcharge"]));
  });
});

describe("QR and PDF checks", () => {
  it("generates the FBR QR at 660 x 660 px (25 modules, quiet zone 4, 20 px)", async () => {
    const dataUrl = await fbrInvoiceQrDataUrl("7234288DIXSNND4710637");
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(pngDimensions(dataUrl)).toEqual({ width: 660, height: 660 });
  });

  it("counts PDF pages from page objects and ignores the page tree", () => {
    const one = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Pages /Kids [2 0 R] >> endobj\n2 0 obj << /Type /Page /Parent 1 0 R >> endobj\n%%EOF");
    const two = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Pages /Kids [2 0 R 3 0 R] >> endobj\n2 0 obj << /Type /Page >> endobj\n3 0 obj << /Type /Page >> endobj");
    expect(pdfPageCount(one)).toBe(1);
    expect(pdfPageCount(two)).toBe(2);
  });
});

describe("bundle sync", () => {
  it("keeps the generated template source in step with the bundle files", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const { TEMPLATE_CSS, TEMPLATE_HTML } = await import("@/lib/invoice-templates/inv_fbr_utility_bill/bundle/generated");
    const dir = path.join(process.cwd(), "src/lib/invoice-templates/inv_fbr_utility_bill/bundle");
    expect(TEMPLATE_HTML).toBe(readFileSync(path.join(dir, "template.html"), "utf8"));
    expect(TEMPLATE_CSS).toBe(readFileSync(path.join(dir, "styles.css"), "utf8"));
  });
});

describe("frozen bill settings", () => {
  it("round-trips the config a bill was issued with", () => {
    const issued = { ...UTILITY_BILL_DEFAULT_CONFIG, customerServicePhones: ["0300-0000000"] };
    const parsed = parseBillConfigSnapshot(serializeBillConfig(issued));
    expect(parsed?.customerServicePhones).toEqual(["0300-0000000"]);
    expect(parsed?.bankAccounts).toHaveLength(1);
  });

  it("falls back when the snapshot is missing or not JSON", () => {
    expect(parseBillConfigSnapshot(null)).toBeNull();
    expect(parseBillConfigSnapshot("")).toBeNull();
    expect(parseBillConfigSnapshot("{not json")).toBeNull();
    expect(parseBillConfigSnapshot("[1,2]")).toBeNull();
  });
});
