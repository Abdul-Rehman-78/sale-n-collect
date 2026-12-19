import { describe, expect, it } from "vitest";
import {
  cursorBaseFromLookbackUids,
  nextUidRange,
  reconcileUidValidity,
  resolveLookbackMinutes,
  sinceForLookback,
} from "./cursor";
import { MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES } from "./budget";

describe("reconcileUidValidity", () => {
  it("reports a reset and zeroes the cursor when UIDVALIDITY changed", () => {
    expect(
      reconcileUidValidity({ storedUidValidity: 5, lastUidProcessed: 40, serverUidValidity: 9 }),
    ).toEqual({ resetCursor: true, uidValidity: 9, lastUidProcessed: 0 });
  });

  it("keeps the cursor when UIDVALIDITY is unchanged", () => {
    expect(
      reconcileUidValidity({ storedUidValidity: 5, lastUidProcessed: 40, serverUidValidity: 5 }),
    ).toEqual({ resetCursor: false, uidValidity: 5, lastUidProcessed: 40 });
  });

  it("is not a reset on the first sync (no stored UIDVALIDITY)", () => {
    expect(
      reconcileUidValidity({ storedUidValidity: null, lastUidProcessed: null, serverUidValidity: 9 }),
    ).toEqual({ resetCursor: false, uidValidity: 9, lastUidProcessed: null });
  });
});

describe("nextUidRange", () => {
  it("returns the next batch after the cursor, capped at the highest UID", () => {
    expect(
      nextUidRange({
        lastUidProcessed: 10,
        uidValidity: 5,
        serverUidValidity: 5,
        serverHighestUid: 30,
        batchSize: 50,
      }),
    ).toEqual({ resetCursor: false, from: 11, to: 30 });
  });

  it("caps a full batch at the batch size", () => {
    expect(
      nextUidRange({ lastUidProcessed: 0, uidValidity: 5, serverUidValidity: 5, serverHighestUid: 500 }),
    ).toEqual({ resetCursor: false, from: 1, to: 50 });
  });

  it("returns an empty range when the cursor is at the highest UID", () => {
    const range = nextUidRange({
      lastUidProcessed: 30,
      uidValidity: 5,
      serverUidValidity: 5,
      serverHighestUid: 30,
    });
    expect(range.to < range.from).toBe(true);
  });

  it("restarts from UID 1 and reports the reset when UIDVALIDITY changed", () => {
    expect(
      nextUidRange({
        lastUidProcessed: 80,
        uidValidity: 4,
        serverUidValidity: 9,
        serverHighestUid: 3,
      }),
    ).toEqual({ resetCursor: true, from: 1, to: 3 });
  });
});

describe("lookback", () => {
  it("converts a window in minutes to a SINCE date", () => {
    const now = new Date("2026-11-07T10:00:00.000Z");
    expect(sinceForLookback(now, 60).toISOString()).toBe("2026-11-07T09:00:00.000Z");
  });

  it("uses the default window for non-positive or invalid values", () => {
    expect(resolveLookbackMinutes(0)).toBe(MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES);
    expect(resolveLookbackMinutes(-5)).toBe(MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES);
    expect(resolveLookbackMinutes(Number.NaN)).toBe(MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES);
    expect(resolveLookbackMinutes(120)).toBe(120);
  });

  it("sets the cursor base just below the oldest UID in the window", () => {
    expect(cursorBaseFromLookbackUids([12, 7, 9])).toBe(6);
    expect(cursorBaseFromLookbackUids([1])).toBe(0);
    expect(cursorBaseFromLookbackUids([])).toBeNull();
  });
});
