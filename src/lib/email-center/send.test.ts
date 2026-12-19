import { describe, expect, it } from "vitest";
import { splitPlatformFrom } from "./send";

describe("splitPlatformFrom", () => {
  it("splits a named EMAIL_FROM into address and display name", () => {
    expect(splitPlatformFrom("JadeedX ERP <hi@moizdev.tech>")).toEqual({
      address: "hi@moizdev.tech",
      displayName: "JadeedX ERP",
    });
  });

  it("strips quotes around a quoted display name", () => {
    expect(splitPlatformFrom('"JadeedX Mail" <noreply@jadeedx.com>')).toEqual({
      address: "noreply@jadeedx.com",
      displayName: "JadeedX Mail",
    });
  });

  it("keeps a bare address and reports no display name", () => {
    expect(splitPlatformFrom("  hi@moizdev.tech  ")).toEqual({
      address: "hi@moizdev.tech",
      displayName: null,
    });
  });
});
