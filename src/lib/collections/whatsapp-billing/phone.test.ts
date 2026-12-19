import { describe, expect, it } from "vitest";
import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";

describe("billingPhone", () => {
  it("normalizes Pakistan local and international formats to E.164", () => {
    expect(billingPhone("03001234567")).toEqual({ ok: true, e164: "+923001234567" });
    expect(billingPhone("0300-1234567")).toEqual({ ok: true, e164: "+923001234567" });
    expect(billingPhone("3001234567")).toEqual({ ok: true, e164: "+923001234567" });
    expect(billingPhone("+92 300 1234567")).toEqual({ ok: true, e164: "+923001234567" });
  });

  it("normalizes international + and 00-prefixed numbers in any layout", () => {
    expect(billingPhone("+971 50 123 4567")).toEqual({ ok: true, e164: "+971501234567" });
    expect(billingPhone("00971 50 123 4567")).toEqual({ ok: true, e164: "+971501234567" });
    expect(billingPhone("+1 (236) 881-2555")).toEqual({ ok: true, e164: "+12368812555" });
    expect(billingPhone("+44 (0) 7911 123456")).toEqual({ ok: true, e164: "+447911123456" });
    expect(billingPhone("056 123 4567")).toEqual({ ok: true, e164: "+966561234567" });
  });

  it("rejects a missing or invalid number", () => {
    expect(billingPhone("")).toEqual({ ok: false, reason: "missing" });
    expect(billingPhone("   ")).toEqual({ ok: false, reason: "missing" });
    expect(billingPhone(null)).toEqual({ ok: false, reason: "missing" });
    expect(billingPhone("12345")).toEqual({ ok: false, reason: "invalid" });
    expect(billingPhone("0212345678")).toEqual({ ok: false, reason: "invalid" });
    expect(billingPhone("03001234567😀")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("billingRetryPhone", () => {
  it("accepts Pakistan local, + international and 00-prefixed international numbers", async () => {
    const { billingRetryPhone } = await import("@/lib/collections/whatsapp-billing/phone");
    expect(billingRetryPhone("0311 7654321")).toEqual({ ok: true, e164: "+923117654321" });
    expect(billingRetryPhone("+971 50 123 4567")).toEqual({ ok: true, e164: "+971501234567" });
    expect(billingRetryPhone("00971 50 123 4567")).toEqual({ ok: true, e164: "+971501234567" });
    expect(billingRetryPhone("+44 7911 123456")).toEqual({ ok: true, e164: "+447911123456" });
  });

  it("reads numbers pasted from WhatsApp in any layout", async () => {
    const { billingRetryPhone } = await import("@/lib/collections/whatsapp-billing/phone");
    expect(billingRetryPhone("+1 (236) 881-2555")).toEqual({ ok: true, e164: "+12368812555" });
    expect(billingRetryPhone("\u202A+971 50 123 4567\u202C")).toEqual({ ok: true, e164: "+971501234567" });
    expect(billingRetryPhone("+44 (0) 7911 123456")).toEqual({ ok: true, e164: "+447911123456" });
    expect(billingRetryPhone("+1.236.881.2555")).toEqual({ ok: true, e164: "+12368812555" });
    expect(billingRetryPhone("tel:+92 311 7654321")).toEqual({ ok: true, e164: "+923117654321" });
    expect(billingRetryPhone("+92\u00A0311\u00A07654321")).toEqual({ ok: true, e164: "+923117654321" });
    expect(billingRetryPhone("+1 (236) 881\u22122555")).toEqual({ ok: true, e164: "+12368812555" });
    expect(billingRetryPhone("+1\u00AD (236)\u2009881\u20112555\uFE0F")).toEqual({ ok: true, e164: "+12368812555" });
    expect(billingRetryPhone("+1 (236) 881-2555 call")).toMatchObject({ ok: false });
    expect(billingRetryPhone("٠٣١١٧٦٥٤٣٢١")).toEqual({ ok: true, e164: "+923117654321" });
  });

  it("rejects blank, short and unprefixed foreign numbers", async () => {
    const { billingRetryPhone } = await import("@/lib/collections/whatsapp-billing/phone");
    expect(billingRetryPhone("").ok).toBe(false);
    expect(billingRetryPhone("12345").ok).toBe(false);
    expect(billingRetryPhone("+12").ok).toBe(false);
  });
});
