"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

export type CommandRecentKind =
  | "page"
  | "document"
  | "party"
  | "item"
  | "receivable"
  | "whatsapp"
  | "company";

export type CommandRecentVisit = {
  href: string;
  title: string;
  subtitle?: string;
  kind: CommandRecentKind;
  visitedAt: number;
};

const VISITS_KEY_PREFIX = "jadeedx-cmdk-visits";
const QUERIES_KEY_PREFIX = "jadeedx-cmdk-queries";
const MAX_VISITS = 6;
const MAX_QUERIES = 5;
const listeners = new Set<() => void>();

function visitsKey(scope: string) {
  return `${VISITS_KEY_PREFIX}:${scope || "default"}`;
}

function queriesKey(scope: string) {
  return `${QUERIES_KEY_PREFIX}:${scope || "default"}`;
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function notify() {
  listeners.forEach((listener) => listener());
}

function readRaw(key: string): string {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function writeRaw(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked; recents gracefully no-op.
  }
  notify();
}

const VALID_KINDS = new Set<CommandRecentKind>([
  "page",
  "document",
  "party",
  "item",
  "receivable",
  "whatsapp",
  "company",
]);

export function parseRecentVisits(raw: string): CommandRecentVisit[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const out: CommandRecentVisit[] = [];
    const seen = new Set<string>();
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.href !== "string" || !rec.href.startsWith("/")) continue;
      if (seen.has(rec.href)) continue;
      if (typeof rec.title !== "string" || !rec.title.trim()) continue;
      seen.add(rec.href);
      const kind: CommandRecentKind =
        typeof rec.kind === "string" && VALID_KINDS.has(rec.kind as CommandRecentKind)
          ? (rec.kind as CommandRecentKind)
          : "page";
      out.push({
        href: rec.href,
        title: rec.title.trim(),
        ...(typeof rec.subtitle === "string" && rec.subtitle.trim() ? { subtitle: rec.subtitle.trim() } : {}),
        kind,
        visitedAt: typeof rec.visitedAt === "number" ? rec.visitedAt : 0,
      });
      if (out.length >= MAX_VISITS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function parseRecentQueries(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === "string" && item.trim().length >= 2)
      .slice(0, MAX_QUERIES);
  } catch {
    return [];
  }
}

/** Recent pages/records and recent searches per browser & user, shared across tabs. */
export function useCommandRecents(scope: string) {
  const vKey = visitsKey(scope);
  const qKey = queriesKey(scope);

  const rawVisits = useSyncExternalStore(
    subscribe,
    () => readRaw(vKey),
    () => "[]",
  );
  const rawQueries = useSyncExternalStore(
    subscribe,
    () => readRaw(qKey),
    () => "[]",
  );

  const visits = useMemo(() => parseRecentVisits(rawVisits), [rawVisits]);
  const queries = useMemo(() => parseRecentQueries(rawQueries), [rawQueries]);

  const recordVisit = useCallback(
    (visit: Omit<CommandRecentVisit, "visitedAt">) => {
      if (!visit.href.startsWith("/") || !visit.title.trim()) return;
      const current = parseRecentVisits(readRaw(vKey));
      const next: CommandRecentVisit[] = [
        { ...visit, title: visit.title.trim(), visitedAt: Date.now() },
        ...current.filter((entry) => entry.href !== visit.href),
      ].slice(0, MAX_VISITS);
      writeRaw(vKey, next);
    },
    [vKey],
  );

  const removeVisit = useCallback(
    (href: string) => {
      const current = parseRecentVisits(readRaw(vKey));
      writeRaw(
        vKey,
        current.filter((entry) => entry.href !== href),
      );
    },
    [vKey],
  );

  const clearVisits = useCallback(() => {
    writeRaw(vKey, []);
  }, [vKey]);

  const recordQuery = useCallback(
    (query: string) => {
      const clean = query.trim();
      if (clean.length < 2) return;
      const current = parseRecentQueries(readRaw(qKey));
      const lower = clean.toLowerCase();
      const next = [clean, ...current.filter((item) => item.toLowerCase() !== lower)].slice(0, MAX_QUERIES);
      writeRaw(qKey, next);
    },
    [qKey],
  );

  const clearQueries = useCallback(() => {
    writeRaw(qKey, []);
  }, [qKey]);

  return {
    visits,
    queries,
    recordVisit,
    removeVisit,
    clearVisits,
    recordQuery,
    clearQueries,
  };
}
