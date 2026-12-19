import { describe, expect, it } from "vitest";
import { normalizeExtracted } from "@/lib/purchase-import/extract";
import { computeValidationFlags, hasUsableExtraction } from "@/lib/purchase-import/extraction-result";

describe("hasUsableExtraction", () => {
  it("requires a real line description", () => {
    expect(
      hasUsableExtraction(
        normalizeExtracted({
          vendorName: "Acme",
          grandTotal: 100,
          lines: [{ description: "", qty: 1, rate: 1 }],
        })
      )
    ).toBe(false);

    expect(
      hasUsableExtraction(
        normalizeExtracted({
          lines: [{ description: "Bolt", qty: 2, rate: 5, amount: 10 }],
        })
      )
    ).toBe(true);
  });

  it("does not invent placeholder item lines", () => {
    const doc = normalizeExtracted({
      lines: [{ description: "Item", qty: 1, rate: 1 }],
    });
    expect(doc.lines).toHaveLength(1);
    expect(computeValidationFlags(doc, 0)).not.toContain("missing_lines");
  });
});
