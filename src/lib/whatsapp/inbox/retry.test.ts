import { describe, expect, it } from "vitest";
import {
  INBOX_REALTIME_STABLE_MS,
  INBOX_SYNC_BURST_GAP_MS,
  INBOX_SYNC_MAX_INTERVAL_MS,
  INBOX_SYNC_MIN_INTERVAL_MS,
  MAX_INBOX_REALTIME_RETRIES,
  nextInboxPollDelayMs,
  planInboxRealtimeRetry,
  planInboxSync,
} from "./retry";

describe("WhatsApp inbox realtime retry budget", () => {
  it("allows ten retries and stops scheduling after the tenth fails", () => {
    let retries = 0;
    let delay = 1_000;
    for (let i = 0; i < MAX_INBOX_REALTIME_RETRIES; i++) {
      const next = planInboxRealtimeRetry(retries, delay);
      expect(next).not.toBeNull();
      retries = next!.retriesScheduled;
      delay = next!.nextDelayMs;
    }
    expect(retries).toBe(10);
    expect(planInboxRealtimeRetry(retries, delay)).toBeNull();
  });

  it("caps exponential retry delays at thirty seconds", () => {
    expect(planInboxRealtimeRetry(0, 1_000)).toEqual({
      retriesScheduled: 1,
      delayMs: 1_000,
      nextDelayMs: 2_000,
    });
    expect(planInboxRealtimeRetry(6, 30_000)?.nextDelayMs).toBe(30_000);
  });

  it("does not refill the budget for a socket that drops before the stable window", () => {
    // A socket that subscribes and drops within the stable window must still reach the cap.
    expect(INBOX_REALTIME_STABLE_MS).toBeGreaterThanOrEqual(60_000);
    let retries = 0;
    let delay = 1_000;
    let scheduled = 0;
    for (let flap = 0; flap < 50; flap++) {
      const next = planInboxRealtimeRetry(retries, delay);
      if (!next) break;
      scheduled += 1;
      retries = next.retriesScheduled;
      delay = next.nextDelayMs;
    }
    expect(scheduled).toBe(MAX_INBOX_REALTIME_RETRIES);
  });
});

describe("WhatsApp inbox fallback poll backoff", () => {
  it("starts at the base cadence and doubles while the count is unchanged", () => {
    expect(nextInboxPollDelayMs(0)).toBe(INBOX_SYNC_MIN_INTERVAL_MS);
    expect(nextInboxPollDelayMs(1)).toBe(INBOX_SYNC_MIN_INTERVAL_MS * 2);
  });

  it("caps the delay and tolerates odd input", () => {
    expect(nextInboxPollDelayMs(2)).toBe(INBOX_SYNC_MIN_INTERVAL_MS * 4);
    expect(nextInboxPollDelayMs(3)).toBe(INBOX_SYNC_MAX_INTERVAL_MS);
    expect(nextInboxPollDelayMs(500)).toBe(INBOX_SYNC_MAX_INTERVAL_MS);
    expect(nextInboxPollDelayMs(-3)).toBe(INBOX_SYNC_MIN_INTERVAL_MS);
  });
});

describe("WhatsApp inbox summary throttle", () => {
  it("allows the first read and then one read per minimum interval", () => {
    expect(planInboxSync(0, 1_700_000_000_000)).toBe(true);
    const last = 1_700_000_000_000;
    expect(planInboxSync(last, last + INBOX_SYNC_MIN_INTERVAL_MS - 1)).toBe(false);
    expect(planInboxSync(last, last + INBOX_SYNC_MIN_INTERVAL_MS)).toBe(true);
  });

  it("uses a short burst gap so a reconnect catch-up and a poll tick are not held back a full minute", () => {
    const last = 1_700_000_000_000;
    expect(planInboxSync(last, last + INBOX_SYNC_BURST_GAP_MS - 1, INBOX_SYNC_BURST_GAP_MS)).toBe(false);
    expect(planInboxSync(last, last + INBOX_SYNC_BURST_GAP_MS, INBOX_SYNC_BURST_GAP_MS)).toBe(true);
    // A poll tick 59.9 s after the last read (timer jitter) still passes the burst gap.
    expect(planInboxSync(last, last + INBOX_SYNC_MIN_INTERVAL_MS - 100, INBOX_SYNC_BURST_GAP_MS)).toBe(true);
  });
});
