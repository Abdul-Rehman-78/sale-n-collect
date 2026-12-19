import { describe, expect, it } from "vitest";
import { validateTemplateDraft } from "./template-draft";

describe("studio draft validation", () => {
  it("rejects unsupported keys and excessive lengths", () => {
    expect(() => validateTemplateDraft("inv_fbr_tax_standard", { subject: "x" })).toThrow();
    expect(() => validateTemplateDraft("inv_fbr_tax_standard", { heading: "x".repeat(81) })).toThrow();
  });
  it("requires a valid collection brand color", () => {
    expect(() => validateTemplateDraft("inv_col_standard", { accentColor: "red" }, true)).toThrow();
    expect(validateTemplateDraft("inv_col_standard", { accentColor: "#274b3f" }, true)).toEqual({ accentColor: "#274b3f" });
  });
});
