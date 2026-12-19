import { describe, expect, it } from "vitest";
import {
  applyMergedLimitChoice,
  buildQuotaPatch,
  formFromPolicy,
  isQuotaFormDirty,
  isValidOrgTimezone,
  mergedLimitChoiceFor,
  mergedLimitPreview,
  previewLaneLimit,
  previewPooledLimit,
  sanitizeQuotaPatch,
  switchPoolMode,
  validateQuotaForm,
  type QuotaFormState,
  type QuotaPolicyView,
} from "./quota-form";

const base: QuotaPolicyView = {
  mode: "observe",
  timezone: "Asia/Karachi",
  pendingTimezone: null,
  pendingTimezoneEffectiveAt: null,
  manualLimitMode: "inherit",
  manualLimitValue: null,
  automationLimitMode: "inherit",
  automationLimitValue: null,
  pooledLimitMode: "inherit",
  pooledLimitValue: null,
  poolMode: "split",
  providerReservePercent: 20,
  confirmed: true,
};

describe("buildQuotaPatch", () => {
  it("sends nothing when the draft equals the loaded policy", () => {
    const plan = buildQuotaPatch(base, formFromPolicy(base));
    expect(plan.hasChanges).toBe(false);
    expect(plan.patch).toEqual({});
    expect(plan.enteringEnforce).toBe(false);
    expect(plan.poolChanged).toBe(false);
  });

  it("sends only the field that changed", () => {
    const plan = buildQuotaPatch(base, { ...formFromPolicy(base), providerReservePercent: 30 });
    expect(plan.patch).toEqual({ providerReservePercent: 30 });
  });

  it("never sends timezone or cancelPendingTimezone when the zone is unchanged", () => {
    const pending: QuotaPolicyView = {
      ...base,
      pendingTimezone: "Europe/London",
      pendingTimezoneEffectiveAt: "2026-11-08T19:00:00.000Z",
    };
    const plan = buildQuotaPatch(pending, { ...formFromPolicy(pending), mode: "observe", poolMode: "merged" });
    expect(plan.patch).toEqual({ poolMode: "merged" });
    expect("timezone" in plan.patch).toBe(false);
    expect("cancelPendingTimezone" in plan.patch).toBe(false);
  });

  it("sends the timezone only when it changes from the confirmed zone", () => {
    const plan = buildQuotaPatch(base, { ...formFromPolicy(base), timezone: " Europe/London " });
    expect(plan.patch.timezone).toBe("Europe/London");
  });

  it("flags entering enforce from observe and sends confirm", () => {
    const plan = buildQuotaPatch(base, { ...formFromPolicy(base), mode: "enforce" });
    expect(plan.enteringEnforce).toBe(true);
    expect(plan.patch).toEqual({ mode: "enforce", confirm: true });
  });

  it("flags entering enforce from off", () => {
    const off: QuotaPolicyView = { ...base, mode: "off" };
    const plan = buildQuotaPatch(off, { ...formFromPolicy(off), mode: "enforce" });
    expect(plan.enteringEnforce).toBe(true);
    expect(plan.patch.confirm).toBe(true);
  });

  it("does not re-confirm enforce that is already confirmed and saved", () => {
    const enforce: QuotaPolicyView = { ...base, mode: "enforce", confirmed: true };
    const plan = buildQuotaPatch(enforce, { ...formFromPolicy(enforce), providerReservePercent: 25 });
    expect(plan.enteringEnforce).toBe(false);
    expect(plan.patch).toEqual({ providerReservePercent: 25 });
  });

  it("treats an unconfirmed enforce policy as entering enforce again", () => {
    const unconfirmed: QuotaPolicyView = { ...base, mode: "enforce", confirmed: false };
    const plan = buildQuotaPatch(unconfirmed, formFromPolicy(unconfirmed));
    expect(plan.enteringEnforce).toBe(true);
    expect(plan.patch).toEqual({ mode: "enforce", confirm: true });
  });

  it("leaving enforce needs no confirmation", () => {
    const enforce: QuotaPolicyView = { ...base, mode: "enforce" };
    const plan = buildQuotaPatch(enforce, { ...formFromPolicy(enforce), mode: "observe" });
    expect(plan.enteringEnforce).toBe(false);
    expect(plan.patch).toEqual({ mode: "observe" });
  });

  it("flags a pool change for the apply-today confirmation", () => {
    const plan = buildQuotaPatch(base, { ...formFromPolicy(base), poolMode: "merged" });
    expect(plan.poolChanged).toBe(true);
    expect(plan.patch.poolMode).toBe("merged");
  });

  it("sends a lane with its mode and value together, and value only for custom", () => {
    const custom = buildQuotaPatch(base, {
      ...formFromPolicy(base),
      manualLimitMode: "custom",
      manualLimitValue: 120,
    });
    expect(custom.patch).toEqual({ manualLimitMode: "custom", manualLimitValue: 120 });

    const unlimited = buildQuotaPatch(
      { ...base, manualLimitMode: "custom", manualLimitValue: 120 },
      { ...formFromPolicy({ ...base, manualLimitMode: "custom", manualLimitValue: 120 }), manualLimitMode: "unlimited" },
    );
    expect(unlimited.patch).toEqual({ manualLimitMode: "unlimited", manualLimitValue: null });
  });

  it("does not resend a custom lane whose value is unchanged", () => {
    const custom: QuotaPolicyView = { ...base, automationLimitMode: "custom", automationLimitValue: 40 };
    const plan = buildQuotaPatch(custom, { ...formFromPolicy(custom), mode: "off" });
    expect(plan.patch).toEqual({ mode: "off" });
  });
});

