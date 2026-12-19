import { describe, expect, it } from "vitest";
import {
  accountTone,
  checklistFor,
  draftFromStored,
  emptyDraft,
  fieldErrorsFor,
  slotState,
  slotsMoved,
  slotsWithAdded,
  slotsWithEdited,
  slotsWithout,
  storedSlots,
  timeUntil,
  utcClock,
} from "./fallback-model";

const STORED = [
  { fromEmail: "a@one.test", fromName: "One", hasWebhookSecret: true },
  { fromEmail: "b@two.test", fromName: "", hasWebhookSecret: false },
];
const KEEP = { action: "keep" } as const;

describe("slots", () => {
  it("keeps every saved account on Keep, in order", () => {
    expect(storedSlots(STORED).map((s) => [s.source, s.fromEmail, s.apiKey])).toEqual([
      [0, "a@one.test", KEEP],
      [1, "b@two.test", KEEP],
    ]);
  });

  it("adds a new account last, with its key as a replacement", () => {
    const slots = slotsWithAdded(STORED, { ...emptyDraft(), fromEmail: " c@three.test ", keyText: " re_new " });
    expect(slots).toHaveLength(3);
    expect(slots[2]).toMatchObject({ source: null, fromEmail: "c@three.test", apiKey: { action: "replace", value: "re_new" } });
  });

  it("edits one account and keeps its key unless a new one is typed", () => {
    const keepKey = slotsWithEdited(STORED, 1, { ...draftFromStored(STORED[1]!), fromEmail: "z@two.test" });
    expect(keepKey[1]).toMatchObject({ source: 1, fromEmail: "z@two.test", apiKey: KEEP });
    expect(keepKey[0]).toEqual(storedSlots(STORED)[0]);
    const newKey = slotsWithEdited(STORED, 0, { ...draftFromStored(STORED[0]!), keyText: "re_other" });
    expect(newKey[0]!.apiKey).toEqual({ action: "replace", value: "re_other" });
  });

  it("removes one account and lets the rest move up", () => {
    expect(slotsWithout(STORED, 0).map((s) => s.source)).toEqual([1]);
  });

  it("moves an account up or down, and refuses at the ends", () => {
    expect(slotsMoved(STORED, 1, -1)!.map((s) => s.source)).toEqual([1, 0]);
    expect(slotsMoved(STORED, 0, 1)!.map((s) => s.source)).toEqual([1, 0]);
    expect(slotsMoved(STORED, 0, -1)).toBeNull();
    expect(slotsMoved(STORED, 1, 1)).toBeNull();
  });
});

describe("fieldErrorsFor", () => {
  it("reads the server's field names for one account only", () => {
    const fields = ["fallback_2_fromEmail", "fallback_2_apiKey", "fallback_0_fromName", "fallback_2_duplicateKey", "fallbacks_max"];
    expect(fieldErrorsFor(fields, 2)).toEqual({ fromEmail: true, apiKey: true, duplicateKey: true });
    expect(fieldErrorsFor(fields, 0)).toEqual({ fromName: true });
    expect(fieldErrorsFor(undefined, 0)).toEqual({});
  });
});

describe("checklistFor", () => {
  it("shows nothing before the first try", () => {
    expect(checklistFor("idle")).toBeNull();
  });
  it("shows the first check running while the server works", () => {
    expect(checklistFor("running")).toEqual({ key: "run", domain: "wait", save: "wait" });
  });
  it("shows where a failure happened", () => {
    expect(checklistFor("failed", "key")).toEqual({ key: "bad", domain: "wait", save: "wait" });
    expect(checklistFor("failed", "domain")).toEqual({ key: "ok", domain: "bad", save: "wait" });
    expect(checklistFor("failed")).toBeNull();
  });
  it("shows everything done on success", () => {
    expect(checklistFor("done")).toEqual({ key: "ok", domain: "ok", save: "ok" });
  });
});

describe("status and time", () => {
  it("tells in use, standby and out of quota apart", () => {
    expect(accountTone({ fromEmail: "a", exhaustedUntil: "2026-11-08T00:00:00.000Z", issue: "quota", inUse: false })).toBe("quota");
    expect(accountTone({ fromEmail: "a", exhaustedUntil: null, issue: null, inUse: true })).toBe("use");
    expect(accountTone({ fromEmail: "a", exhaustedUntil: null, issue: null, inUse: false })).toBe("standby");
    expect(accountTone(undefined)).toBe("standby");
  });

  it("counts down to the reset and never goes negative", () => {
    const until = "2026-11-08T00:00:00.000Z";
    expect(timeUntil(until, Date.parse("2026-11-07T18:48:00.000Z"))).toEqual({ hours: 5, minutes: 12 });
    expect(timeUntil(until, Date.parse("2026-11-08T01:00:00.000Z"))).toEqual({ hours: 0, minutes: 0 });
    expect(utcClock(until)).toBe("00:00 UTC");
  });

  it("only the first empty slot can be added to", () => {
    expect([1, 2, 3].map((n) => slotState(n, 0))).toEqual(["addable", "locked", "locked"]);
    expect([1, 2, 3].map((n) => slotState(n, 1))).toEqual(["filled", "addable", "locked"]);
    expect([1, 2, 3].map((n) => slotState(n, 3))).toEqual(["filled", "filled", "filled"]);
  });
});
