import { describe, expect, it } from "vitest";
import { normalizeImportNumberText } from "./number-text";

describe("import number text", () => {
  it("turns Arabic-Indic and Eastern Arabic digits into Western digits", () => {
    expect(normalizeImportNumberText("١٢")).toBe("12");
    expect(normalizeImportNumberText("۳۴")).toBe("34");
    expect(normalizeImportNumberText("1,200.5")).toBe("1,200.5");
  });
});
