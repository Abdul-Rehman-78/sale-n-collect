import { describe, expect, it } from "vitest";
import { splitPlatformFrom } from "./send";

describe("splitPlatformFrom", () => {
  it("splits a named EMAIL_FROM into address and display name", () => {
    expect(splitPlatformFrom("Amekit Sales and Collect <hi@moizdev.tech>")).toEqual({
      address: "hi@moizdev.tech",
      displayName: "Amekit Sales and Collect",
    });
  });

  it("strips quotes around a quoted display name", () => {
    expect(splitPlatformFrom('"Amekit Sales and Collect Mail" <noreply@salesandcollect.com>')).toEqual({
      address: "noreply@salesandcollect.com",
      displayName: "Amekit Sales and Collect Mail",
    });
  });

  it("keeps a bare address and reports no display name", () => {
    expect(splitPlatformFrom("  hi@moizdev.tech  ")).toEqual({
      address: "hi@moizdev.tech",
      displayName: null,
    });
  });
});
