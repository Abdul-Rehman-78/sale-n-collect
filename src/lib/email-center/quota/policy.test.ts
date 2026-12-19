import { describe, expect, it } from "vitest";

import {
  applyPolicyPatch,
  applyProviderReserve,
  decideReservation,
  defaultQuotaPolicy,
  dayKeyFor,
  effectiveMode,
  isValidTimezone,
  limitForLane,
  materializePendingTimezone,
  QuotaPolicyError,
  resolveEffectiveLimits,
  resolveEffectiveTimezone,
  sumLimits,
  warningLevel,
  windowFor,
  type EmailQuotaPolicy,
} from "./policy";

const NOW = new Date("2026-11-07T10:00:00.000Z");

function policy(overrides: Partial<EmailQuotaPolicy> = {}): EmailQuotaPolicy {
  return { ...defaultQuotaPolicy("tenant-1", NOW), mode: "observe", ...overrides };
}

describe("applyProviderReserve", () => {
  it("withholds ceil(limit * percent / 100)", () => {
    expect(applyProviderReserve(50, 20)).toBe(40);
    expect(applyProviderReserve(50, 0)).toBe(50);
    expect(applyProviderReserve(50, 100)).toBe(0);
    expect(applyProviderReserve(7, 20)).toBe(5);
    expect(applyProviderReserve(1, 20)).toBe(0);
    expect(applyProviderReserve(0, 20)).toBe(0);
    expect(applyProviderReserve(100, 33)).toBe(67);
  });

  it("clamps the percent to 0..100 and treats NaN as the default 20", () => {
    expect(applyProviderReserve(50, 150)).toBe(0);
    expect(applyProviderReserve(50, -5)).toBe(50);
    expect(applyProviderReserve(50, Number.NaN)).toBe(40);
  });
});

describe("resolveEffectiveLimits", () => {
  it("inherits both lanes from the platform defaults with the reserve applied", () => {
    expect(resolveEffectiveLimits(policy())).toEqual({
      manual: 40,
      automation: 40,
      pooled: 80,
      pool: "split",
      reservePercent: 20,
    });
  });

  it("uses platform overrides passed in", () => {
    const limits = resolveEffectiveLimits(policy(), { manualLimit: 100, automationLimit: 10 });
    expect(limits.manual).toBe(80);
    expect(limits.automation).toBe(8);
  });

  it("unlimited is null and gets no reserve", () => {
    const limits = resolveEffectiveLimits(policy({ manualLimitMode: "unlimited", automationLimitMode: "unlimited" }));
    expect(limits.manual).toBeNull();
    expect(limits.automation).toBeNull();
  });

  it("custom is used as set, without the reserve", () => {
    const limits = resolveEffectiveLimits(
      policy({ manualLimitMode: "custom", manualLimitValue: 30, automationLimitMode: "custom", automationLimitValue: 1 }),
    );
    expect(limits.manual).toBe(30);
    expect(limits.automation).toBe(1);
  });

  it("a malformed custom value falls back to the inherited default", () => {
    expect(resolveEffectiveLimits(policy({ manualLimitMode: "custom", manualLimitValue: null })).manual).toBe(40);
    expect(resolveEffectiveLimits(policy({ manualLimitMode: "custom", manualLimitValue: 0 })).manual).toBe(40);
    expect(resolveEffectiveLimits(policy({ manualLimitMode: "custom", manualLimitValue: 2.5 })).manual).toBe(40);
  });

  it("reserve percent 0 gives the full platform default", () => {
    expect(resolveEffectiveLimits(policy({ providerReservePercent: 0 })).manual).toBe(50);
  });

  it("merged pool inherits the sum of both lane defaults, each less reserve", () => {
    expect(resolveEffectiveLimits(policy({ poolMode: "merged" })).pooled).toBe(80);
    expect(
      resolveEffectiveLimits(policy({ poolMode: "merged" }), { manualLimit: 100, automationLimit: 10 }).pooled,
    ).toBe(88);
  });

  it("merged pool uses a custom value as set, without reserve, and unlimited as null", () => {
    const custom = resolveEffectiveLimits(
      policy({ poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 100 }),
    );
    expect(custom.pooled).toBe(100);
    const unlimited = resolveEffectiveLimits(policy({ poolMode: "merged", pooledLimitMode: "unlimited" }));
    expect(unlimited.pooled).toBeNull();
  });

  it("a malformed pooled custom value falls back to the inherited pool", () => {
    expect(
      resolveEffectiveLimits(policy({ poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: null })).pooled,
    ).toBe(80);
  });

  it("split and merged pool modes are both reported", () => {
    expect(resolveEffectiveLimits(policy({ poolMode: "split" })).pool).toBe("split");
    expect(resolveEffectiveLimits(policy({ poolMode: "merged" })).pool).toBe("merged");
  });

  it("an unknown pool mode from storage reads as split", () => {
    expect(resolveEffectiveLimits(policy({ poolMode: "bogus" as EmailQuotaPolicy["poolMode"] })).pool).toBe("split");
  });
});

