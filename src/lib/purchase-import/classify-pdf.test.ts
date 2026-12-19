import { describe, expect, it } from "vitest";
import {
  countMeaningfulCharacters,
  controlReplacementRatio,
  pageTableSignals,
  shouldUseVisionFromPageTexts,
} from "@/lib/purchase-import/classify-pdf";

describe("purchase import PDF classifier", () => {
  it("selects text mode for a dense digital invoice page", () => {
    const page = `
      Vendor NTN 1234567 STRN 9876543210987
      Qty Rate Amount Total HS UOM
      Widget A industrial bolt grade 8 10 500 5000 0101.2100 pcs
      Widget B steel washer zinc plated 20 250 5000 7208.1000 pcs
      Widget C copper cable 2.5mm 15 400 6000 7408.1100 kg
      Widget D PVC conduit heavy duty 8 300 2400 3917.4000 pcs
      Subtotal 18400 Sales Tax 18 percent 3312 Grand Total 21712
      Invoice date 2024-05-01 PO 4455 Delivery Challan DC-7788
      Buyer address 12 Industrial Estate Lahore Punjab Pakistan
    `;
    expect(shouldUseVisionFromPageTexts([page])).toBe(false);
    expect(countMeaningfulCharacters(page)).toBeGreaterThan(250);
    const signals = pageTableSignals(page);
    expect(signals.keywordHits).toBeGreaterThanOrEqual(2);
    expect(signals.longNumbers).toBeGreaterThanOrEqual(6);
  });

  it("selects vision mode for near-empty scans", () => {
    const page = "   \n  ";
    expect(countMeaningfulCharacters(page)).toBeLessThan(250);
    expect(shouldUseVisionFromPageTexts([page])).toBe(true);
  });

  it("selects vision when control characters dominate a page", () => {
    const noisy = "\uFFFD\uFFFD\uFFFDabc";
    expect(controlReplacementRatio(noisy)).toBeGreaterThan(0.12);
    expect(shouldUseVisionFromPageTexts([noisy])).toBe(true);
  });

  it("does not force vision when a letterhead page is sparse but another page has table signal", () => {
    const letterhead = "Acme Traders\nLahore";
    const table = `
      NTN 7654321 STRN 1122334455667
      Qty Rate Amount Total HS UOM
      Industrial bolt M10 grade 8 100 50 5000 5000 0101.2100 pcs
      Steel plate cold rolled 200 25 5000 5000 7208.1000 kg
      Copper wire 2.5mm 300 10 3000 3000 7408.1100 kg
      PVC pipe schedule 40 400 15 6000 6000 3917.4000 pcs
      Subtotal 21000 Tax 3780 Grand Total 24780 Invoice 2024-06-02
    `;
    expect(shouldUseVisionFromPageTexts([letterhead, table])).toBe(false);
  });
});
