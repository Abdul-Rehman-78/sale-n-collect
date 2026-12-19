import { describe, expect, it } from "vitest";
import {
  logoDataUrlByteSize,
  readCollectionCustomizationStore,
  sanitizeCollectionInvoiceBranding,
  sharedBrandingFromLegacy,
} from "@/lib/collections/template-customization";

describe("collection template customization", () => {
  it("keeps a valid logo and clips long footer text", () => {
    const logo = `data:image/png;base64,${"A".repeat(16)}`;
    const result = sanitizeCollectionInvoiceBranding({
      logoDataUrl: logo,
      footerText: "x".repeat(500),
      address: "12 Mall Road",
      phone: "03001234567",
      secondaryPhone: "03211234567",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.logoDataUrl).toBe(logo);
    expect(result.value.footerText).toHaveLength(400);
    expect(result.value.phone).toBe("03001234567");
    expect(result.value.secondaryPhone).toBe("03211234567");
  });

  it("rejects a logo over 500 KB", () => {
    const bytes = 520_000;
    const b64 = "A".repeat(Math.ceil((bytes * 4) / 3));
    const result = sanitizeCollectionInvoiceBranding({
      logoDataUrl: `data:image/png;base64,${b64}`,
    });
    expect(result.ok).toBe(false);
    expect(logoDataUrlByteSize(`data:image/png;base64,${b64}`)).toBeGreaterThan(512_000);
  });

  it("uses the Standard Invoice record as the shared branding and keeps each title", () => {
    const raw = JSON.stringify({
      standard: {
        address: "House 3, Lahore",
        phone: "042",
        footerText: "Thanks",
        titleText: "INVOICE",
        logoDataUrl: "data:image/png;base64,AAAA",
      },
      payment_request: {
        address: "Other office",
        phone: "021",
        footerText: "Different footer",
        titleText: "PAYMENT REQUEST",
        logoDataUrl: "",
      },
      bad: { logoDataUrl: "not-an-image" },
    });
    const parsed = readCollectionCustomizationStore(raw);
    expect(parsed.legacy).toBe(true);
    expect(parsed.branding.address).toBe("House 3, Lahore");
    expect(parsed.branding.footerText).toBe("Thanks");
    expect(parsed.branding.logoDataUrl).toContain("data:image/png");
    expect(parsed.titles.standard).toBe("INVOICE");
    expect(parsed.titles.payment_request).toBe("PAYMENT REQUEST");
    expect(parsed.titles.bad).toBeUndefined();
  });

  it("falls back to the first filled structure when Standard Invoice has no branding", () => {
    const rows = {
      standard: {
        logoDataUrl: "",
        address: "",
        phone: "",
        secondaryPhone: "",
        footerText: "",
        titleText: "INVOICE",
      },
      reminder: {
        logoDataUrl: "",
        address: "Reminder lane",
        phone: "0300",
        secondaryPhone: "",
        footerText: "Please pay",
        titleText: "PAYMENT REMINDER",
      },
    };
    expect(sharedBrandingFromLegacy(rows).address).toBe("Reminder lane");
    expect(sharedBrandingFromLegacy(rows).footerText).toBe("Please pay");
  });

  it("reads a shared v2 record without treating it as legacy", () => {
    const raw = JSON.stringify({
      v: 2,
      branding: {
        logoDataUrl: "",
        address: "Shared address",
        phone: "111",
        secondaryPhone: "222",
        footerText: "Shared footer",
      },
      titles: { proforma: "PROFORMA INVOICE" },
    });
    const parsed = readCollectionCustomizationStore(raw);
    expect(parsed.legacy).toBe(false);
    expect(parsed.saved).toBe(true);
    expect(parsed.branding.address).toBe("Shared address");
    expect(parsed.branding.secondaryPhone).toBe("222");
    expect(parsed.titles.proforma).toBe("PROFORMA INVOICE");
  });
});
