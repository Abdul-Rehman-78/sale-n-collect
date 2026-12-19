import { describe, expect, it } from "vitest";
import { matchesKeywords, normalizeKeywords } from "./keywords";

describe("matchesKeywords", () => {
  it("imports everything when the keyword list is empty", () => {
    expect(matchesKeywords([], "anything", "")).toBe(true);
    expect(matchesKeywords(undefined, "", "")).toBe(true);
  });

  it("treats whitespace-only keywords as no filter", () => {
    expect(matchesKeywords(["  ", ""], "nothing", "nothing")).toBe(true);
  });

  it("matches a keyword in the subject", () => {
    expect(matchesKeywords(["invoice"], "Your invoice is ready", "hi")).toBe(true);
  });

  it("matches a keyword in the body", () => {
    expect(matchesKeywords(["refund"], "Hello", "Please process the refund today")).toBe(true);
  });

  it("is case-insensitive in both directions", () => {
    expect(matchesKeywords(["PO NUMBER"], "re: po number 77", "")).toBe(true);
    expect(matchesKeywords(["quote"], "QUOTE REQUEST", "")).toBe(true);
  });

  it("returns false when no keyword appears", () => {
    expect(matchesKeywords(["invoice", "refund"], "Lunch?", "Are you free?")).toBe(false);
  });

  it("matches a substring of a word", () => {
    expect(matchesKeywords(["invoic"], "invoices due", "")).toBe(true);
  });
});

describe("normalizeKeywords", () => {
  it("trims and drops empty entries", () => {
    expect(normalizeKeywords([" a ", "", "  ", "b"])).toEqual(["a", "b"]);
  });
});
