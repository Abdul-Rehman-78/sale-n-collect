import { describe, expect, it } from "vitest";
import {
  DEFAULT_EMAIL_QUOTA_DEFAULTS,
  EMAIL_QUOTA_DEFAULTS_KEY,
  parseEmailQuotaDefaults,
  serializeEmailQuotaDefaults,
  validateEmailQuotaDefaults,
} from "./quota-defaults";

describe("validateEmailQuotaDefaults", () => {
  it("accepts the shipped defaults of 50, 50 and 20", () => {
    const result = validateEmailQuotaDefaults({ manualLimit: 50, automationLimit: 50, providerReservePercent: 20 });
    expect(result).toEqual({ ok: true, value: { manualLimit: 50, automationLimit: 50, providerReservePercent: 20 } });
  });

  it("accepts null as unlimited for either limit", () => {
    const result = validateEmailQuotaDefaults({ manualLimit: null, automationLimit: 1, providerReservePercent: 0 });
    expect(result.ok).toBe(true);
  });

  it("rejects a limit of zero, a negative limit, or a fraction", () => {
    expect(validateEmailQuotaDefaults({ manualLimit: 0, automationLimit: 50, providerReservePercent: 20 })).toEqual({
      ok: false,
      errors: ["manual_limit_invalid"],
    });
    expect(validateEmailQuotaDefaults({ manualLimit: 50, automationLimit: -3, providerReservePercent: 20 })).toEqual({
      ok: false,
      errors: ["automation_limit_invalid"],
    });
    expect(validateEmailQuotaDefaults({ manualLimit: 2.5, automationLimit: 50, providerReservePercent: 20 })).toEqual({
      ok: false,
      errors: ["manual_limit_invalid"],
    });
  });

  it("keeps the reserve whole and between 0 and 90", () => {
    const ok = (reserve: number) =>
      validateEmailQuotaDefaults({ manualLimit: 50, automationLimit: 50, providerReservePercent: reserve }).ok;
    expect(ok(0)).toBe(true);
    expect(ok(90)).toBe(true);
    expect(ok(91)).toBe(false);
    expect(ok(-1)).toBe(false);
    expect(ok(20.5)).toBe(false);
    expect(ok(Number.NaN)).toBe(false);
  });

  it("treats a missing field or a non-object as invalid", () => {
    expect(validateEmailQuotaDefaults({ manualLimit: 50, automationLimit: 50 }).ok).toBe(false);
    expect(validateEmailQuotaDefaults(null).ok).toBe(false);
    expect(validateEmailQuotaDefaults("50").ok).toBe(false);
  });
});

describe("parseEmailQuotaDefaults", () => {
  it("returns the defaults when nothing is stored or the value is unreadable", () => {
    expect(parseEmailQuotaDefaults(null)).toEqual(DEFAULT_EMAIL_QUOTA_DEFAULTS);
    expect(parseEmailQuotaDefaults("")).toEqual(DEFAULT_EMAIL_QUOTA_DEFAULTS);
    expect(parseEmailQuotaDefaults("{not json")).toEqual(DEFAULT_EMAIL_QUOTA_DEFAULTS);
    expect(parseEmailQuotaDefaults('{"manualLimit":0,"automationLimit":50,"providerReservePercent":20}')).toEqual(
      DEFAULT_EMAIL_QUOTA_DEFAULTS,
    );
  });

  it("keeps a stored unlimited (null) limit instead of replacing it with the default", () => {
    const stored = serializeEmailQuotaDefaults({ manualLimit: null, automationLimit: 75, providerReservePercent: 10 });
    expect(parseEmailQuotaDefaults(stored)).toEqual({ manualLimit: null, automationLimit: 75, providerReservePercent: 10 });
  });

  it("uses the platform setting key the send path reads", () => {
    expect(EMAIL_QUOTA_DEFAULTS_KEY).toBe("email_quota_defaults");
  });
});
