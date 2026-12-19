import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

import { findHsSuggestions, resolveHsCodeForItemName, resolveHsOptionsForItemName } from "@/lib/fbr-hs-lookup";
import type { FbrHsReferenceRow } from "@/lib/fbr-hs-reference";

const rows: FbrHsReferenceRow[] = [
  { hsCode: "2716.0000", description: "Electrical energy. (optional heading)" },
  { hsCode: "9028.3000", description: "Electricity meters" },
  { hsCode: "9028.9090", description: "Other" },
  { hsCode: "8413.7010", description: "Centrifugal pumps for liquids" },
];

describe("curated electricity term", () => {
  it("auto-fills electrical energy instead of the meter lines", async () => {
    expect(await resolveHsCodeForItemName("electricity")).toBe("2716.0000");
    expect(await resolveHsCodeForItemName("Electricity")).toBe("2716.0000");
  });
});

describe("findHsSuggestions coverage", () => {
  it("reports the share of product words each line matches", () => {
    const hits = findHsSuggestions("centrifugal pumps", rows, 10);
    const pump = hits.find((row) => row.hsCode === "8413.7010");
    expect(pump?.coverage).toBe(1);
  });
});

describe("resolveHsOptionsForItemName", () => {
  it("puts the auto-filled code first as the best match", async () => {
    const options = await resolveHsOptionsForItemName("electricity");
    expect(options[0]?.hsCode).toBe("2716.0000");
    expect(options[0]?.tier).toBe("best");
    expect(options.every((option) => ["best", "likely", "weak"].includes(option.tier))).toBe(true);
  });

  it("returns nothing for names shorter than three characters", async () => {
    expect(await resolveHsOptionsForItemName("ab")).toEqual([]);
  });
});
