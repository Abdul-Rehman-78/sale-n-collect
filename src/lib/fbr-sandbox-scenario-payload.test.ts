import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/fbr-hs-uom", () => ({
  resolveFbrItemUom: vi.fn(async (input: { scenarioId?: string }) => {
    const { scenarioFbrUomDescription } = await import("@/lib/fbr-scenario-uom");
    return scenarioFbrUomDescription(input.scenarioId || "");
  }),
}));
vi.mock("@/lib/fbr-refdata", () => ({
  resolveUomDescription: () => "Numbers, pieces, units",
}));

import { assembleFbrInvoicePayload, serializeFbrPayload } from "@/lib/fbr-payload";
import { buildScenarioInvoiceLine } from "@/lib/fbr-scenario-fixture";
import { getScenarioBuyerProfile } from "@/lib/fbr-sandbox-buyers";
import { invoiceForReview } from "@/lib/sale-invoice-input";

const SELLER = {
  invoiceType: "Sale Invoice" as const,
  invoiceDate: "2026-10-25",
  sellerNTNCNIC: "2248264",
  sellerBusinessName: "Amekit Sales and Collect",
  sellerProvince: "Punjab",
  sellerAddress: "Isp Engineering workshop, Band Road, Shadi Pura, Wagha Town, Lahore",
  invoiceRefNo: "",
  fbrUoms: [] as { code: string; name: string }[],
};

const EXPECTED: Record<string, { buyer: "registered" | "unregistered"; item: Record<string, unknown> }> = {
  SN005: {
    buyer: "unregistered",
    item: {
      hsCode: "0102.2930",
      productDescription: "Milk Powder (Reduced Rate)",
      rate: "1%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 8989,
      valueSalesExcludingST: 8900,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: 89,
      salesTaxWithheldAtSource: 0,
      extraTax: "",
      furtherTax: 0,
      sroScheduleNo: "EIGHTH SCHEDULE Table 1",
      fedPayable: 0,
      discount: 0,
      saleType: "Goods at Reduced Rate",
      sroItemSerialNo: "82",
    },
  },
  SN006: {
    buyer: "registered",
    item: {
      hsCode: "0102.2930",
      productDescription: "Exempt Agricultural Produce",
      rate: "Exempt",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 700,
      valueSalesExcludingST: 700,
      fixedNotifiedValueOrRetailPrice: 700,
      salesTaxApplicable: 0,
      extraTax: 0,
      furtherTax: 0,
      sroScheduleNo: "6th Schd Table I",
      fedPayable: 0,
      discount: 0,
      saleType: "Exempt Goods",
      sroItemSerialNo: "100",
    },
  },
  SN007: {
    buyer: "unregistered",
    item: {
      hsCode: "0101.2100",
      productDescription: "Zero Rated Export Goods",
      rate: "0%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 4509,
      valueSalesExcludingST: 4509,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: 0,
      extraTax: 0,
      sroScheduleNo: "327(I)/2008",
      saleType: "Goods at zero-rate",
      sroItemSerialNo: "1",
    },
  },
  SN008: {
    buyer: "registered",
    item: {
      hsCode: "2105.0000",
      productDescription: "Ice Cream (3rd Schedule)",
      rate: "18%",
      uoM: "KG",
      quantity: 1,
      totalValues: 1180,
      valueSalesExcludingST: 1000,
      fixedNotifiedValueOrRetailPrice: 1000,
      salesTaxApplicable: 180,
      extraTax: 0,
      sroScheduleNo: "3rd Schedule Goods",
      saleType: "3rd Schedule Goods",
      sroItemSerialNo: "2",
    },
  },
  SN016: {
    buyer: "unregistered",
    item: {
      hsCode: "0101.2100",
      productDescription: "Fabric Processing / Conversion",
      rate: "18%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 9448.26,
      valueSalesExcludingST: 8007,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: 1441.26,
      extraTax: 0,
      sroScheduleNo: "",
      saleType: "Processing/Conversion of Goods",
      sroItemSerialNo: "",
    },
  },
  SN017: {
    buyer: "unregistered",
    item: {
      hsCode: "2710.1240",
      productDescription: "FED-in-ST Mode Goods",
      rate: "18% and Rs. 80 per Liter",
      uoM: "Liter",
      quantity: 1,
      totalValues: 218,
      valueSalesExcludingST: 100,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: 118,
      extraTax: 0,
      sroScheduleNo: "",
      saleType: "Goods (FED in ST Mode)",
      sroItemSerialNo: "",
    },
  },
  SN024: {
    buyer: "unregistered",
    item: {
      hsCode: "0101.2100",
      productDescription: "SRO 297 Dairy Product",
      rate: "25%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 975,
      valueSalesExcludingST: 780,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: 195,
      extraTax: 0,
      sroScheduleNo: "297(I)/2023-Table-I",
      saleType: "Goods as per SRO.297(|)/2023",
      sroItemSerialNo: "12",
    },
  },
  SN026: {
    buyer: "unregistered",
    item: {
      hsCode: "8414.5110",
      productDescription: "Ceiling Fan 56 inch (Retail)",
      rate: "18%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 1180,
      valueSalesExcludingST: 1000,
      fixedNotifiedValueOrRetailPrice: 1000,
      salesTaxApplicable: 180,
      extraTax: 0,
      sroScheduleNo: "",
      saleType: "Goods at Standard Rate (default)",
      sroItemSerialNo: "",
    },
  },
  SN027: {
    buyer: "unregistered",
    item: {
      hsCode: "2105.0000",
      productDescription: "Ice Cream (3rd Schedule)",
      rate: "18%",
      uoM: "KG",
      quantity: 1,
      totalValues: 1180,
      valueSalesExcludingST: 1000,
      fixedNotifiedValueOrRetailPrice: 1000,
      salesTaxApplicable: 180,
      extraTax: 0,
      sroScheduleNo: "3rd Schedule Goods",
      saleType: "3rd Schedule Goods",
      sroItemSerialNo: "2",
    },
  },
  SN028: {
    buyer: "unregistered",
    item: {
      hsCode: "0102.2930",
      productDescription: "Milk Powder (Reduced Rate)",
      rate: "1%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 1010,
      valueSalesExcludingST: 1000,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: 10,
      extraTax: "",
      sroScheduleNo: "EIGHTH SCHEDULE Table 1",
      saleType: "Goods at Reduced Rate",
      sroItemSerialNo: "82",
    },
  },
};

