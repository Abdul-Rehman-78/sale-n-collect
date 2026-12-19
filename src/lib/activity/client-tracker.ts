export const PKT_TIMEZONE = "Asia/Karachi";
export const IDLE_THRESHOLD_MS = 180_000; // 3 minutes
export const TICK_INTERVAL_MS = 15_000; // 15 seconds local tick
export const FLUSH_INTERVAL_MS = 600_000; // 10 minutes periodic flush
export const MIN_FLUSH_COOLDOWN_MS = 60_000; // 1 minute cooldown between flushes
export const LEADER_TTL_MS = 25_000;
export const MIN_FLUSH_SECONDS = 15;
export const MAX_FLUSH_SECONDS = 900;

export const ACTIVITY_ENDPOINT = "/api/workspace/activity";

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type ActivityPulsePayload = {
  dayKey: string;
  deltaSeconds: number;
};

type LeaderRecord = {
  tabId: string;
  expiresAt: number;
};

const pktFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PKT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function pktDayKey(date: Date = new Date()): string {
  return pktFormatter.format(date);
}

export function pendingStorageKey(userId: string): string {
  return `jadeedx-activity-pending:${userId}`;
}

export function leaderStorageKey(userId: string): string {
  return `jadeedx-activity-leader:${userId}`;
}

export function lastFlushStorageKey(userId: string): string {
  return `jadeedx-activity-last-flush:${userId}`;
}

function safeReadJson<T>(storage: StorageLike, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(storage: StorageLike, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota/private-mode storage failures.
  }
}

function safeRemove(storage: StorageLike, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore.
  }
}

export function readPendingMap(storage: StorageLike, userId: string): Record<string, number> {
  const parsed = safeReadJson<Record<string, unknown>>(storage, pendingStorageKey(userId));
  if (!parsed || typeof parsed !== "object") return {};
  const clean: Record<string, number> = {};
  for (const [dayKey, value] of Object.entries(parsed)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
    const secs = Math.floor(Number(value));
    if (Number.isFinite(secs) && secs > 0) {
      clean[dayKey] = Math.min(86_400, secs);
    }
  }
  return clean;
}

function pruneOldPendingDays(map: Record<string, number>, currentDayKey: string): Record<string, number> {
  const currentMs = Date.parse(`${currentDayKey}T00:00:00Z`);
  if (!Number.isFinite(currentMs)) return map;
  const minAllowedMs = currentMs - 2 * 86_400_000;
  const next: Record<string, number> = {};
  for (const [key, secs] of Object.entries(map)) {
    const ms = Date.parse(`${key}T00:00:00Z`);
    if (Number.isFinite(ms) && ms >= minAllowedMs && secs > 0) {
      next[key] = secs;
    }
  }
  return next;
}

export function addPendingSeconds(
  storage: StorageLike,
  userId: string,
  dayKey: string,
  seconds: number,
): number {
  const delta = Math.floor(seconds);
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  const current = pruneOldPendingDays(readPendingMap(storage, userId), dayKey);
  const nextTotal = Math.min(86_400, (current[dayKey] ?? 0) + delta);
  current[dayKey] = nextTotal;
  safeWriteJson(storage, pendingStorageKey(userId), current);
  return nextTotal;
}

export function restorePendingSeconds(
  storage: StorageLike,
  userId: string,
  dayKey: string,
  seconds: number,
): void {
  addPendingSeconds(storage, userId, dayKey, seconds);
}

export function claimOrRenewLeader(
  storage: StorageLike,
  userId: string,
  tabId: string,
  nowMs: number,
  forceSteal = false,
): boolean {
  const key = leaderStorageKey(userId);
  const existing = safeReadJson<LeaderRecord>(storage, key);
  if (
    forceSteal ||
    !existing ||
    typeof existing.tabId !== "string" ||
    existing.tabId === tabId ||
    !Number.isFinite(existing.expiresAt) ||
    existing.expiresAt <= nowMs
  ) {
    safeWriteJson(storage, key, { tabId, expiresAt: nowMs + LEADER_TTL_MS } satisfies LeaderRecord);
    return true;
  }
  return false;
}

export function releaseLeader(storage: StorageLike, userId: string, tabId: string): void {
  const key = leaderStorageKey(userId);
  const existing = safeReadJson<LeaderRecord>(storage, key);
  if (existing?.tabId === tabId) {
    safeRemove(storage, key);
  }
}

