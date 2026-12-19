import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: (fn: () => unknown) => fn() }));
vi.mock("@/lib/app-settings", () => ({
  getAccountSetting: async (key: string) => store.get(key) ?? null,
  setAccountSetting: async (key: string, value: string) => {
    store.set(key, value);
  },
  clearAccountSetting: async (key: string) => {
    store.delete(key);
  },
}));

import { createPasswordResetOtp, verifyPasswordResetOtp } from "./password-reset";

const EMAIL = "user@example.com";

describe("password reset OTP", () => {
  beforeEach(() => {
    store.clear();
  });

  it("accepts the right code once and returns the user id", async () => {
    const { code } = await createPasswordResetOtp("user-1", EMAIL);
    expect(await verifyPasswordResetOtp(EMAIL, code)).toBe("user-1");
    expect(await verifyPasswordResetOtp(EMAIL, code)).toBeNull();
  });

  it("rejects a wrong code and never stores the plain code", async () => {
    const { code } = await createPasswordResetOtp("user-1", EMAIL);
    const stored = [...store.values()].join("\n");
    expect(stored).not.toContain(code);

    const wrong = code === "000000" ? "111111" : "000000";
    expect(await verifyPasswordResetOtp(EMAIL, wrong)).toBeNull();
  });

  it("locks out after too many wrong attempts", async () => {
    const { code } = await createPasswordResetOtp("user-1", EMAIL);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      await verifyPasswordResetOtp(EMAIL, wrong);
    }
    expect(await verifyPasswordResetOtp(EMAIL, code)).toBeNull();
  });

  it("rejects malformed codes without a lookup", async () => {
    await createPasswordResetOtp("user-1", EMAIL);
    expect(await verifyPasswordResetOtp(EMAIL, "12ab")).toBeNull();
  });
});
