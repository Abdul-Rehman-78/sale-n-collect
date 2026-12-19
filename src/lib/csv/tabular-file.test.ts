import { describe, expect, it } from "vitest";
import {
  CSV_LIMITS,
  parseCsv,
  parseWesternNumber,
  serializeCsv,
  stripFormulaGuard,
} from "./tabular-file";

describe("tabular-file", () => {
  it("round-trips UTF-8 BOM on serialize and parse", () => {
    const serialized = serializeCsv(["Name"], [["Acme"]]);
    expect(serialized.startsWith("\uFEFF")).toBe(true);
    const parsed = parseCsv(serialized);
    expect(parsed).toEqual({ ok: true, headers: ["Name"], rows: [["Acme"]] });
  });

  it("keeps a comma inside a quoted name", () => {
    const serialized = serializeCsv(["Name"], [["Abdullah, Traders"]]);
    const parsed = parseCsv(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.rows[0]![0]).toBe("Abdullah, Traders");
    }
  });

  it("quotes formula-like cells and stripFormulaGuard removes the guard apostrophe", () => {
    const serialized = serializeCsv(["Name"], [['=HYPERLINK("bad")']]);
    expect(serialized).toContain("'=HYPERLINK");
    const parsed = parseCsv(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const raw = parsed.rows[0]![0]!;
      expect(raw.startsWith("'")).toBe(true);
      expect(stripFormulaGuard(raw)).toBe('=HYPERLINK("bad")');
    }
  });

  it("keeps a legal name that starts with an apostrophe", () => {
    const name = "'Abdullah Traders";
    expect(stripFormulaGuard(name)).toBe(name);
    const serialized = serializeCsv(["Name"], [[name]]);
    const parsed = parseCsv(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(stripFormulaGuard(parsed.rows[0]![0]!)).toBe(name);
    }
  });

  it("parseWesternNumber accepts western grouping and decimals", () => {
    expect(parseWesternNumber("1,234.50")).toBe(1234.5);
    expect(parseWesternNumber("0")).toBe(0);
    expect(parseWesternNumber("0.0")).toBe(0);
  });

  it("parseWesternNumber treats empty as undefined and invalid text as null", () => {
    expect(parseWesternNumber("")).toBeUndefined();
    expect(parseWesternNumber("   ")).toBeUndefined();
    expect(parseWesternNumber("abc")).toBeNull();
  });

  it("rejects more than 5,000 data rows", () => {
    const body = [
      "Col",
      ...Array.from({ length: CSV_LIMITS.maxDataRows + 1 }, (_, index) => `"${index}"`),
    ].join("\r\n");
    const result = parseCsv(`\uFEFF${body}`);
    expect(result).toEqual({
      ok: false,
      message: "CSV exceeds the maximum of 5,000 data rows.",
    });
  });

  it("rejects input over 2,000,000 UTF-8 bytes", () => {
    const padding = "x".repeat(CSV_LIMITS.maxBytes + 1);
    const result = parseCsv(padding);
    expect(result).toEqual({ ok: false, message: "File exceeds the 2 MB limit." });
  });

  it("rejects a cell longer than 2,000 characters", () => {
    const oversized = "a".repeat(CSV_LIMITS.maxCellChars + 1);
    const result = parseCsv(serializeCsv(["Name"], [[oversized]]));
    expect(result).toEqual({
      ok: false,
      message: "A cell exceeds the maximum of 2,000 characters.",
    });
  });

  it("rejects ZIP magic bytes", () => {
    const result = parseCsv("PK\u0003\u0004rest-of-zip");
    expect(result).toEqual({ ok: false, message: "File is not a valid CSV." });
  });

  it("rejects more than 40 columns", () => {
    const headers = Array.from({ length: CSV_LIMITS.maxColumns + 1 }, (_, i) => `Col${i}`);
    const result = parseCsv(serializeCsv(headers, []));
    expect(result).toEqual({
      ok: false,
      message: "CSV exceeds the maximum of 40 columns.",
    });
  });
});
