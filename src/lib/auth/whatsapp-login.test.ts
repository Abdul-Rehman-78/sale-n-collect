import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/app-settings", () => ({
  getAccountSetting: async (key: string) => store.get(key) ?? null,
  setAccountSetting: async (key: string, value: string) => {
    store.set(key, value);
  },
  clearAccountSetting: async (key: string) => {
    store.delete(key);
  },
}));

import { createLoginOtp, reserveLoginOtpSend, verifyLoginOtp } from "./login-otp";
import {
  bindVerifiedWhatsApp,
  findUserIdByVerifiedPhone,
  unlinkVerifiedWhatsApp,
  whatsAppLoginKey,
} from "./whatsapp-login";
import { createWhatsAppLinkOtp, reserveWhatsAppLinkSend, verifyWhatsAppLinkOtp } from "./whatsapp-link";
import { userProfileSettingKey } from "@/lib/user-profile";

const PHONE = "+923001234567";

describe("verified WhatsApp binding", () => {
  beforeEach(() => {
    store.clear();
    vi.useRealTimers();
  });

  it("does not treat a saved profile phone as a sign-in identifier", async () => {
    store.set(
      userProfileSettingKey("user-1"),
      JSON.stringify({ phone: PHONE, avatarStyle: "lilac" }),
    );
    expect(await findUserIdByVerifiedPhone(PHONE)).toBeNull();
  });

  it("rejects a second account linking the same number", async () => {
    expect(await bindVerifiedWhatsApp("user-1", PHONE)).toBe(true);
    expect(await bindVerifiedWhatsApp("user-2", PHONE)).toBe(false);
    expect(store.get(whatsAppLoginKey(PHONE))).toBe("user-1");
    expect(await findUserIdByVerifiedPhone(PHONE)).toBe("user-1");
  });

  it("replaces the previous number and unlinks it from sign-in", async () => {
    const next = "+966565098327";
    expect(await bindVerifiedWhatsApp("user-1", PHONE)).toBe(true);
    expect(await bindVerifiedWhatsApp("user-1", next)).toBe(true);
    expect(await findUserIdByVerifiedPhone(PHONE)).toBeNull();
    expect(await findUserIdByVerifiedPhone(next)).toBe("user-1");

    await unlinkVerifiedWhatsApp("user-1");
    expect(await findUserIdByVerifiedPhone(next)).toBeNull();
    expect(store.has(whatsAppLoginKey(next))).toBe(false);
    const profile = JSON.parse(store.get(userProfileSettingKey("user-1")) ?? "{}") as {
      phone?: string;
      phoneVerifiedAt?: string;
    };
    expect(profile.phone).toBeUndefined();
    expect(profile.phoneVerifiedAt).toBeUndefined();
  });
});

describe("login OTP", () => {
  beforeEach(() => {
    store.clear();
    vi.useRealTimers();
  });

  it("accepts the right code once", async () => {
    const code = await createLoginOtp("user-1", "phone", PHONE);
    expect(store.get(`login_otp:phone:${PHONE}`)).not.toContain(code);
    expect(await verifyLoginOtp("phone", PHONE, code)).toBe("user-1");
    expect(await verifyLoginOtp("phone", PHONE, code)).toBeNull();
  });

  it("expires after 15 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const code = await createLoginOtp("user-1", "email", "user@example.com");
    vi.setSystemTime(new Date("2026-01-01T00:16:00Z"));
    expect(await verifyLoginOtp("email", "user@example.com", code)).toBeNull();
  });

  it("rejects the code after five wrong attempts", async () => {
    const code = await createLoginOtp("user-1", "phone", PHONE);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      expect(await verifyLoginOtp("phone", PHONE, wrong)).toBeNull();
    }
    expect(await verifyLoginOtp("phone", PHONE, code)).toBeNull();
  });

  it("stops login code sends after five in an hour", async () => {
    for (let i = 0; i < 5; i += 1) expect(await reserveLoginOtpSend("phone", PHONE)).toBe(true);
    expect(await reserveLoginOtpSend("phone", PHONE)).toBe(false);
  });
});

describe("WhatsApp link OTP", () => {
  beforeEach(() => {
    store.clear();
    vi.useRealTimers();
  });

  it("links only when the code matches, and locks after five wrong tries", async () => {
    const code = await createWhatsAppLinkOtp("user-1", PHONE);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      expect(await verifyWhatsAppLinkOtp("user-1", PHONE, wrong)).toBeNull();
    }
    expect(await verifyWhatsAppLinkOtp("user-1", PHONE, code)).toBeNull();
  });

  it("returns the number when the link code is valid", async () => {
    const code = await createWhatsAppLinkOtp("user-1", PHONE);
    expect(await verifyWhatsAppLinkOtp("user-1", PHONE, code)).toBe(PHONE);
    expect(await bindVerifiedWhatsApp("user-1", PHONE)).toBe(true);
    expect(await findUserIdByVerifiedPhone(PHONE)).toBe("user-1");
  });

  it("expires a link code after 15 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const code = await createWhatsAppLinkOtp("user-1", PHONE);
    vi.setSystemTime(new Date("2026-01-01T00:16:00Z"));
    expect(await verifyWhatsAppLinkOtp("user-1", PHONE, code)).toBeNull();
  });

  it("allows five link sends per user each hour", async () => {
    for (let i = 0; i < 5; i += 1) expect(await reserveWhatsAppLinkSend("user-1")).toBe(true);
    expect(await reserveWhatsAppLinkSend("user-1")).toBe(false);
  });
});
