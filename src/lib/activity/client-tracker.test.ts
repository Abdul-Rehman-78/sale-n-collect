import { describe, expect, it } from "vitest";
import {
  FLUSH_INTERVAL_MS,
  IDLE_THRESHOLD_MS,
  MAX_FLUSH_SECONDS,
  MIN_FLUSH_COOLDOWN_MS,
  TICK_INTERVAL_MS,
  createActivityTrackerEngine,
  pktDayKey,
  readPendingMap,
  restorePendingSeconds,
  takeFlushPayload,
  type StorageLike,
} from "./client-tracker";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe("pktDayKey", () => {
  it("converts UTC timestamps to Asia/Karachi calendar date", () => {
    // 2026-11-22 20:00:00Z is 2026-11-23 01:00:00 PKT (+05:00)
    expect(pktDayKey(new Date("2026-11-22T20:00:00.000Z"))).toBe("2026-11-23");
    // 2026-11-22 18:30:00Z is 2026-11-22 23:30:00 PKT
    expect(pktDayKey(new Date("2026-11-22T18:30:00.000Z"))).toBe("2026-11-22");
  });
});

describe("createActivityTrackerEngine", () => {
  it("accumulates active ticks and stops after the 3-minute idle cutoff", () => {
    const storage = createMemoryStorage();
    const start = Date.parse("2026-11-23T06:00:00.000Z"); // 11:00 PKT
    const engine = createActivityTrackerEngine({
      storage,
      userId: "u1",
      tabId: "tab-a",
      initiallyVisible: true,
      initialNowMs: start,
    });

    // Two active 15s ticks (30s total)
    engine.recordInteraction(start + 5_000);
    expect(engine.onTick(start + TICK_INTERVAL_MS)).toBeNull();
    engine.recordInteraction(start + 20_000);
    expect(engine.onTick(start + 2 * TICK_INTERVAL_MS)).toBeNull();
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(30);

    // Jump past idle threshold without interactions: only remaining window up to 20s + 180s accrues once
    const afterIdle = start + 20_000 + IDLE_THRESHOLD_MS + 60_000;
    engine.onTick(afterIdle);
    // Further idle ticks add 0 seconds
    const before = readPendingMap(storage, "u1")["2026-11-23"];
    engine.onTick(afterIdle + TICK_INTERVAL_MS);
    engine.onTick(afterIdle + 2 * TICK_INTERVAL_MS);
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(before);
  });

  it("pauses when hidden and deduplicates multiple open tabs via leader lease", () => {
    const storage = createMemoryStorage();
    const start = Date.parse("2026-11-23T06:00:00.000Z");

    const tabA = createActivityTrackerEngine({
      storage,
      userId: "u1",
      tabId: "tab-a",
      initiallyVisible: true,
      initialNowMs: start,
    });
    const tabB = createActivityTrackerEngine({
      storage,
      userId: "u1",
      tabId: "tab-b",
      initiallyVisible: true,
      initialNowMs: start,
    });

    // Tab B claimed leader last on init, so ticking both tabs at +15s only records once (15s, not 30s)
    tabA.onTick(start + TICK_INTERVAL_MS);
    tabB.onTick(start + TICK_INTERVAL_MS);
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(15);

    // Hide Tab B: stops accruing while hidden
    tabB.onVisibilityChange(false, start + TICK_INTERVAL_MS);
    tabB.onTick(start + 2 * TICK_INTERVAL_MS);
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(15);
  });

  it("flushes periodically every 10 minutes, respects cooldown, and drains oldest PKT day first", () => {
    const storage = createMemoryStorage();
    // 2026-11-22 23:58:00 PKT = 2026-11-22T18:58:00Z
    const beforeMidnight = Date.parse("2026-11-22T18:58:00.000Z");
    const engine = createActivityTrackerEngine({
      storage,
      userId: "u1",
      tabId: "tab-a",
      initiallyVisible: true,
      initialNowMs: beforeMidnight,
    });

    engine.recordInteraction(beforeMidnight + 10_000);
    engine.onTick(beforeMidnight + TICK_INTERVAL_MS);
    expect(readPendingMap(storage, "u1")["2026-11-22"]).toBe(15);

    // Cross PKT midnight: 2026-11-23 00:01:00 PKT = 2026-11-22T19:01:00Z
    const afterMidnight = Date.parse("2026-11-22T19:01:00.000Z");
    engine.recordInteraction(afterMidnight - 5_000);
    engine.onTick(afterMidnight);
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBeGreaterThanOrEqual(15);

    // Periodic flush after 10 min drains oldest day first (2026-11-22)
    const flushTime = beforeMidnight + FLUSH_INTERVAL_MS + TICK_INTERVAL_MS;
    engine.recordInteraction(flushTime - 5_000);
    const firstFlush = engine.onTick(flushTime);
    expect(firstFlush).toEqual({ dayKey: "2026-11-22", deltaSeconds: 15 });

    // Immediate second flush within 60s cooldown is throttled
    expect(engine.flushNow(flushTime + 5_000)).toBeNull();

    // After cooldown expires, remaining day (2026-11-23) flushes
    const secondFlush = engine.flushNow(flushTime + MIN_FLUSH_COOLDOWN_MS + 1_000);
    expect(secondFlush?.dayKey).toBe("2026-11-23");
    expect(secondFlush?.deltaSeconds).toBeLessThanOrEqual(MAX_FLUSH_SECONDS);
  });

  it("restores pending seconds when a flush fails and caps each payload to 900s", () => {
    const storage = createMemoryStorage();
    restorePendingSeconds(storage, "u1", "2026-11-23", 1200);
    const payload = takeFlushPayload(storage, "u1", 1_000_000);
    expect(payload).toEqual({ dayKey: "2026-11-23", deltaSeconds: 900 });
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(300);

    restorePendingSeconds(storage, "u1", "2026-11-23", 900);
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(1200);
  });

  it("flushes within the first 60s on immediate hide/close without triggering premature periodic ticks", () => {
    const storage = createMemoryStorage();
    const start = Date.parse("2026-11-23T06:00:00.000Z");
    const engine = createActivityTrackerEngine({
      storage,
      userId: "u1",
      tabId: "tab-a",
      initiallyVisible: true,
      initialNowMs: start,
    });

    engine.recordInteraction(start + 10_000);
    expect(engine.onTick(start + TICK_INTERVAL_MS)).toBeNull();
    engine.recordInteraction(start + 25_000);
    expect(engine.onTick(start + 2 * TICK_INTERVAL_MS)).toBeNull();
    expect(readPendingMap(storage, "u1")["2026-11-23"]).toBe(30);

    // Tab hide / pagehide at +30s should flush immediately via sendBeacon even inside the first minute
    expect(engine.flushNow(start + 30_000)).toEqual({
      dayKey: "2026-11-23",
      deltaSeconds: 30,
    });

    // Follow-up hide/flush within 60s cooldown is throttled
    engine.recordInteraction(start + 35_000);
    expect(engine.flushNow(start + 45_000)).toBeNull();
  });
});
