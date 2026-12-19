import { describe, expect, it } from "vitest";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";

describe("partyPhoneLengthIssue", () => {
  it("allows blank phones", () => {
    expect(partyPhoneLengthIssue("")).toBeNull();
    expect(partyPhoneLengthIssue(undefined)).toBeNull();
  });

  it("accepts Pakistan mobiles and landlines with 10 national digits", () => {
    expect(partyPhoneLengthIssue("+92 335 2003588")).toBeNull();
    expect(partyPhoneLengthIssue("03352003588")).toBeNull();
    expect(partyPhoneLengthIssue("3352003588")).toBeNull();
    expect(partyPhoneLengthIssue("021-34567890")).toBeNull();
  });

  it("rejects Pakistan numbers that are too short or too long", () => {
    expect(partyPhoneLengthIssue("+92 335200358")).toMatch(/too short/);
    expect(partyPhoneLengthIssue("0335200358")).toMatch(/too short/);
    expect(partyPhoneLengthIssue("+92 33520035889")).toMatch(/too long/);
    expect(partyPhoneLengthIssue("033520035889")).toMatch(/too long/);
  });

  it("checks other countries by E.164 length and supports 00 prefix, Saudi local, and pasted layouts", () => {
    expect(partyPhoneLengthIssue("+966 512345678")).toBeNull();
    expect(partyPhoneLengthIssue("0561234567")).toBeNull();
    expect(partyPhoneLengthIssue("966561234567")).toBeNull();
    expect(partyPhoneLengthIssue("00971 50 123 4567")).toBeNull();
    expect(partyPhoneLengthIssue("+1 (236) 881-2555")).toBeNull();
    expect(partyPhoneLengthIssue("+44 (0) 7911 123456")).toBeNull();
    expect(partyPhoneLengthIssue("+1.236.881.2555")).toBeNull();
    expect(partyPhoneLengthIssue("+1234")).toMatch(/country code/);
    expect(partyPhoneLengthIssue("00123")).toMatch(/country code/);
  });

  it("rejects Saudi numbers that are too short or too long", () => {
    expect(partyPhoneLengthIssue("+966 56 123 456")).toMatch(/too short/);
    expect(partyPhoneLengthIssue("056123456")).toMatch(/too short/);
    expect(partyPhoneLengthIssue("56123456")).toMatch(/too short/);
    expect(partyPhoneLengthIssue("+966 56 123 45678")).toMatch(/too long/);
    expect(partyPhoneLengthIssue("05612345678")).toMatch(/too long/);
  });

  it("rejects letters", () => {
    expect(partyPhoneLengthIssue("0335abc2003")).toMatch(/digits/);
  });
});