export function readLastFlushAt(storage: StorageLike, userId: string): number {
  try {
    const raw = storage.getItem(lastFlushStorageKey(userId));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function writeLastFlushAt(storage: StorageLike, userId: string, nowMs: number): void {
  try {
    storage.setItem(lastFlushStorageKey(userId), String(Math.floor(nowMs)));
  } catch {
    // Ignore.
  }
}

export function takeFlushPayload(
  storage: StorageLike,
  userId: string,
  nowMs: number,
  options: {
    minSeconds?: number;
    respectCooldown?: boolean;
    cooldownMs?: number;
  } = {},
): ActivityPulsePayload | null {
  const minSeconds = options.minSeconds ?? MIN_FLUSH_SECONDS;
  const respectCooldown = options.respectCooldown ?? true;
  const cooldownMs = options.cooldownMs ?? MIN_FLUSH_COOLDOWN_MS;

  if (respectCooldown) {
    const lastFlush = readLastFlushAt(storage, userId);
    if (lastFlush > 0 && nowMs - lastFlush < cooldownMs) {
      return null;
    }
  }

  const pending = readPendingMap(storage, userId);
  const orderedDays = Object.keys(pending).sort();
  const targetDay = orderedDays.find((day) => (pending[day] ?? 0) >= minSeconds);
  if (!targetDay) return null;

  const available = pending[targetDay] ?? 0;
  const deltaSeconds = Math.min(MAX_FLUSH_SECONDS, Math.floor(available));
  if (deltaSeconds < minSeconds) return null;

  const remainder = available - deltaSeconds;
  if (remainder > 0) {
    pending[targetDay] = remainder;
  } else {
    delete pending[targetDay];
  }

  safeWriteJson(storage, pendingStorageKey(userId), pending);
  writeLastFlushAt(storage, userId, nowMs);
  return { dayKey: targetDay, deltaSeconds };
}

export type ActivityTrackerRuntime = {
  recordInteraction: (nowMs?: number) => void;
  onVisibilityChange: (visible: boolean, nowMs?: number) => void;
  onTick: (nowMs?: number) => ActivityPulsePayload | null;
  flushNow: (nowMs?: number, bypassCooldown?: boolean) => ActivityPulsePayload | null;
};

export function createActivityTrackerEngine(config: {
  storage: StorageLike;
  userId: string;
  tabId: string;
  initiallyVisible: boolean;
  initialNowMs?: number;
  idleThresholdMs?: number;
  tickIntervalMs?: number;
  flushIntervalMs?: number;
}): ActivityTrackerRuntime {
  const idleThresholdMs = config.idleThresholdMs ?? IDLE_THRESHOLD_MS;
  const tickIntervalMs = config.tickIntervalMs ?? TICK_INTERVAL_MS;
  const flushIntervalMs = config.flushIntervalMs ?? FLUSH_INTERVAL_MS;

  let visible = config.initiallyVisible;
  let lastInteractionAt = config.initialNowMs ?? Date.now();
  let lastTickAt = lastInteractionAt;
  const sessionStartedAt = lastInteractionAt;

  if (visible) {
    claimOrRenewLeader(config.storage, config.userId, config.tabId, lastInteractionAt, true);
  }

  function isActiveAt(nowMs: number): boolean {
    return visible && nowMs - lastInteractionAt < idleThresholdMs;
  }

  function accrueElapsed(nowMs: number): void {
    const elapsedMs = nowMs - lastTickAt;
    if (elapsedMs <= 0) return;

    if (!visible) {
      lastTickAt = nowMs;
      return;
    }

    const activeWindowEnd = Math.min(nowMs, lastInteractionAt + idleThresholdMs);
    const activeMs = Math.max(0, activeWindowEnd - lastTickAt);
    const cappedSeconds = Math.min(
      Math.ceil(tickIntervalMs / 1000) + 5,
      Math.floor(activeMs / 1000),
    );
    lastTickAt = nowMs;

    if (cappedSeconds <= 0) return;
    if (!claimOrRenewLeader(config.storage, config.userId, config.tabId, nowMs, false)) {
      return;
    }

    addPendingSeconds(config.storage, config.userId, pktDayKey(new Date(nowMs)), cappedSeconds);
  }

  function recordInteraction(nowMs = Date.now()): void {
    if (visible && !isActiveAt(nowMs)) {
      // Returning from idle: reset tick baseline so idle gap isn't accrued.
      lastTickAt = nowMs;
    }
    lastInteractionAt = nowMs;
    if (visible) {
      claimOrRenewLeader(config.storage, config.userId, config.tabId, nowMs, true);
    }
  }

  function onVisibilityChange(nextVisible: boolean, nowMs = Date.now()): void {
    if (nextVisible === visible) return;
    if (!nextVisible) {
      accrueElapsed(nowMs);
      visible = false;
      releaseLeader(config.storage, config.userId, config.tabId);
      return;
    }
    visible = true;
    lastInteractionAt = nowMs;
    lastTickAt = nowMs;
    claimOrRenewLeader(config.storage, config.userId, config.tabId, nowMs, true);
  }

  function onTick(nowMs = Date.now()): ActivityPulsePayload | null {
    accrueElapsed(nowMs);
    if (!visible) return null;
    const lastFlush = readLastFlushAt(config.storage, config.userId);
    const periodicAnchor = Math.max(lastFlush, sessionStartedAt);
    if (nowMs - periodicAnchor < flushIntervalMs) {
      return null;
    }
    return takeFlushPayload(config.storage, config.userId, nowMs, {
      minSeconds: MIN_FLUSH_SECONDS,
      respectCooldown: true,
    });
  }

  function flushNow(nowMs = Date.now(), bypassCooldown = false): ActivityPulsePayload | null {
    accrueElapsed(nowMs);
    return takeFlushPayload(config.storage, config.userId, nowMs, {
      minSeconds: MIN_FLUSH_SECONDS,
      respectCooldown: !bypassCooldown,
    });
  }

  return {
    recordInteraction,
    onVisibilityChange,
    onTick,
    flushNow,
  };
}
