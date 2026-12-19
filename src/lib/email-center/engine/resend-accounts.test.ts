import { describe, expect, it } from "vitest";
import { fingerprintResendKey } from "../transports/resend";
import { faultMark, platformSendAccounts, readMark } from "./resend-accounts";

const NOW = Date.parse("2026-11-07T10:00:00.000Z");
const FUTURE = "2026-11-08T00:00:00.000Z";
const input = {
  primary: { apiKeys: ["re_primary"], fromEmail: "main@x.test" },
  fallbacks: [
    { apiKeys: ["re_one"], fromEmail: "one@x.test" },
    { apiKeys: ["re_two"], fromEmail: "two@x.test" },
  ],
  nowMs: NOW,
};

describe("platformSendAccounts", () => {
  it("marks the primary as in use when nothing is exhausted", () => {
    const accounts = platformSendAccounts({ ...input, marks: {} });
    expect(accounts.map((a) => a.inUse)).toEqual([true, false, false]);
  });

  it("moves 'in use' to the first account that is not out of quota", () => {
    const marks = { [fingerprintResendKey("re_primary")]: FUTURE, [fingerprintResendKey("re_one")]: FUTURE };
    const accounts = platformSendAccounts({ ...input, marks });
    expect(accounts.map((a) => a.inUse)).toEqual([false, false, true]);
    expect(accounts[0]!.exhaustedUntil).toBe(FUTURE);
    expect(accounts[2]!.exhaustedUntil).toBeNull();
  });

  it("ignores a mark that has already cleared", () => {
    const marks = { [fingerprintResendKey("re_primary")]: "2026-11-07T00:00:00.000Z" };
    const accounts = platformSendAccounts({ ...input, marks });
    expect(accounts[0]).toMatchObject({ inUse: true, exhaustedUntil: null });
  });

  it("shows the primary when every account is marked, as the gateway then tries it first", () => {
    const marks = Object.fromEntries(["re_primary", "re_one", "re_two"].map((k) => [fingerprintResendKey(k), FUTURE]));
    expect(platformSendAccounts({ ...input, marks }).map((a) => a.inUse)).toEqual([true, false, false]);
  });
});

describe("fault marks", () => {
  it("reads quota and fault marks and rejects junk", () => {
    expect(readMark(FUTURE)).toEqual({ untilMs: Date.parse(FUTURE), issue: "quota" });
    expect(readMark(faultMark(FUTURE))).toEqual({ untilMs: Date.parse(FUTURE), issue: "fault" });
    expect(readMark("nonsense")).toBeNull();
    expect(readMark(undefined)).toBeNull();
  });

  it("shows why an account is out", () => {
    const marks = { [fingerprintResendKey("re_primary")]: faultMark(FUTURE), [fingerprintResendKey("re_one")]: FUTURE };
    const accounts = platformSendAccounts({ ...input, marks });
    expect(accounts.map((a) => a.issue)).toEqual(["fault", "quota", null]);
    expect(accounts.map((a) => a.inUse)).toEqual([false, false, true]);
  });
});
