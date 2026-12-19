import { describe, expect, it } from "vitest";
import { parseOptionalTaxId, validateReceivableForm } from "./receivable-form";

const valid = {
  partyName: "Alpha Traders",
  contactPhone: "03001234567",
  description: "Website milestone",
  amountTotal: 250000,
  invoiceDate: "2026-10-01",
  dueDate: "2026-10-31",
  taxId: "",
};

describe("parseOptionalTaxId", () => {
  it("allows a blank value", () => {
    expect(parseOptionalTaxId("")).toEqual({ ok: true, value: "" });
    expect(parseOptionalTaxId("   ")).toEqual({ ok: true, value: "" });
  });

  it("normalizes a 7-digit NTN and a 13-digit CNIC", () => {
    expect(parseOptionalTaxId("1234567")).toEqual({ ok: true, value: "1234567" });
    expect(parseOptionalTaxId("12345678")).toEqual({ ok: true, value: "1234567" });
    expect(parseOptionalTaxId("4210112345671")).toEqual({ ok: true, value: "42101-1234567-1" });
  });

  it("rejects a partial or unknown length", () => {
    expect(parseOptionalTaxId("123")).toEqual({
      ok: false,
      message: "Enter a 7-digit NTN or 13-digit CNIC.",
    });
  });
});

describe("validateReceivableForm", () => {
  it("blocks save when a required field is empty", () => {
    const result = validateReceivableForm({ ...valid, contactPhone: "  ", dueDate: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((issue) => issue.field)).toEqual(["contactPhone", "dueDate"]);
  });

  it("accepts a blank CNIC or NTN and stores the Pakistan mobile in E.164", () => {
    const result = validateReceivableForm(valid);
    expect(result).toEqual({
      ok: true,
      value: {
        partyName: "Alpha Traders",
        contactPhone: "+923001234567",
        description: "Website milestone",
        amountTotal: 250000,
        previousBalance: 0,
        previousBalanceItems: [],
        invoiceDate: "2026-10-01",
        dueDate: "2026-10-31",
        taxId: "",
      },
    });
  });

  it("accepts international numbers from any country and normalizes to E.164", () => {
    for (const [input, expected] of [
      ["+971 50 123 4567", "+971501234567"],
      ["00971 50 123 4567", "+971501234567"],
      ["+44 (0) 7911 123456", "+447911123456"],
      ["+1 (236) 881-2555", "+12368812555"],
      ["056 123 4567", "+966561234567"],
      ["+966561234567", "+966561234567"],
    ] as const) {
      const result = validateReceivableForm({ ...valid, contactPhone: input });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.value.contactPhone).toBe(expected);
    }
  });

  it("rejects an invalid phone and an invalid amount", () => {
    const result = validateReceivableForm({ ...valid, contactPhone: "0211111111", amountTotal: 0 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((issue) => issue.field)).toEqual(["contactPhone", "amountTotal"]);
  });

  it("keeps a previous balance separate from the current charges and rejects a negative one", () => {
    const ok = validateReceivableForm({ ...valid, previousBalance: 40000 });
    expect(ok.ok && ok.value.previousBalance).toBe(40000);
    expect(ok.ok && ok.value.amountTotal).toBe(250000);
    const bad = validateReceivableForm({ ...valid, previousBalance: -1 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.map((issue) => issue.field)).toEqual(["previousBalance"]);
  });
});
