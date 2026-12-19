import { callFbrValidate } from "../src/lib/fbr-api";
import { getFbrConfig } from "../src/lib/fbr-config";
import { isFixieConfigured } from "../src/lib/fbr-http";

const samplePayload = {
  invoiceType: "Sale Invoice",
  invoiceDate: "2026-09-23",
  sellerNTNCNIC: "12345678",
  sellerBusinessName: "Noor Traders (Pvt) Ltd",
  sellerProvince: "Sindh",
  sellerAddress: "Plot 14, S.I.T.E., Karachi",
  buyerNTNCNIC: "87654321",
  buyerBusinessName: "Karachi Retail Mart",
  buyerProvince: "Sindh",
  buyerAddress: "Saddar, Karachi",
  buyerRegistrationType: "Registered",
  invoiceRefNo: "",
  scenarioId: "SN001",
  items: [
    {
      hsCode: "8414.5110",
      productDescription: 'Ceiling Fan 56" (Standard Rate)',
      rate: "18%",
      uoM: "Numbers, pieces, units",
      quantity: 1,
      totalValues: 590,
      valueSalesExcludingST: 500,
      fixedNotifiedValueOrRetailPrice: 500,
      salesTaxApplicable: 90,
      salesTaxWithheldAtSource: 0,
      extraTax: 0,
      furtherTax: 0,
      sroScheduleNo: "",
      fedPayable: 0,
      discount: 0,
      saleType: "Goods at Standard Rate (default)",
      sroItemSerialNo: "",
    },
  ],
};

async function main() {
  const config = await getFbrConfig();
  console.log("Simulator:", config.useSimulator);
  console.log("Environment:", config.environment);
  console.log("Fixie:", isFixieConfigured() ? "yes" : "no");
  console.log("Token length:", (config.sandboxToken || "").length);

  const result = await callFbrValidate(samplePayload);
  console.log("HTTP:", result.httpStatus);
  console.log("Valid:", result.valid);
  console.log("Message:", result.message);
  console.log("Body:", JSON.stringify(result.body, null, 2));
}

main().catch(console.error);
