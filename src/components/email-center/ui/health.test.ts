import { describe, expect, it } from "vitest";
import { EMAIL_HEALTH_STATES, healthLabel, healthToneFor } from "./health";

describe("healthToneFor", () => {
  it.each([
    ["ready", "ready"],
    ["needs_verification", "warning"],
    ["verifying", "verifying"],
    ["pending_approval", "pending"],
    ["degraded", "warning"],
    ["blocked", "danger"],
    ["expired", "danger"],
    ["not_configured", "not_enabled"],
  ] as const)("maps %s to %s", (health, tone) => {
    expect(healthToneFor(health)).toBe(tone);
  });

  it("covers every health state exactly once", () => {
    expect(EMAIL_HEALTH_STATES).toHaveLength(8);
    for (const state of EMAIL_HEALTH_STATES) {
      expect(healthToneFor(state)).not.toBe("neutral");
    }
  });

  it("falls back to neutral for unknown states", () => {
    expect(healthToneFor("something_new")).toBe("neutral");
    expect(healthToneFor("")).toBe("neutral");
  });

  it("ignores case and surrounding whitespace", () => {
    expect(healthToneFor("  READY ")).toBe("ready");
    expect(healthToneFor("Blocked")).toBe("danger");
  });
});

describe("healthLabel", () => {
  it.each([
    ["ready", "Ready"],
    ["needs_verification", "Action needed"],
    ["verifying", "Verifying"],
    ["pending_approval", "Pending approval"],
    ["degraded", "Degraded"],
    ["blocked", "Blocked"],
    ["expired", "Expired"],
    ["not_configured", "Not enabled"],
  ] as const)("labels %s as %s", (health, label) => {
    expect(healthLabel(health)).toBe(label);
  });

  it("returns Unknown for unrecognised states", () => {
    expect(healthLabel("mystery")).toBe("Unknown");
  });

  it("gives every known state a non-empty label", () => {
    for (const state of EMAIL_HEALTH_STATES) {
      expect(healthLabel(state).length).toBeGreaterThan(0);
    }
  });
});
