import { describe, expect, it } from "vitest";
import { partySchema } from "@/lib/validations/party";

const base = {
  kind: "customer" as const,
  name: "Acme",
  nameUr: "",
  ntn: "",
  strn: "",
  cnic: "",
  phone: "",
  address: "",
  registrationType: "Registered" as const,
  province: "",
};

describe("party tax ids", () => {
  it("keeps only the first 7 digits of an NTN printed with a check digit", () => {
    const parsed = partySchema.safeParse({ ...base, ntn: "1234567-8" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.ntn).toBe("1234567");
  });

  it("moves a 13-digit NTN into the CNIC field in CNIC format", () => {
    const parsed = partySchema.safeParse({ ...base, ntn: "4210112345671" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.ntn).toBe("");
      expect(parsed.data.cnic).toBe("42101-1234567-1");
    }
  });

  it("rejects a 13-digit NTN when a CNIC is already entered", () => {
    const parsed = partySchema.safeParse({ ...base, ntn: "4210112345671", cnic: "42101-1234567-2" });
    expect(parsed.success).toBe(false);
  });

  it("stores STRN in XX-XX-XXXX-XXX-XX form", () => {
    const parsed = partySchema.safeParse({ ...base, strn: "3277876123456" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.strn).toBe("32-77-8761-234-56");
  });
  it("keeps an NTN that has letters as entered", () => {
    const parsed = partySchema.safeParse({ ...base, ntn: "AB12345-X" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.ntn).toBe("AB12345-X");
  });
});

describe("party contact person", () => {
  it("defaults to blank, trims, and caps the length", () => {
    const blank = partySchema.safeParse(base);
    expect(blank.success && blank.data.contactName).toBe("");
    const named = partySchema.safeParse({ ...base, contactName: "  Mr. ABC  " });
    expect(named.success && named.data.contactName).toBe("Mr. ABC");
    expect(partySchema.safeParse({ ...base, contactName: "x".repeat(151) }).success).toBe(false);
  });
});

describe("party rental fields", () => {
  it("keeps houseNo and monthlyRent omitted when not provided", () => {
    const parsed = partySchema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.houseNo).toBeUndefined();
      expect(parsed.data.monthlyRent).toBeUndefined();
    }
  });

  it("normalizes property number and monthly rent, including clearing to null", () => {
    const withValues = partySchema.safeParse({ ...base, houseNo: "  C63 ", monthlyRent: "125,000.5" });
    expect(withValues.success).toBe(true);
    if (withValues.success) {
      expect(withValues.data.houseNo).toBe("C63");
      expect(withValues.data.monthlyRent).toBe(125000.5);
    }

    const cleared = partySchema.safeParse({ ...base, houseNo: "  ", monthlyRent: "" });
    expect(cleared.success).toBe(true);
    if (cleared.success) {
      expect(cleared.data.houseNo).toBe("");
      expect(cleared.data.monthlyRent).toBeNull();
    }
  });

  it("rejects negative or non-numeric monthly rent and overly long property numbers", () => {
    expect(partySchema.safeParse({ ...base, monthlyRent: -100 }).success).toBe(false);
    expect(partySchema.safeParse({ ...base, monthlyRent: "abc" }).success).toBe(false);
    expect(partySchema.safeParse({ ...base, houseNo: "x".repeat(101) }).success).toBe(false);
  });
});
