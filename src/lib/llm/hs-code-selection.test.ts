import { describe, expect, it } from "vitest";
import { buildHsSelectionUserPrompt, parseHsSelectionReply } from "@/lib/llm/hs-code-selection";

describe("parseHsSelectionReply", () => {
  it("maps a 1-based candidate number to an index", () => {
    expect(parseHsSelectionReply("3", 5)).toBe(2);
    expect(parseHsSelectionReply("  1\n", 5)).toBe(0);
    expect(parseHsSelectionReply("Candidate 4.", 5)).toBe(3);
  });

  it("rejects 0, out-of-range and non-numeric replies", () => {
    expect(parseHsSelectionReply("0", 5)).toBeNull();
    expect(parseHsSelectionReply("6", 5)).toBeNull();
    expect(parseHsSelectionReply("2804.3000", 5)).toBeNull();
    expect(parseHsSelectionReply("none", 5)).toBeNull();
    expect(parseHsSelectionReply("", 5)).toBeNull();
  });
});

describe("buildHsSelectionUserPrompt", () => {
  it("lists only the supplied tariff lines with their codes", () => {
    const prompt = buildHsSelectionUserPrompt("Nitrogen gas", [
      { hsCode: "2804.3000", description: "Nitrogen" },
      { hsCode: "2804.4000", description: "Oxygen" },
    ]);
    expect(prompt).toContain("Product name: Nitrogen gas");
    expect(prompt).toContain("1. 2804.3000 | Nitrogen");
    expect(prompt).toContain("2. 2804.4000 | Oxygen");
  });
});
