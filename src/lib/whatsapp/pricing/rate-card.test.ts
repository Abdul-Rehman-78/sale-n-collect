import { describe, expect, it } from "vitest";
import {
  categoryForTemplateName,
  convertCostAmounts,
  countryFromPhone,
  countryNameForIso,
  DEFAULT_INTL_TXN_TAX_PCT,
  DEFAULT_USD_TO_PKR_RATE,
  normalizeMetaCategory,
  rateForMessage,
} from "./rate-card";

describe("whatsapp pricing rate card", () => {
  it("resolves local PK mobiles, E.164 international codes, and unknown numbers", () => {
    expect(countryFromPhone("03001234567")).toEqual({ countryCode: "PK", countryName: "Pakistan" });
    expect(countryFromPhone("+923001234567")).toEqual({ countryCode: "PK", countryName: "Pakistan" });
    expect(countryFromPhone("00923001234567")).toEqual({ countryCode: "PK", countryName: "Pakistan" });
    expect(countryFromPhone("+966501234567")).toEqual({ countryCode: "SA", countryName: "Saudi Arabia" });
    expect(countryFromPhone("+971501234567")).toEqual({
      countryCode: "AE",
      countryName: "United Arab Emirates",
    });
    expect(countryFromPhone("+447911123456")).toEqual({ countryCode: "GB", countryName: "United Kingdom" });
    expect(countryFromPhone("+14155550100")).toEqual({ countryCode: "US", countryName: "United States" });
    expect(countryFromPhone("")).toEqual({ countryCode: "OTHER", countryName: "Other markets" });
  });

  it("maps ERP templates and Meta categories cleanly", () => {
    expect(categoryForTemplateName("erp_payment_thanks")).toBe("utility");
    expect(categoryForTemplateName("erp_payment_thanks_partial")).toBe("utility");
    expect(categoryForTemplateName("salesflow_auth")).toBe("authentication");
    expect(categoryForTemplateName("erp_party_document")).toBe("utility");
    expect(categoryForTemplateName("erp_document_pdf")).toBe("utility");
    expect(categoryForTemplateName("")).toBe("service");
    expect(categoryForTemplateName(null)).toBe("service");

    expect(normalizeMetaCategory("MARKETING")).toBe("marketing");
    expect(normalizeMetaCategory("AUTHENTICATION_INTERNATIONAL")).toBe("authentication");
    expect(normalizeMetaCategory("SERVICE")).toBe("service");
    expect(normalizeMetaCategory("UTILITY")).toBe("utility");
  });

  it("returns Oct 2026 rates by market and category", () => {
    expect(rateForMessage("PK", "utility")).toBe(0.015);
    expect(rateForMessage("PK", "marketing")).toBe(0.0473);
    expect(rateForMessage("SA", "utility")).toBe(0.0107);
    expect(rateForMessage("US", "marketing")).toBe(0.025);
    expect(countryNameForIso("PK")).toBe("Pakistan");
  });

  it("formats both USD and PKR amounts accurately with optional international tax", () => {
    expect(DEFAULT_INTL_TXN_TAX_PCT).toBe(8);

    const usdNoTax = convertCostAmounts(10, "USD", DEFAULT_USD_TO_PKR_RATE);
    expect(usdNoTax.primaryFormatted).toBe("$10.00");
    expect(usdNoTax.secondaryFormatted).toBe("PKR 2,780");
    expect(usdNoTax.usdAmount).toBe(10);
    expect(usdNoTax.pkrAmount).toBe(2780);
    expect(usdNoTax.pkrTaxAmount).toBe(0);

    const usdWith8Pct = convertCostAmounts(10, "USD", 278, DEFAULT_INTL_TXN_TAX_PCT);
    expect(usdWith8Pct.primaryFormatted).toBe("$10.00");
    expect(usdWith8Pct.secondaryFormatted).toBe("PKR 3,002");
    expect(usdWith8Pct.usdAmount).toBe(10);
    expect(usdWith8Pct.pkrAmount).toBeCloseTo(3002.4, 2);
    expect(usdWith8Pct.pkrTaxAmount).toBeCloseTo(222.4, 2);

    const usdWith9Pct = convertCostAmounts(10, "USD", 278, 9);
    expect(usdWith9Pct.secondaryFormatted).toBe("PKR 3,030");
    expect(usdWith9Pct.pkrAmount).toBeCloseTo(3030.2, 2);
    expect(usdWith9Pct.pkrTaxAmount).toBeCloseTo(250.2, 2);

    const small = convertCostAmounts(0.015, "USD", 278);
    expect(small.primaryFormatted).toBe("$0.02");
    expect(small.secondaryFormatted).toBe("PKR 4.17");

    const nativePkr = convertCostAmounts(2780, "PKR", 278, DEFAULT_INTL_TXN_TAX_PCT);
    expect(nativePkr.primaryFormatted).toBe("PKR 2,780");
    expect(nativePkr.secondaryFormatted).toBe("$10.00");
    expect(nativePkr.pkrTaxAmount).toBe(0);
  });
});
