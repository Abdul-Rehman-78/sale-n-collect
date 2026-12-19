import { describe, expect, it } from "vitest";
import { validateCompanySettings } from "./company-settings-validation";
import { documentFinancialYearId, suggestFinancialYear, validateFinancialYear } from "./financial-years";

const validCompany = { name: "Company", ntn: "1234567-8", strn: "", address: "Lahore", province: "Punjab", email: "" };

describe("company settings validation", () => {
  it("collects field errors so users can correct the form without losing input", () => {
    // Letters are accepted in an NTN, so use a short all-digit value that no NTN or CNIC format allows.
    const result = validateCompanySettings({ ...validCompany, name: " ", ntn: "12-34", province: "Atlantis", email: "bad" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { name: expect.any(String), ntn: expect.any(String), province: expect.any(String), email: expect.any(String) } });
  });
  it("allows missing optional contact and tax fields", () => {
    expect(validateCompanySettings(validCompany)).toEqual({ ok: true });
  });
});

describe("financial year validation", () => {
  it("retains existing document assignments and uses the current year only for new documents", () => {
    expect(documentFinancialYearId({ fyId: "historical" }, "current")).toBe("historical");
    expect(documentFinancialYearId({ fyId: null }, "current")).toBeNull();
    expect(documentFinancialYearId(null, "current")).toBe("current");
  });
  it.each(["2027-02-29", "2026-04-31", "not-a-date", "2026-7-1"])("rejects impossible dates: %s", (startDate) => {
    expect(validateFinancialYear({ name: "FY", startDate, endDate: "2028-06-30" })).toMatchObject({ ok: false, fieldErrors: { startDate: expect.any(String) } });
  });
  it("requires start before end and a name", () => {
    expect(validateFinancialYear({ name: "", startDate: "2027-07-01", endDate: "2027-07-01" })).toMatchObject({ ok: false, fieldErrors: { name: expect.any(String), endDate: expect.any(String) } });
  });
  it("accepts leap dates and future custom ranges", () => {
    expect(validateFinancialYear({ name: "Custom", startDate: "2028-02-29", endDate: "2029-02-28" })).toEqual({ ok: true });
  });
  it("suggests the next July–June year without changing existing records", () => {
    expect(suggestFinancialYear([{ startDate: "2026-07-01", endDate: "2027-06-30" }], new Date("2026-10-08"))).toEqual({ name: "FY 2027-28", startDate: "2027-07-01", endDate: "2028-06-30" });
  });
});
