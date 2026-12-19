import { describe, expect, it } from "vitest";
import {
  isValidEmail,
  MAX_CC_ADDRESSES,
  normalizeCcList,
  normalizeToList,
  resolvePrimaryRecipient,
  subjectLooksLikeRecipientAutofill,
} from "@/lib/document-email/recipients";

describe("document email recipients", () => {
  it("validates emails", () => {
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
  });

  it("skips when no email", () => {
    const r = resolvePrimaryRecipient("", "");
    expect(r.skipped).toBe(true);
    expect(r.reason).toMatch(/no email/i);
  });

  it("prefers manual override", () => {
    const r = resolvePrimaryRecipient("old@x.com", "new@y.com");
    expect(r.to).toEqual(["new@y.com"]);
  });

  it("detects subject autofill from To", () => {
    expect(
      subjectLooksLikeRecipientAutofill(
        "mirzamani6480@gmail.com",
        "mirzamani6480@gmail.com",
        "Quotation QT-0002 — ISP Engineering",
      ),
    ).toBe(true);
    expect(
      subjectLooksLikeRecipientAutofill(
        "Quotation QT-0002",
        "a@b.co",
        "Quotation QT-0002",
      ),
    ).toBe(false);
  });
});

describe("normalizeCcList", () => {
  it("trims, dedupes case-insensitively and keeps the first spelling", () => {
    const r = normalizeCcList([" Boss@Acme.com ", "boss@acme.com", "ops@acme.com"], "buyer@x.com");
    expect(r).toEqual({ ok: true, cc: ["Boss@Acme.com", "ops@acme.com"] });
  });

  it("removes anyone who is already a To recipient", () => {
    const r = normalizeCcList(["buyer@x.com", "ops@acme.com"], "Buyer@x.com");
    expect(r).toEqual({ ok: true, cc: ["ops@acme.com"] });
  });

  it("accepts an empty list so a sender can remove every CC", () => {
    expect(normalizeCcList([], "buyer@x.com")).toEqual({ ok: true, cc: [] });
  });

  it("rejects an invalid address instead of dropping it silently", () => {
    const r = normalizeCcList(["ops@acme.com", "not-an-email"], "buyer@x.com");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("not-an-email");
  });

  it("rejects a list longer than the limit", () => {
    const many = Array.from({ length: MAX_CC_ADDRESSES + 1 }, (_, i) => `u${i}@acme.com`);
    expect(normalizeCcList(many, "buyer@x.com").ok).toBe(false);
  });
});

describe("normalizeToList", () => {
  it("accepts one or many addresses and removes duplicates", () => {
    expect(normalizeToList("a@x.com")).toEqual({ ok: true, to: ["a@x.com"] });
    expect(normalizeToList("a@x.com, B@x.com; A@X.com")).toEqual({ ok: true, to: ["a@x.com", "B@x.com"] });
  });

  it("rejects an empty list and any invalid address instead of dropping it", () => {
    expect(normalizeToList("  ")).toMatchObject({ ok: false });
    expect(normalizeToList("a@x.com, oops")).toMatchObject({ ok: false, message: expect.stringContaining("oops") });
  });

  it("caps the number of recipients", () => {
    const many = Array.from({ length: 21 }, (_, i) => `u${i}@x.com`).join(",");
    expect(normalizeToList(many)).toMatchObject({ ok: false });
  });
});