describe("sumLimits and limitForLane", () => {
  it("sums finite limits and returns null when either side is unlimited", () => {
    expect(sumLimits(40, 40)).toBe(80);
    expect(sumLimits(null, 40)).toBeNull();
    expect(sumLimits(40, null)).toBeNull();
    expect(sumLimits(null, null)).toBeNull();
  });

  it("split pool checks each lane against its own limit", () => {
    const limits = { manual: 40, automation: 25, pooled: null, pool: "split" as const, reservePercent: 20 };
    expect(limitForLane(limits, "manual")).toBe(40);
    expect(limitForLane(limits, "automation")).toBe(25);
  });

  it("merged pool checks both lanes against the one pooled limit", () => {
    const limits = { manual: 40, automation: 25, pooled: 70, pool: "merged" as const, reservePercent: 20 };
    expect(limitForLane(limits, "manual")).toBe(70);
    expect(limitForLane(limits, "automation")).toBe(70);
    expect(limitForLane({ ...limits, pooled: null }, "manual")).toBeNull();
  });

  it("merged pool ignores the lane limits, so a lane's own cap does not apply", () => {
    const limits = { manual: 10, automation: 10, pooled: 100, pool: "merged" as const, reservePercent: 20 };
    expect(limitForLane(limits, "manual")).toBe(100);
  });
});

describe("warningLevel", () => {
  it("unknown usage reads as unknown and unlimited reads as ok", () => {
    expect(warningLevel(null, 50)).toBe("unknown");
    expect(warningLevel(999, null)).toBe("ok");
  });

  it("thresholds are exact at 80, 90 and 100 percent of a 50 limit", () => {
    expect(warningLevel(0, 50)).toBe("ok");
    expect(warningLevel(39, 50)).toBe("ok");
    expect(warningLevel(40, 50)).toBe("warning80");
    expect(warningLevel(44, 50)).toBe("warning80");
    expect(warningLevel(45, 50)).toBe("warning90");
    expect(warningLevel(49, 50)).toBe("warning90");
    expect(warningLevel(50, 50)).toBe("blocked");
    expect(warningLevel(60, 50)).toBe("blocked");
  });

  it("thresholds are exact on a 10 limit and a 3 limit", () => {
    expect(warningLevel(7, 10)).toBe("ok");
    expect(warningLevel(8, 10)).toBe("warning80");
    expect(warningLevel(9, 10)).toBe("warning90");
    expect(warningLevel(10, 10)).toBe("blocked");
    expect(warningLevel(2, 3)).toBe("ok");
    expect(warningLevel(3, 3)).toBe("blocked");
  });

  it("a zero limit is blocked at zero usage", () => {
    expect(warningLevel(0, 0)).toBe("blocked");
  });

  it("large limits keep exact thresholds", () => {
    expect(warningLevel(799, 1000)).toBe("ok");
    expect(warningLevel(800, 1000)).toBe("warning80");
    expect(warningLevel(900, 1000)).toBe("warning90");
  });
});

