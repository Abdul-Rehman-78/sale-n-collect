import { describe, expect, it } from "vitest";
import { managedRouteAvailable, managedSendInUse } from "./managed-route";

const RESEND_READY = { provider: "resend", enabled: true, hasApiKeys: true };

describe("managedRouteAvailable", () => {
  it("is true with an enabled platform Resend row that has keys", () => {
    expect(managedRouteAvailable([RESEND_READY], {})).toBe(true);
  });

  it("is true with only the env Resend key", () => {
    expect(managedRouteAvailable([], { RESEND_API_KEY: "re_env_key_0000000000" })).toBe(true);
  });

  it("is false when the platform row is disabled or has no keys, and no env key exists", () => {
    expect(managedRouteAvailable([{ ...RESEND_READY, enabled: false }], {})).toBe(false);
    expect(managedRouteAvailable([{ ...RESEND_READY, hasApiKeys: false }], {})).toBe(false);
  });
});

describe("managedSendInUse", () => {
  it("is true when available and the company has no active send route", () => {
    expect(managedSendInUse([{ active: false, capabilities: ["send"] }, { active: true, capabilities: ["receive"] }], true)).toBe(true);
  });

  it("is false when the company has an active send route of its own", () => {
    expect(managedSendInUse([{ active: true, capabilities: ["send"] }], true)).toBe(false);
  });

  it("is false when managed sending is not available", () => {
    expect(managedSendInUse([], false)).toBe(false);
  });
});
