import { describe, expect, it } from "vitest";
import { normalizePartyType, parseReceivableSettings, partyTypeLabel, rememberService, sanitizeReceivableSettings, suggestServices } from "./receivable-settings";

describe("receivable settings", () => {
  it("defaults to the three built-in party types, company first, no saved services", () => {
    expect(parseReceivableSettings(null)).toEqual({ partyTypes: ["company", "employee", "individual"], defaultPartyType: "company", services: [] });
    expect(parseReceivableSettings("not json").partyTypes).toHaveLength(3);
  });

  it("keeps at least one party type and a default that is offered", () => {
    expect(sanitizeReceivableSettings({ partyTypes: [], defaultPartyType: "employee", services: [] }).partyTypes).toHaveLength(3);
    const result = sanitizeReceivableSettings({ partyTypes: ["individual", "company"], defaultPartyType: "employee" });
    expect(result.partyTypes).toEqual(["individual", "company"]);
    expect(result.defaultPartyType).toBe("individual");
  });

  it("accepts custom party types as typed and maps built-in names to their value", () => {
    const result = sanitizeReceivableSettings({ partyTypes: ["COMPANY", " Partnership ", "partnership", "AOP", "", 4], defaultPartyType: "aop" });
    expect(result.partyTypes).toEqual(["company", "Partnership", "AOP"]);
    expect(result.defaultPartyType).toBe("AOP");
    expect(normalizePartyType("x".repeat(100))).toHaveLength(40);
    expect(normalizePartyType(null)).toBe("");
  });

  it("shows built-ins by their label and custom types as typed", () => {
    expect(partyTypeLabel("employee")).toBe("Employee");
    expect(partyTypeLabel("Partnership")).toBe("Partnership");
  });

  it("trims, collapses spaces, drops blanks and duplicates (case-insensitive) in services", () => {
    const result = sanitizeReceivableSettings({ services: ["  Tax   Return ", "tax return", "", 5, "Audit"] });
    expect(result.services).toEqual(["Tax Return", "Audit"]);
  });

  it("remembers a typed service newest first without duplicates", () => {
    expect(rememberService(["Audit"], "  Tax   Return ")).toEqual(["Tax Return", "Audit"]);
    expect(rememberService(["Audit", "Tax Return"], "tax return")).toEqual(["Tax Return", "Audit"]);
    expect(rememberService(["Tax Return", "Audit"], "TAX RETURN")).toBeNull();
    expect(rememberService([], "   ")).toBeNull();
    expect(rememberService([], "x".repeat(201))).toBeNull();
    expect(rememberService(Array.from({ length: 500 }, (_, i) => `S${i}`), "New")).toHaveLength(500);
  });

  it("suggests starts-with matches before contains matches and hides an exact match", () => {
    const list = ["Income Tax Return", "Sales Tax Return", "Tax Audit", "Audit"];
    expect(suggestServices(list, "tax")).toEqual(["Tax Audit", "Income Tax Return", "Sales Tax Return"]);
    expect(suggestServices(list, "audit")).toEqual(["Tax Audit"]);
    expect(suggestServices(list, "")).toEqual(list);
    expect(suggestServices(list, "zzz")).toEqual([]);
    expect(suggestServices(list, "", 2)).toHaveLength(2);
  });

  it("caps the lists and each entry", () => {
    const many = Array.from({ length: 700 }, (_, i) => `Service ${i}`);
    expect(sanitizeReceivableSettings({ services: many }).services).toHaveLength(500);
    expect(sanitizeReceivableSettings({ services: ["x".repeat(500)] }).services[0]).toHaveLength(200);
    expect(sanitizeReceivableSettings({ partyTypes: Array.from({ length: 80 }, (_, i) => `Type ${i}`) }).partyTypes).toHaveLength(50);
  });
});
