import { describe, expect, it } from "vitest";
import {
  normalizeUtilityBillSettings,
  utilityBillSettingsInputFrom,
  type UtilityBillSettingsInput,
} from "@/lib/invoice-templates/utility-bill/settings";
import { UTILITY_BILL_DEFAULT_CONFIG, utilityBillConfigFrom } from "@/lib/invoice-templates/utility-bill/config";

function validInput(overrides: Partial<UtilityBillSettingsInput> = {}): UtilityBillSettingsInput {
  return {
    ...utilityBillSettingsInputFrom(UTILITY_BILL_DEFAULT_CONFIG),
    ...overrides,
  };
}

describe("normalizeUtilityBillSettings", () => {
  it("accepts the bundle defaults with the single bank account", () => {
    const result = normalizeUtilityBillSettings(validInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.bankAccounts).toHaveLength(1);
    expect(new Set(result.value.bankAccounts.map((b) => b.accountTitle))).toEqual(new Set(["CDC - Trustee Lake City Mall Islamic Rental REIT"]));
    expect(result.value.electricity.rate).toBe(57.97);
  });

  it("normalizes IBANs to upper case without spaces", () => {
    const input = validInput({
      bankAccounts: [{ bankName: "HBL", branchCode: "0001", accountNo: "", iban: " pk36 hbls 0000 1234 5678 9012 " }],
    });
    const result = normalizeUtilityBillSettings(input);
    expect(result.ok && result.value.bankAccounts[0].iban).toBe("PK36HBLS0000123456789012");
  });

  it("returns every problem at once", () => {
    const result = normalizeUtilityBillSettings(
      validInput({
        dueDays: 99,
        lateSurchargePercent: "abc",
        electricity: { description: "", hsCode: "27 16", uom: "", rate: 0, taxRate: 18 },
        bankAccounts: [{ bankName: "", branchCode: "", accountNo: "", iban: "NOTANIBAN" }],
        customerServicePhones: ["x".repeat(41)],
        complaintEmails: ["not-an-email"],
      }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "Due days must be a whole number from 0 to 60.",
        "Late payment surcharge must be between 0 and 100 percent.",
        "Electricity description is required (up to 80 characters).",
        "HS code must be digits and dots only, for example 2716.0000.",
        "Tariff rate per unit must be greater than zero.",
        "Bank name is required for bank 1 (up to 60 characters).",
        "Branch code is required for bank 1 (up to 10 characters).",
        "IBAN for bank 1 must be a Pakistani IBAN: PK, two digits, then 20 characters.",
        "Up to 6 contact numbers, 40 characters each.",
        "Enter up to 6 valid complaint email addresses.",
      ]),
    );
  });

  it("requires an A/C title and at least one bank", () => {
    const result = normalizeUtilityBillSettings(validInput({ accountTitle: "", bankAccounts: [] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain("A/C title is required (up to 120 characters).");
    expect(result.errors).toContain("Add between 1 and 12 bank accounts.");
  });

  it("drops empty contact lines and keeps the rest", () => {
    const result = normalizeUtilityBillSettings(validInput({ customerServicePhones: ["  0300-1234567 ", ""], complaintEmails: [] }));
    expect(result.ok && result.value.customerServicePhones).toEqual(["0300-1234567"]);
  });

  it("round-trips through the config reader", () => {
    const result = normalizeUtilityBillSettings(validInput({ dueDays: 15, lateSurchargePercent: "10" }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const config = utilityBillConfigFrom(result.value as unknown as Record<string, unknown>);
    expect(config.dueDays).toBe(15);
    expect(config.lateSurchargePercent).toBe(10);
    expect(config.bankAccounts[0].accountTitle).toBe("CDC - Trustee Lake City Mall Islamic Rental REIT");
  });
});