describe("validateQuotaForm", () => {
  const form = formFromPolicy(base);

  it("accepts a valid form", () => {
    expect(validateQuotaForm(form)).toEqual([]);
  });

  it("rejects an unknown timezone", () => {
    expect(validateQuotaForm({ ...form, timezone: "Mars/Olympus" })).toEqual(["timezone_invalid"]);
  });

  it("rejects a custom limit below 1 or non-whole", () => {
    expect(
      validateQuotaForm({ ...form, manualLimitMode: "custom", manualLimitValue: 0 }),
    ).toEqual(["custom_limit_invalid"]);
    expect(
      validateQuotaForm({ ...form, automationLimitMode: "custom", automationLimitValue: 2.5 }),
    ).toEqual(["custom_limit_invalid"]);
  });

  it("keeps the reserve between 0 and 90", () => {
    expect(validateQuotaForm({ ...form, providerReservePercent: 0 })).toEqual([]);
    expect(validateQuotaForm({ ...form, providerReservePercent: 90 })).toEqual([]);
    expect(validateQuotaForm({ ...form, providerReservePercent: 91 })).toEqual(["reserve_out_of_range"]);
    expect(validateQuotaForm({ ...form, providerReservePercent: -1 })).toEqual(["reserve_out_of_range"]);
  });
});

describe("isValidOrgTimezone", () => {
  it("accepts IANA names and rejects blanks and unknown zones", () => {
    expect(isValidOrgTimezone("Asia/Karachi")).toBe(true);
    expect(isValidOrgTimezone("  UTC ")).toBe(true);
    expect(isValidOrgTimezone("")).toBe(false);
    expect(isValidOrgTimezone("   ")).toBe(false);
    expect(isValidOrgTimezone("Not/AZone")).toBe(false);
  });
});

describe("sanitizeQuotaPatch", () => {
  it("drops unknown keys and wrong types", () => {
    expect(
      sanitizeQuotaPatch({
        mode: "observe",
        bogus: true,
        providerReservePercent: "30",
        poolMode: "merged",
      }),
    ).toEqual({ mode: "observe", poolMode: "merged" });
  });

  it("keeps an explicit cancel of a scheduled timezone change", () => {
    expect(sanitizeQuotaPatch({ cancelPendingTimezone: true })).toEqual({ cancelPendingTimezone: true });
    expect(sanitizeQuotaPatch({ cancelPendingTimezone: "yes" })).toEqual({});
  });

  it("keeps confirm only when it is true and returns {} for non-objects", () => {
    expect(sanitizeQuotaPatch({ mode: "enforce", confirm: true })).toEqual({ mode: "enforce", confirm: true });
    expect(sanitizeQuotaPatch({ confirm: "yes" })).toEqual({});
    expect(sanitizeQuotaPatch(null)).toEqual({});
    expect(sanitizeQuotaPatch(["mode"])).toEqual({});
  });
});

