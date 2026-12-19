import { describe, expect, it } from "vitest";
import {
  amountInWordsForDocument,
  documentCopy,
  formatBilingualName,
  lineUrduSubtitle,
  printUsesRtlLayout,
} from "./document-locale-copy";

describe("printUsesRtlLayout", () => {
  it("is true only for ur-ar", () => {
    expect(printUsesRtlLayout("ur-ar")).toBe(true);
    expect(printUsesRtlLayout("en")).toBe(false);
    expect(printUsesRtlLayout("ur")).toBe(false);
  });
});

describe("lineUrduSubtitle", () => {
  it("is null when Urdu is blank for every locale", () => {
    for (const locale of ["en", "ur", "ur-ar"] as const) {
      expect(lineUrduSubtitle(undefined, locale)).toBeNull();
      expect(lineUrduSubtitle("   ", locale)).toBeNull();
    }
  });

  it("returns trimmed Urdu only for ur-ar", () => {
    expect(lineUrduSubtitle("  ویجٹ  ", "ur-ar")).toBe("ویجٹ");
    expect(lineUrduSubtitle("ویجٹ", "en")).toBeNull();
    expect(lineUrduSubtitle("ویجٹ", "ur")).toBeNull();
  });
});

describe("documentCopy headings and labels", () => {
  it("keeps en and ur print strings aligned with current English print", () => {
    const en = documentCopy("en");
    const ur = documentCopy("ur");
    expect(en.sellerInformation).toBe("Seller Information");
    expect(ur.sellerInformation).toBe(en.sellerInformation);
    expect(en.amountInWordsLabel).toBe("Amount In Words :");
    expect(ur.amountInWordsLabel).toBe(en.amountInWordsLabel);
    expect(en.totalExclSt).toBe("Total Excl. ST");
    expect(ur.totalExclSt).toBe(en.totalExclSt);
    expect(en.grandTotal).toBe("Grand Total / Total Value Including Tax");
    expect(ur.grandTotal).toBe(en.grandTotal);
    expect(en.heading("sale_invoice")).toEqual({ title: "SALES INVOICE", docNo: "Invoice No" });
    expect(ur.heading("sale_invoice")).toEqual(en.heading("sale_invoice"));
  });

  it("uses glossary Urdu for ur-ar sale invoice heading", () => {
    const ar = documentCopy("ur-ar");
    expect(ar.heading("sale_invoice")).toEqual({ title: "سیل انوائس", docNo: "انوائس نمبر" });
    expect(ar.sellerInformation).toBe("فروخت کنندہ کی معلومات");
    expect(ar.partyBlockTitle("customer")).toBe("خریدار کی معلومات");
    expect(ar.partyBlockTitle("vendor")).toBe("سپلائر کی معلومات");
  });
});

describe("formatBilingualName", () => {
  it("returns secondary only for ur-ar with non-empty Urdu", () => {
    expect(formatBilingualName("Acme Ltd", "یکمی", "ur-ar")).toEqual({
      primary: "Acme Ltd",
      secondary: "یکمی",
    });
    expect(formatBilingualName("Acme Ltd", "یکمی", "en")).toEqual({
      primary: "Acme Ltd",
      secondary: null,
    });
    expect(formatBilingualName("Acme Ltd", "  ", "ur-ar")).toEqual({
      primary: "Acme Ltd",
      secondary: null,
    });
  });
});

describe("amountInWordsForDocument", () => {
  it("matches English words for en and ur", () => {
    const en = amountInWordsForDocument(20_020, "en");
    const ur = amountInWordsForDocument(20_020, "ur");
    expect(en).toMatch(/Twenty/i);
    expect(ur).toBe(en);
  });

  it("uses spelled-out Urdu for ur-ar without English words", () => {
    const ar = amountInWordsForDocument(20_020, "ur-ar");
    expect(ar).toBe("بیس ہزار بیس روپے");
    expect(ar).not.toMatch(/Twenty/i);
  });

  it("writes the rupee word once when paisa is present", () => {
    const ar = amountInWordsForDocument(100.5, "ur-ar");
    expect(ar).toBe("ایک سو روپے اور پچاس پیسے");
    expect(ar.split("روپے").length - 1).toBe(1);
  });
});