describe("decideReservation", () => {
  it("off never blocks, even over the limit, and still reports wouldExceed", () => {
    const result = decideReservation({ mode: "off", used: 60, reserved: 0, units: 1, limit: 50 });
    expect(result.decision).toBe("allow");
    expect(result.wouldExceed).toBe(true);
    expect(result.warning).toBe("blocked");
  });

  it("observe records would_block over the limit and allows under it", () => {
    expect(decideReservation({ mode: "observe", used: 49, reserved: 0, units: 1, limit: 50 }).decision).toBe("allow");
    const over = decideReservation({ mode: "observe", used: 50, reserved: 0, units: 1, limit: 50 });
    expect(over.decision).toBe("would_block");
    expect(over.wouldExceed).toBe(true);
  });

  it("enforce blocks over the limit and allows exactly at it", () => {
    expect(decideReservation({ mode: "enforce", used: 49, reserved: 0, units: 1, limit: 50 }).decision).toBe("allow");
    expect(decideReservation({ mode: "enforce", used: 49, reserved: 0, units: 2, limit: 50 }).decision).toBe("block");
    expect(decideReservation({ mode: "enforce", used: 50, reserved: 0, units: 1, limit: 50 }).decision).toBe("block");
  });

  it("reserved units count toward the check", () => {
    expect(decideReservation({ mode: "enforce", used: 30, reserved: 15, units: 6, limit: 50 }).decision).toBe("block");
    expect(decideReservation({ mode: "enforce", used: 30, reserved: 15, units: 5, limit: 50 }).decision).toBe("allow");
  });

  it("an unlimited lane allows in every mode", () => {
    for (const mode of ["off", "observe", "enforce"] as const) {
      const result = decideReservation({ mode, used: 1_000_000, reserved: 0, units: 5, limit: null });
      expect(result.decision).toBe("allow");
      expect(result.wouldExceed).toBe(false);
      expect(result.warning).toBe("ok");
    }
  });

  it("the warning describes committed usage before this reservation", () => {
    expect(decideReservation({ mode: "enforce", used: 40, reserved: 0, units: 1, limit: 50 }).warning).toBe("warning80");
    expect(decideReservation({ mode: "enforce", used: 49, reserved: 0, units: 1, limit: 50 }).warning).toBe("warning90");
  });

  it("observe at the limit reads blocked on the warning level", () => {
    expect(decideReservation({ mode: "observe", used: 50, reserved: 0, units: 1, limit: 50 }).warning).toBe("blocked");
  });

  it("rejects units below 1 or fractional units", () => {
    expect(() => decideReservation({ mode: "enforce", used: 0, reserved: 0, units: 0, limit: 50 })).toThrow(RangeError);
    expect(() => decideReservation({ mode: "enforce", used: 0, reserved: 0, units: 2.5, limit: 50 })).toThrow(RangeError);
  });
});

describe("effectiveMode", () => {
  it("enforce without confirmation is observe", () => {
    expect(effectiveMode({ mode: "enforce", confirmedAt: null })).toBe("observe");
    expect(effectiveMode({ mode: "enforce", confirmedAt: NOW })).toBe("enforce");
    expect(effectiveMode({ mode: "observe", confirmedAt: null })).toBe("observe");
    expect(effectiveMode({ mode: "off", confirmedAt: null })).toBe("off");
  });
});

