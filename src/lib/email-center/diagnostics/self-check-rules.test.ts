import { describe, expect, it } from "vitest";

import {
  MAILBOX_SELF_CHECK_COOLDOWN_MS,
  mailboxSelfCheckRetrySeconds,
  mailboxSelfCheckWaitMs,
} from "./self-check-rules";

const SENT = "2026-11-07T10:00:00.000Z";
const SENT_MS = Date.parse(SENT);

describe("mailboxSelfCheckWaitMs", () => {
  const running = [{ id: "imap_challenge", status: "running", checkedAt: SENT }];

  it("blocks a new challenge for 60 seconds after the last one was sent", () => {
    expect(MAILBOX_SELF_CHECK_COOLDOWN_MS).toBe(60_000);
    expect(mailboxSelfCheckWaitMs(running, SENT_MS + 10_000)).toBe(50_000);
    expect(mailboxSelfCheckWaitMs(running, SENT_MS + 59_999)).toBe(1);
  });

  it("allows a challenge once 60 seconds have passed", () => {
    expect(mailboxSelfCheckWaitMs(running, SENT_MS + 60_000)).toBe(0);
    expect(mailboxSelfCheckWaitMs(running, SENT_MS + 120_000)).toBe(0);
  });

  it("ignores stages that have no open challenge", () => {
    expect(mailboxSelfCheckWaitMs([{ id: "imap_challenge", status: "pending", checkedAt: SENT }], SENT_MS)).toBe(0);
    expect(mailboxSelfCheckWaitMs([{ id: "imap_challenge", status: "passed", checkedAt: SENT }], SENT_MS)).toBe(0);
    expect(mailboxSelfCheckWaitMs([{ id: "imap_read", status: "running", checkedAt: SENT }], SENT_MS)).toBe(0);
    expect(mailboxSelfCheckWaitMs([], SENT_MS)).toBe(0);
  });

  it("treats an unreadable time as no open challenge", () => {
    expect(mailboxSelfCheckWaitMs([{ id: "imap_challenge", status: "running", checkedAt: "not-a-time" }], SENT_MS)).toBe(0);
  });
});

describe("mailboxSelfCheckRetrySeconds", () => {
  it("rounds the countdown up to whole seconds", () => {
    const running = [{ id: "imap_challenge", status: "running", checkedAt: SENT }];
    expect(mailboxSelfCheckRetrySeconds(running, SENT_MS + 500)).toBe(60);
    expect(mailboxSelfCheckRetrySeconds(running, SENT_MS + 59_500)).toBe(1);
    expect(mailboxSelfCheckRetrySeconds(running, SENT_MS + 60_000)).toBe(0);
  });
});