describe("merged daily limit choice", () => {
  const pooled = (mode: QuotaFormState["pooledLimitMode"], value: number | null = null) =>
    ({ ...formFromPolicy(base), pooledLimitMode: mode, pooledLimitValue: value }) as QuotaFormState;
  // Lane defaults 50 and 50 at 20% reserve: plan-default pool is 40 + 40 = 80.
  const defaults = { manual: 50, automation: 50 };

  it("reads plan default, unlimited and custom from the one pooled limit", () => {
    expect(mergedLimitChoiceFor(pooled("inherit"))).toBe("plan_default");
    expect(mergedLimitChoiceFor(pooled("unlimited"))).toBe("unlimited");
    expect(mergedLimitChoiceFor(pooled("custom", 70))).toBe("custom");
  });

  it("plan default and unlimited clear the pooled value", () => {
    expect(applyMergedLimitChoice(pooled("custom", 70), "plan_default", defaults)).toMatchObject({
      pooledLimitMode: "inherit",
      pooledLimitValue: null,
    });
    expect(applyMergedLimitChoice(pooled("custom", 70), "unlimited", defaults)).toMatchObject({
      pooledLimitMode: "unlimited",
      pooledLimitValue: null,
    });
  });

  it("custom keeps the current pool number, and otherwise starts from the plan-default pool", () => {
    expect(applyMergedLimitChoice(pooled("custom", 70), "custom", defaults)).toMatchObject({
      pooledLimitMode: "custom",
      pooledLimitValue: 70,
    });
    expect(applyMergedLimitChoice(pooled("inherit"), "custom", defaults)).toMatchObject({
      pooledLimitMode: "custom",
      pooledLimitValue: 80,
    });
  });

  it("builds a patch that carries the pooled change to the server, not the lanes", () => {
    const loaded: QuotaPolicyView = { ...base, poolMode: "merged" };
    const draft = { ...formFromPolicy(loaded), pooledLimitMode: "custom" as const, pooledLimitValue: 100 };
    expect(buildQuotaPatch(loaded, draft).patch).toEqual({ pooledLimitMode: "custom", pooledLimitValue: 100 });
  });

  it("validates a custom pool as one whole number of at least 1, and ignores hidden lanes", () => {
    expect(validateQuotaForm({ ...pooled("custom", 0), poolMode: "merged" })).toContain("custom_limit_invalid");
    expect(validateQuotaForm({ ...pooled("custom", 0), poolMode: "split" })).not.toContain("custom_limit_invalid");
    expect(validateQuotaForm({ ...pooled("custom", 100), poolMode: "merged" })).toEqual([]);
  });
});

describe("switchPoolMode", () => {
  // Lane defaults 50 and 50 at 20% reserve: plan-default pool is 80.
  const defaults = { manual: 50, automation: 50 };
  const lanes = (manual: number, automation: number): QuotaFormState =>
    ({
      ...formFromPolicy(base),
      manualLimitMode: "custom",
      manualLimitValue: manual,
      automationLimitMode: "custom",
      automationLimitValue: automation,
    }) as QuotaFormState;

  it("seeds the pool with the lane sum when a split policy moves to merged", () => {
    expect(switchPoolMode(lanes(60, 40), base, "merged", defaults)).toMatchObject({
      poolMode: "merged",
      pooledLimitMode: "custom",
      pooledLimitValue: 100,
    });
  });

  it("keeps plan default when the lane sum equals the plan-default pool", () => {
    expect(switchPoolMode(formFromPolicy(base), base, "merged", defaults)).toMatchObject({
      poolMode: "merged",
      pooledLimitMode: "inherit",
      pooledLimitValue: null,
    });
  });

  it("seeds unlimited when a lane is unlimited", () => {
    const draft = { ...lanes(60, 40), automationLimitMode: "unlimited" as const, automationLimitValue: null };
    expect(switchPoolMode(draft, base, "merged", defaults)).toMatchObject({
      pooledLimitMode: "unlimited",
      pooledLimitValue: null,
    });
  });

  it("keeps a stored merged pool when switching back to merged", () => {
    const loadedMerged: QuotaPolicyView = { ...base, poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 90 };
    const draft = { ...formFromPolicy(loadedMerged), poolMode: "split" as const };
    expect(switchPoolMode(draft, loadedMerged, "merged", defaults)).toMatchObject({
      poolMode: "merged",
      pooledLimitMode: "custom",
      pooledLimitValue: 90,
    });
  });

  it("keeps a pool the operator already edited in this draft", () => {
    const draft = { ...lanes(60, 40), pooledLimitMode: "custom" as const, pooledLimitValue: 33 };
    expect(switchPoolMode(draft, base, "merged", defaults)).toMatchObject({ pooledLimitValue: 33 });
  });

  it("moving back to split changes only the pool mode", () => {
    const draft = { ...lanes(60, 40), poolMode: "merged" as const };
    expect(switchPoolMode(draft, base, "split", defaults)).toEqual({ ...draft, poolMode: "split" });
  });
});

