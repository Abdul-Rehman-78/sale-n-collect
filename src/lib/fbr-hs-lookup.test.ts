import { describe, expect, it } from "vitest";
import tariff from "../../scripts/fbr-hs-pct-tariff.json";
import { findBestHsMatch, findHsSuggestions } from "@/lib/fbr-hs-lookup";
import type { FbrHsReferenceRow } from "@/lib/fbr-hs-reference";

const rows = [
  {
    hsCode: "8413.7010",
    description:
      "PUMPS FOR LIQUIDS; LIQUID ELEVATORS - CENTRIFUGAL PUMPS, SUBMERSIBLE; OTHER ROTARY POSITIVE DISPLACEMENT PUMPS",
  },
  {
    hsCode: "8432.1010",
    description:
      "NUCLEAR REACTOR, BOILERS, MACHINERY - AGRICULTURAL, HORTICULTURAL OR FORESTRY MACHINERY FOR SOIL PREPARATION",
  },
];

describe("findBestHsMatch", () => {
  it("matches pump-related item names", () => {
    const match = findBestHsMatch("service for pump", rows);
    expect(match?.hsCode).toBe("8413.7010");
  });

  it("prefers gas compressors over scrap when gas is in the name", () => {
    const sample = [
      { hsCode: "7204.4940", description: "Waste and scrap of compressors" },
      { hsCode: "8414.8030", description: "CNG compressors" },
      { hsCode: "8414.8020", description: "Screw compressors" },
    ];
    const match = findBestHsMatch("compressor for gas cylinder", sample);
    expect(match?.hsCode).toBe("8414.8030");
  });

  it("returns null for very short names", () => {
    expect(findBestHsMatch("ab", rows)).toBeNull();
  });

  it("returns null when no token overlap", () => {
    expect(findBestHsMatch("xyz unknown product", rows)).toBeNull();
  });

  it("maps chambers to cylinder tariff lines", () => {
    const sample = [
      { hsCode: "2711.1100", description: "Natural gas" },
      { hsCode: "8420.9100", description: "Cylinders" },
    ];
    expect(findBestHsMatch("Gas chambers", sample)?.hsCode).toBe("8420.9100");
  });

  it("suggests the general valve code for a brass valve and keeps specific valves", () => {
    const rows = tariff as FbrHsReferenceRow[];
    expect(findBestHsMatch("brass valve", rows)?.hsCode).toBe("8481.8090");
    expect(findBestHsMatch("safety valve", rows)?.hsCode).toBe("8481.4000");
    expect(findBestHsMatch("check valve", rows)?.hsCode).toBe("8481.3000");
    expect(findBestHsMatch("brass", rows)?.hsCode).not.toBe("6212.1000");
  });
});

describe("findHsSuggestions", () => {
  it("returns nothing for a short name or a name with no tariff overlap", () => {
    expect(findHsSuggestions("ab", rows)).toEqual([]);
    expect(findHsSuggestions("xyz unknown product", rows)).toEqual([]);
  });

  it("lists the best code first and drops unrelated rows", () => {
    const sample = [
      { hsCode: "8413.1000", description: "Pumps" },
      { hsCode: "8432.1010", description: "Soil preparation machinery" },
      { hsCode: "8413.7010", description: "Pumps for liquids" },
    ];
    const suggestions = findHsSuggestions("pump liquid", sample);
    expect(suggestions.map((row) => row.hsCode)).toEqual(["8413.7010", "8413.1000"]);
  });

  it("collapses duplicate codes and keeps the shorter description", () => {
    const sample = [
      { hsCode: "8413.7010", description: "Pumps for liquids and extra words here" },
      { hsCode: "8413.7010", description: "Pumps for liquids" },
      { hsCode: "8413.1000", description: "Pumps" },
    ];
    const suggestions = findHsSuggestions("pump liquid", sample);
    expect(suggestions.filter((row) => row.hsCode === "8413.7010")).toEqual([
      expect.objectContaining({ hsCode: "8413.7010", description: "Pumps for liquids" }),
    ]);
  });

  it("returns nothing when the best match would be rejected as weak", () => {
    const sample = [{ hsCode: "0101.0000", description: "Cat food" }];
    expect(findBestHsMatch("cat dog", sample)).toBeNull();
    expect(findHsSuggestions("cat dog", sample)).toEqual([]);
  });

  it("caps the list at four codes", () => {
    const sample = [
      { hsCode: "1000.0001", description: "Widget alpha" },
      { hsCode: "1000.0002", description: "Widget beta" },
      { hsCode: "1000.0003", description: "Widget gamma" },
      { hsCode: "1000.0004", description: "Widget delta" },
      { hsCode: "1000.0005", description: "Widget epsilon" },
    ];
    expect(findHsSuggestions("widget", sample)).toHaveLength(4);
    expect(findHsSuggestions("widget", sample, 2)).toHaveLength(2);
  });
});
