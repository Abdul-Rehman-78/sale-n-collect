import { describe, expect, it } from "vitest";
import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import { PLATFORM_TABLE_HEAD } from "@/components/platform/platform-table-classes";

describe("platform table", () => {
  it("uses the unified table head size and padding", () => {
    expect(PLATFORM_TABLE_HEAD).toContain("text-xs");
    expect(PLATFORM_TABLE_HEAD).toContain("px-4 py-3");
  });

  it("renders an em dash for an empty cell", () => {
    expect(formatEmptyCell("")).toBe("—");
    expect(formatEmptyCell(null)).toBe("—");
    expect(formatEmptyCell(undefined)).toBe("—");
    expect(formatEmptyCell(0)).toBe("0");
  });
});