describe("isQuotaFormDirty", () => {
  it("is false until the draft differs from the loaded policy", () => {
    expect(isQuotaFormDirty(base, formFromPolicy(base))).toBe(false);
    expect(isQuotaFormDirty(base, { ...formFromPolicy(base), mode: "off" })).toBe(true);
  });

  it("is false again once the draft is restored to the loaded values", () => {
    const edited = { ...formFromPolicy(base), providerReservePercent: 35 };
    expect(isQuotaFormDirty(base, edited)).toBe(true);
    expect(isQuotaFormDirty(base, formFromPolicy(base))).toBe(false);
  });
});

describe("previewLaneLimit", () => {
  it("applies the provider reserve to an inherited platform default", () => {
    expect(previewLaneLimit("inherit", null, 100, 20)).toBe(80);
  });

  it("keeps an unlimited platform default unlimited when inherited", () => {
    expect(previewLaneLimit("inherit", null, null, 20)).toBeNull();
  });

  it("uses the typed custom number and null for unlimited", () => {
    expect(previewLaneLimit("custom", 45, 100, 20)).toBe(45);
    expect(previewLaneLimit("unlimited", null, 100, 20)).toBeNull();
  });
});

describe("previewPooledLimit", () => {
  const defaults = { manual: 100, automation: 50 };
  it("inherits the sum of both lane defaults, each less reserve", () => {
    expect(previewPooledLimit("inherit", null, defaults, 20)).toBe(120);
  });

  it("uses the typed custom number, and null for unlimited", () => {
    expect(previewPooledLimit("custom", 90, defaults, 20)).toBe(90);
    expect(previewPooledLimit("unlimited", null, defaults, 20)).toBeNull();
  });
});

describe("mergedLimitPreview", () => {
  const draft = (over: Partial<QuotaFormState>): QuotaFormState => ({ ...formFromPolicy(base), ...over });
  const defaults = { manual: 100, automation: 50 };

  it("uses the pooled limit and reports headroom", () => {
    const preview = mergedLimitPreview({
      draft: draft({ poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 100 }),
      platformDefaults: defaults,
      combinedUsed: 30,
    });
    expect(preview).toEqual({ newLimit: 100, remainingAfter: 70, wouldBlockToday: false });
  });

  it("previews the plan-default pool", () => {
    const preview = mergedLimitPreview({
      draft: draft({ poolMode: "merged", pooledLimitMode: "inherit" }),
      platformDefaults: defaults,
      combinedUsed: 30,
    });
    expect(preview).toEqual({ newLimit: 120, remainingAfter: 90, wouldBlockToday: false });
  });

  it("reports unlimited when the pool is unlimited", () => {
    const preview = mergedLimitPreview({
      draft: draft({ poolMode: "merged", pooledLimitMode: "unlimited" }),
      platformDefaults: defaults,
      combinedUsed: 30,
    });
    expect(preview).toEqual({ newLimit: null, remainingAfter: null, wouldBlockToday: false });
  });

  it("warns when enforce mode and combined usage already meet the new cap", () => {
    const preview = mergedLimitPreview({
      draft: draft({ mode: "enforce", poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 50 }),
      platformDefaults: defaults,
      combinedUsed: 55,
    });
    expect(preview.newLimit).toBe(50);
    expect(preview.remainingAfter).toBe(0);
    expect(preview.wouldBlockToday).toBe(true);
  });

  it("does not warn outside enforce mode", () => {
    const preview = mergedLimitPreview({
      draft: draft({ mode: "observe", poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 50 }),
      platformDefaults: defaults,
      combinedUsed: 55,
    });
    expect(preview.wouldBlockToday).toBe(false);
  });
});
