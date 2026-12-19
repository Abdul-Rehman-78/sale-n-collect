import { describe, expect, it } from "vitest";
import {
  MAILBOX_SYNC_BATCH_SIZE,
  MAILBOX_SYNC_MAX_DURATION_MS,
  MAILBOX_SYNC_MAX_EXAMINED,
  MAILBOX_SYNC_MAX_MUTATIONS,
  planSyncRun,
} from "./budget";

const START = Date.parse("2026-11-07T10:00:00.000Z");

function plan(overrides: Partial<Parameters<typeof planSyncRun>[0]> = {}) {
  return planSyncRun({
    state: { lastUidProcessed: 10, serverHighestUid: 100 },
    now: START + 1000,
    examinedSoFar: 0,
    mutationsSoFar: 0,
    startedAt: START,
    ...overrides,
  });
}

describe("mailbox sync budgets", () => {
  it("uses the agreed constants", () => {
    expect(MAILBOX_SYNC_BATCH_SIZE).toBe(50);
    expect(MAILBOX_SYNC_MAX_EXAMINED).toBe(200);
    expect(MAILBOX_SYNC_MAX_DURATION_MS).toBe(45_000);
    expect(MAILBOX_SYNC_MAX_MUTATIONS).toBe(100);
  });

  it("completes when the cursor has reached the highest UID", () => {
    expect(plan({ state: { lastUidProcessed: 100, serverHighestUid: 100 } })).toEqual({
      continue: false,
      reason: "complete",
    });
  });

  it("stops at the examined limit", () => {
    expect(plan({ examinedSoFar: MAILBOX_SYNC_MAX_EXAMINED })).toEqual({
      continue: false,
      reason: "budget_examined",
    });
    expect(plan({ examinedSoFar: MAILBOX_SYNC_MAX_EXAMINED - 1 }).continue).toBe(true);
  });

  it("stops at the mutation limit", () => {
    expect(plan({ mutationsSoFar: MAILBOX_SYNC_MAX_MUTATIONS })).toEqual({
      continue: false,
      reason: "budget_mutations",
    });
    expect(plan({ mutationsSoFar: MAILBOX_SYNC_MAX_MUTATIONS - 1 }).continue).toBe(true);
  });

  it("stops when the duration budget is spent", () => {
    expect(plan({ now: START + MAILBOX_SYNC_MAX_DURATION_MS })).toEqual({
      continue: false,
      reason: "budget_time",
    });
    expect(plan({ now: START + MAILBOX_SYNC_MAX_DURATION_MS - 1 }).continue).toBe(true);
  });

  it("accepts Date inputs for the clock fields", () => {
    expect(
      plan({ now: new Date(START + MAILBOX_SYNC_MAX_DURATION_MS), startedAt: new Date(START) }),
    ).toEqual({ continue: false, reason: "budget_time" });
  });

  it("reports batch_done with continue when no budget is spent", () => {
    expect(plan()).toEqual({ continue: true, reason: "batch_done" });
  });
});