describe("sandbox scenario payloads", () => {
  it.each(Object.keys(EXPECTED))("%s matches the confirmed sandbox item and buyer", async (scenarioId) => {
    const expected = EXPECTED[scenarioId];
    const line = buildScenarioInvoiceLine({ scenarioId, saleTypeRates: [], taxOn: true });
    const doc = invoiceForReview(
      { type: "sale_invoice", partyId: "buyer", date: "2026-10-25", action: "fiscalize", lines: [line] },
      scenarioId,
    );
    const profile = getScenarioBuyerProfile(scenarioId);
    const payload = await assembleFbrInvoicePayload({
      ...SELLER,
      scenarioId,
      buyerNTNCNIC: expected.buyer === "registered" ? profile.ntn : "",
      buyerBusinessName: profile.name,
      buyerProvince: profile.province,
      buyerAddress: profile.address,
      buyerRegistrationType: profile.registrationType,
      lines: doc.lines,
    });
    const wire = JSON.parse(serializeFbrPayload(payload)) as {
      scenarioId: string;
      buyerBusinessName: string;
      buyerNTNCNIC: string;
      buyerRegistrationType: string;
      items: Record<string, unknown>[];
    };
    expect(wire.scenarioId).toBe(scenarioId);
    expect(wire.buyerRegistrationType).toBe(profile.registrationType);
    expect(wire.buyerBusinessName).toBe(
      expected.buyer === "registered" ? "FERTILIZER MANUFAC IRS NEW" : "FBR Sandbox Unregistered Buyer",
    );
    expect(wire.buyerNTNCNIC).toBe(expected.buyer === "registered" ? "2046004" : "");
    expect(wire.items[0]).toMatchObject(expected.item);
  });
});