describe("day keys and windows", () => {
  it("Asia/Karachi: the last minute of the day is still that day", () => {
    const now = new Date("2026-11-07T18:59:59.999Z"); // 23:59:59 Karachi, 7 Nov
    expect(dayKeyFor("Asia/Karachi", now)).toBe("2026-11-07");
    const window = windowFor("Asia/Karachi", now);
    expect(window.dayKey).toBe("2026-11-07");
    expect(window.startsAt.toISOString()).toBe("2026-11-06T19:00:00.000Z");
    expect(window.endsAt.toISOString()).toBe("2026-11-07T19:00:00.000Z");
  });

  it("Asia/Karachi: the exact midnight starts the next day", () => {
    const now = new Date("2026-11-07T19:00:00.000Z"); // 00:00 Karachi, 8 Nov
    expect(dayKeyFor("Asia/Karachi", now)).toBe("2026-11-08");
    const window = windowFor("Asia/Karachi", now);
    expect(window.startsAt.toISOString()).toBe("2026-11-07T19:00:00.000Z");
    expect(window.endsAt.toISOString()).toBe("2026-11-08T19:00:00.000Z");
  });

  it("Asia/Karachi has no DST: every window is 24 hours", () => {
    const window = windowFor("Asia/Karachi", new Date("2026-03-15T12:00:00.000Z"));
    expect(window.endsAt.getTime() - window.startsAt.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("America/New_York spring forward: the day is 23 hours", () => {
    const window = windowFor("America/New_York", new Date("2026-03-08T15:00:00.000Z"));
    expect(window.dayKey).toBe("2026-03-08");
    expect(window.startsAt.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(window.endsAt.toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect(window.endsAt.getTime() - window.startsAt.getTime()).toBe(23 * 60 * 60 * 1000);
  });

  it("America/New_York fall back: the day is 25 hours", () => {
    const window = windowFor("America/New_York", new Date("2026-11-01T15:00:00.000Z"));
    expect(window.dayKey).toBe("2026-11-01");
    expect(window.startsAt.toISOString()).toBe("2026-11-01T04:00:00.000Z");
    expect(window.endsAt.toISOString()).toBe("2026-11-02T05:00:00.000Z");
    expect(window.endsAt.getTime() - window.startsAt.getTime()).toBe(25 * 60 * 60 * 1000);
  });

  it("isValidTimezone accepts IANA names and rejects others", () => {
    expect(isValidTimezone("Asia/Karachi")).toBe(true);
    expect(isValidTimezone("UTC")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
    expect(isValidTimezone("   ")).toBe(false);
  });
});

describe("pending timezone resolution", () => {
  const pending = {
    timezone: "Asia/Karachi",
    pendingTimezone: "Europe/London",
    pendingTimezoneEffectiveAt: new Date("2026-11-08T19:00:00.000Z"),
  };

  it("keeps the confirmed zone before the boundary", () => {
    expect(resolveEffectiveTimezone(pending, new Date("2026-11-08T18:59:59.999Z"))).toBe("Asia/Karachi");
  });

  it("switches at the boundary (inclusive)", () => {
    expect(resolveEffectiveTimezone(pending, new Date("2026-11-08T19:00:00.000Z"))).toBe("Europe/London");
  });

  it("uses the confirmed zone when nothing is pending", () => {
    expect(
      resolveEffectiveTimezone({ timezone: "Asia/Karachi", pendingTimezone: null, pendingTimezoneEffectiveAt: null }, NOW),
    ).toBe("Asia/Karachi");
  });

  it("materializePendingTimezone folds a due change and returns the same object when nothing is due", () => {
    const due = policy({ ...pending, pendingTimezoneEffectiveAt: new Date("2026-11-07T00:00:00.000Z") });
    const folded = materializePendingTimezone(due, NOW);
    expect(folded.timezone).toBe("Europe/London");
    expect(folded.pendingTimezone).toBeNull();
    expect(folded.pendingTimezoneEffectiveAt).toBeNull();

    const notDue = policy(pending);
    expect(materializePendingTimezone(notDue, NOW)).toBe(notDue);
  });
});

describe("applyPolicyPatch", () => {
  const pendingPolicy = () =>
    policy({
      pendingTimezone: "Asia/Riyadh",
      pendingTimezoneEffectiveAt: new Date("2026-11-08T19:00:00.000Z"),
      automationLimitMode: "custom",
      automationLimitValue: 30,
      confirmedAt: new Date("2026-11-01T00:00:00.000Z"),
    });

  it("a mode change leaves the pending timezone and its boundary alone", () => {
    const next = applyPolicyPatch(pendingPolicy(), { mode: "enforce" }, NOW);
    expect(next.mode).toBe("enforce");
    expect(next.pendingTimezone).toBe("Asia/Riyadh");
    expect(next.pendingTimezoneEffectiveAt?.toISOString()).toBe("2026-11-08T19:00:00.000Z");
  });

  it("repeating the confirmed timezone does not cancel the scheduled change", () => {
    const next = applyPolicyPatch(pendingPolicy(), { timezone: "Asia/Karachi" }, NOW);
    expect(next.timezone).toBe("Asia/Karachi");
    expect(next.pendingTimezone).toBe("Asia/Riyadh");
    expect(next.pendingTimezoneEffectiveAt?.toISOString()).toBe("2026-11-08T19:00:00.000Z");
  });

  it("repeating the pending timezone keeps its original boundary", () => {
    const next = applyPolicyPatch(pendingPolicy(), { timezone: "Asia/Riyadh" }, NOW);
    expect(next.pendingTimezone).toBe("Asia/Riyadh");
    expect(next.pendingTimezoneEffectiveAt?.toISOString()).toBe("2026-11-08T19:00:00.000Z");
  });

  it("a new timezone is scheduled for the next confirmed-zone midnight and keeps limits", () => {
    const next = applyPolicyPatch(policy(), { timezone: "Europe/London" }, NOW);
    expect(next.timezone).toBe("Asia/Karachi");
    expect(next.pendingTimezone).toBe("Europe/London");
    expect(next.pendingTimezoneEffectiveAt?.toISOString()).toBe("2026-11-07T19:00:00.000Z");
    expect(next.manualLimitMode).toBe("inherit");
  });

  it("a different timezone replaces the pending one and keeps the same day boundary", () => {
    const next = applyPolicyPatch(pendingPolicy(), { timezone: "Europe/London" }, NOW);
    expect(next.pendingTimezone).toBe("Europe/London");
    expect(next.pendingTimezoneEffectiveAt?.toISOString()).toBe("2026-11-07T19:00:00.000Z");
    expect(next.automationLimitValue).toBe(30);
  });

  it("a limit change leaves the pending timezone alone", () => {
    const next = applyPolicyPatch(pendingPolicy(), { automationLimitValue: 40 }, NOW);
    expect(next.automationLimitValue).toBe(40);
    expect(next.pendingTimezone).toBe("Asia/Riyadh");
  });

  it("cancelPendingTimezone clears only the pending timezone", () => {
    const next = applyPolicyPatch(pendingPolicy(), { cancelPendingTimezone: true }, NOW);
    expect(next.pendingTimezone).toBeNull();
    expect(next.pendingTimezoneEffectiveAt).toBeNull();
    expect(next.automationLimitValue).toBe(30);
    expect(next.mode).toBe("observe");
  });

  it("folds a due pending change in before applying the patch", () => {
    const due = policy({
      pendingTimezone: "Asia/Riyadh",
      pendingTimezoneEffectiveAt: new Date("2026-11-07T00:00:00.000Z"),
    });
    const next = applyPolicyPatch(due, { mode: "observe" }, NOW);
    expect(next.timezone).toBe("Asia/Riyadh");
    expect(next.pendingTimezone).toBeNull();
  });

  it("does not mutate the input policy", () => {
    const input = pendingPolicy();
    applyPolicyPatch(input, { mode: "enforce", timezone: "Europe/London", confirm: true }, NOW);
    expect(input.mode).toBe("observe");
    expect(input.pendingTimezone).toBe("Asia/Riyadh");
  });

  it("sets updatedAt to now", () => {
    expect(applyPolicyPatch(policy(), { mode: "off" }, NOW).updatedAt).toEqual(NOW);
  });

  it("rejects an unknown timezone", () => {
    expect(() => applyPolicyPatch(policy(), { timezone: "Mars/Olympus" }, NOW)).toThrow(QuotaPolicyError);
  });

  it("custom limits must be whole numbers of at least 1", () => {
    expect(() => applyPolicyPatch(policy(), { manualLimitMode: "custom", manualLimitValue: 0 }, NOW)).toThrow(
      QuotaPolicyError,
    );
    expect(() => applyPolicyPatch(policy(), { manualLimitMode: "custom", manualLimitValue: null }, NOW)).toThrow(
      QuotaPolicyError,
    );
    expect(() => applyPolicyPatch(policy(), { manualLimitMode: "custom", manualLimitValue: 2.5 }, NOW)).toThrow(
      QuotaPolicyError,
    );
    const ok = applyPolicyPatch(policy(), { manualLimitMode: "custom", manualLimitValue: 25 }, NOW);
    expect(ok.manualLimitValue).toBe(25);
  });

  it("switching a lane away from custom clears its value", () => {
    const custom = policy({ automationLimitMode: "custom", automationLimitValue: 30 });
    const inherit = applyPolicyPatch(custom, { automationLimitMode: "inherit" }, NOW);
    expect(inherit.automationLimitMode).toBe("inherit");
    expect(inherit.automationLimitValue).toBeNull();
    const unlimited = applyPolicyPatch(custom, { automationLimitMode: "unlimited" }, NOW);
    expect(unlimited.automationLimitValue).toBeNull();
  });

  it("a value patch on an inherit lane is ignored", () => {
    const next = applyPolicyPatch(policy(), { manualLimitValue: 99 }, NOW);
    expect(next.manualLimitMode).toBe("inherit");
    expect(next.manualLimitValue).toBeNull();
  });

  it("provider reserve must be an integer percentage from 0 to 100", () => {
    expect(() => applyPolicyPatch(policy(), { providerReservePercent: 101 }, NOW)).toThrow(QuotaPolicyError);
    expect(() => applyPolicyPatch(policy(), { providerReservePercent: -1 }, NOW)).toThrow(QuotaPolicyError);
    expect(() => applyPolicyPatch(policy(), { providerReservePercent: 12.5 }, NOW)).toThrow(QuotaPolicyError);
    expect(applyPolicyPatch(policy(), { providerReservePercent: 0 }, NOW).providerReservePercent).toBe(0);
  });

  it("rejects an unknown mode or pool mode", () => {
    expect(() => applyPolicyPatch(policy(), { mode: "maybe" as EmailQuotaPolicy["mode"] }, NOW)).toThrow(QuotaPolicyError);
    expect(() => applyPolicyPatch(policy(), { poolMode: "both" as EmailQuotaPolicy["poolMode"] }, NOW)).toThrow(
      QuotaPolicyError,
    );
  });

  it("enforce needs a confirmation, and confirm stamps the time", () => {
    try {
      applyPolicyPatch(policy(), { mode: "enforce" }, NOW);
      throw new Error("expected refusal");
    } catch (error) {
      expect(error).toBeInstanceOf(QuotaPolicyError);
      expect((error as QuotaPolicyError).code).toBe("EMAIL_CONFIGURATION_REQUIRED");
    }
    const confirmed = applyPolicyPatch(policy(), { mode: "enforce", confirm: true }, NOW);
    expect(confirmed.mode).toBe("enforce");
    expect(confirmed.confirmedAt).toEqual(NOW);
  });

  it("confirm alone, without a mode change, is allowed", () => {
    expect(applyPolicyPatch(policy(), { confirm: true }, NOW).confirmedAt).toEqual(NOW);
  });
});

describe("applyPolicyPatch pooled limit", () => {
  it("sets a custom pooled limit and leaves the lane limits alone", () => {
    const next = applyPolicyPatch(
      policy({ poolMode: "merged", manualLimitMode: "custom", manualLimitValue: 40 }),
      { pooledLimitMode: "custom", pooledLimitValue: 100 },
      NOW,
    );
    expect(next.pooledLimitMode).toBe("custom");
    expect(next.pooledLimitValue).toBe(100);
    expect(next.manualLimitMode).toBe("custom");
    expect(next.manualLimitValue).toBe(40);
  });

  it("clears the value when the pooled limit is inherit or unlimited", () => {
    const custom = policy({ pooledLimitMode: "custom", pooledLimitValue: 100 });
    expect(applyPolicyPatch(custom, { pooledLimitMode: "inherit" }, NOW).pooledLimitValue).toBeNull();
    expect(applyPolicyPatch(custom, { pooledLimitMode: "unlimited" }, NOW).pooledLimitValue).toBeNull();
  });

  it("rejects a custom pooled limit below 1 or fractional", () => {
    expect(() => applyPolicyPatch(policy(), { pooledLimitMode: "custom", pooledLimitValue: 0 }, NOW)).toThrow(QuotaPolicyError);
    expect(() => applyPolicyPatch(policy(), { pooledLimitMode: "custom", pooledLimitValue: 2.5 }, NOW)).toThrow(QuotaPolicyError);
  });

  it("a split to merged switch with no pooled fields keeps the lanes and the stored pool", () => {
    const next = applyPolicyPatch(
      policy({ manualLimitMode: "custom", manualLimitValue: 30, pooledLimitMode: "custom", pooledLimitValue: 75 }),
      { poolMode: "merged" },
      NOW,
    );
    expect(next.poolMode).toBe("merged");
    expect(next.pooledLimitValue).toBe(75);
    expect(next.manualLimitValue).toBe(30);
  });
});

