import { describe, expect, it } from "vitest";
import { documentCopy } from "@/lib/document-locale-copy";
import { LOCALE_COOKIE } from "@/lib/i18n/locale";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { invoicePdfCookies } from "@/lib/invoice-pdf-chromium";
import { resolvePrintNotesLabel } from "@/lib/invoice-print-model";

describe("resolvePrintNotesLabel", () => {
  it("uses Urdu default notes label for ur-ar when still Notes:", () => {
    const copy = documentCopy("ur-ar");
    expect(resolvePrintNotesLabel("Notes:", copy)).toBe("نوٹ:");
  });

  it("keeps custom notes label on ur-ar", () => {
    const copy = documentCopy("ur-ar");
    expect(resolvePrintNotesLabel("Terms:", copy)).toBe("Terms:");
  });

  it("keeps Notes: on English locale", () => {
    const copy = documentCopy("en");
    expect(resolvePrintNotesLabel("Notes:", copy)).toBe("Notes:");
  });
});

describe("invoicePdfCookies", () => {
  it("includes session and locale cookies", () => {
    const cookies = invoicePdfCookies("https://app.example.com", "sess-token", "ur-ar");
    const names = cookies.map((c) => c.name);
    expect(names).toContain(SESSION_COOKIE);
    expect(names).toContain(LOCALE_COOKIE);
    const locale = cookies.find((c) => c.name === LOCALE_COOKIE);
    expect(locale?.value).toBe("ur-ar");
  });

  it("normalizes missing locale to en", () => {
    const cookies = invoicePdfCookies("http://localhost:3000", "sess", undefined);
    const locale = cookies.find((c) => c.name === LOCALE_COOKIE);
    expect(locale?.value).toBe("en");
  });
});
