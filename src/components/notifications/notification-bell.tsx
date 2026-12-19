"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bell, Check, RefreshCw } from "lucide-react";
import {
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationRow,
} from "@/actions/notifications";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// The bell is mounted on every ERP page, so each open tab polls this. Focus still refreshes it immediately.
/** Unread count refresh. Every 20 minutes (was 10, originally 2) to keep background server work low. */
const POLL_MS = 1_200_000;
const UNREAD_CACHE_TTL_MS = 60_000;
/** A focus event refreshes the count only when the last read is older than this. */
const FOCUS_REFRESH_MIN_MS = 300_000;
/** Bell swing when the panel opens: starts at rest, swings out and settles back. */
const RING_KEYFRAMES = [0, 18, -16, 12, -8, 4, 0];
const SKELETON_ROWS = 4;
const SWEEP_CSS = "@keyframes bell-sweep{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}";
let inFlightUnread: Promise<number> | null = null;
let cachedUnread: { value: number; at: number } | null = null;

/** Hover band under the pointer: its offset and height inside the list. */
type Band = { y: number; h: number } | null;

/** Reads the count from the route handler (not a server action: it is cheaper per poll). */
async function requestUnreadCount(): Promise<number> {
  const res = await fetch("/api/notifications/unread-count", { cache: "no-store", credentials: "same-origin" });
  if (!res.ok) throw new Error(`unread count ${res.status}`);
  const body = (await res.json()) as { count?: unknown };
  return typeof body.count === "number" && body.count > 0 ? body.count : 0;
}

function fetchUnreadNotificationCount(): Promise<number> {
  if (cachedUnread && Date.now() - cachedUnread.at < UNREAD_CACHE_TTL_MS) {
    return Promise.resolve(cachedUnread.value);
  }
  if (inFlightUnread) return inFlightUnread;
  inFlightUnread = requestUnreadCount()
    .then((val) => {
      cachedUnread = { value: val, at: Date.now() };
      return val;
    })
    .finally(() => {
      inFlightUnread = null;
    });
  return inFlightUnread;
}

/** Writes the shared unread cache; kept at module scope so component handlers never reassign module state. */
function setCachedUnread(value: number | null) {
  cachedUnread = value === null ? null : { value, at: Date.now() };
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

/** In-app bell: unread count in the header, and a list of approvals and fiscalize results. */
export function NotificationBell({ className, initialCount }: { className?: string; initialCount?: number }) {
  const [count, setCount] = useState(initialCount ?? 0);
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [ringKey, setRingKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [band, setBand] = useState<Band>(null);
  const reduceMotion = useReducedMotion();

  const refreshCount = useCallback(() => {
    void fetchUnreadNotificationCount().then(setCount).catch(() => undefined);
  }, []);

  // The layout already read the count with its other settings, so a page load makes no call of its own.
  // Without it (older database function) the bell asks once, as before.
  useEffect(() => {
    if (initialCount === undefined) {
      refreshCount();
      return;
    }
    setCachedUnread(initialCount);
    setCount(initialCount);
  }, [initialCount, refreshCount]);

  useEffect(() => {
    // Background tabs do not poll; the focus and visibility handlers catch up when the tab returns.
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      refreshCount();
    }, POLL_MS);
    const refreshIfStale = () => {
      if (cachedUnread && Date.now() - cachedUnread.at < FOCUS_REFRESH_MIN_MS) return;
      refreshCount();
    };
    const onVisibility = () => {
      if (!document.hidden) refreshIfStale();
    };
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshCount]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void listMyNotifications()
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch(() => {
        if (alive) setRows([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, reloadKey]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    setBand(null);
    if (next) setRingKey((key) => key + 1);
  }

  async function markAllRead() {
    await markAllNotificationsRead().catch(() => undefined);
    setCachedUnread(0);
    setCount(0);
    setRows((prev) => prev?.map((row) => ({ ...row, readAt: row.readAt ?? new Date().toISOString() })) ?? prev);
  }

  /** Marks one row read as it is opened; the badge drops by one, and a failed save re-reads the true count. */
  function markOneRead(id: string) {
    const target = rows?.find((row) => row.id === id);
    if (!target || target.readAt) return;
    const next = Math.max(0, count - 1);
    setCachedUnread(next);
    setCount(next);
    setRows((prev) => prev?.map((row) => (row.id === id ? { ...row, readAt: new Date().toISOString() } : row)) ?? prev);
    void markNotificationRead(id).catch(() => {
      setCachedUnread(null);
      refreshCount();
    });
  }

  const unreadTotal = rows ? rows.filter((row) => !row.readAt).length : count;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
            className={cn("relative shrink-0 rounded-xl", className)}
          />
        }
      >
        <motion.span
          key={ringKey}
          className="inline-flex"
          style={{ transformOrigin: "50% 12%" }}
          initial={{ rotate: 0 }}
          animate={ringKey && !reduceMotion ? { rotate: RING_KEYFRAMES } : { rotate: 0 }}
          transition={{ duration: 0.9, ease: "easeInOut" }}
        >
          <Bell className="size-5" aria-hidden />
        </motion.span>
        <AnimatePresence initial={false}>
          {count > 0 && (
            <motion.span
              key={count}
              initial={reduceMotion ? false : { scale: 0.6 }}
              animate={{ scale: [0.6, 1.25, 1] }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ duration: 0.36, ease: "easeOut" }}
              className="absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-[var(--color-destructive,#dc2626)] px-1 text-[10px] font-semibold leading-4 text-white tabular-nums"
            >
              {count > 99 ? "99+" : count}
            </motion.span>
          )}
        </AnimatePresence>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden p-0">
        <style>{SWEEP_CSS}</style>
        <div className="relative flex items-center justify-between gap-2 px-4 pt-3 pb-2.5">
          <p className="text-sm font-semibold">Notifications</p>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh notifications"
              disabled={loading}
              onClick={() => setReloadKey((key) => key + 1)}
              className="rounded-lg"
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={unreadTotal === 0}
              onClick={() => void markAllRead()}
              className="text-[var(--color-forest)]"
            >
              <Check className="size-4" aria-hidden />
              Mark all read
            </Button>
          </div>
          {loading && (
            <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-[var(--color-border-subtle)]">
              <span
                className="block h-full w-1/3 bg-[var(--color-forest)]"
                style={{ animation: reduceMotion ? "none" : "bell-sweep 1.2s ease-in-out infinite" }}
              />
            </span>
          )}
        </div>
        <div
          className="no-scrollbar relative max-h-[min(24rem,60vh)] overflow-y-auto border-t border-[var(--color-border-subtle)]"
          onMouseLeave={() => setBand(null)}
        >
          <motion.div
            aria-hidden
            className="pointer-events-none absolute start-2 end-2 top-0 rounded-xl bg-[#EEE9FB] dark:bg-violet-950/40"
            initial={false}
            animate={{ y: band?.y ?? 0, height: band?.h ?? 0, opacity: band ? 1 : 0 }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
          >
            <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[var(--color-forest)]" />
          </motion.div>
          {rows === null ? (
            <ul aria-label="Loading notifications">
              {Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <li key={index} className="flex items-center gap-3 px-4 py-4">
                  <span className="size-2 shrink-0 animate-pulse rounded-full bg-muted" />
                  <div className="grid min-w-0 flex-1 gap-2">
                    <span className="h-3 animate-pulse rounded-md bg-muted" style={{ width: index % 2 ? "58%" : "70%" }} />
                    <span className="h-2.5 animate-pulse rounded-md bg-muted" style={{ width: index % 2 ? "82%" : "64%" }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : rows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">You have no notifications.</p>
          ) : (
            <ul className="flex flex-col">
              {rows.map((row, index) => {
                const read = !!row.readAt;
                return (
                  <motion.li
                    key={row.id}
                    initial={reduceMotion ? false : { opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: reduceMotion ? 0 : 0.12 + index * 0.07, duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
                    onMouseEnter={(event) => setBand({ y: event.currentTarget.offsetTop, h: event.currentTarget.offsetHeight })}
                    className="group relative"
                  >
                    <Link
                      href={row.href || "/"}
                      onClick={() => {
                        markOneRead(row.id);
                        setOpen(false);
                      }}
                      className="flex items-center gap-3 px-5 py-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-forest)]"
                    >
                      <span
                        aria-hidden
                        className={cn("size-2 shrink-0 rounded-full", read ? "bg-transparent" : "bg-[var(--color-forest)]")}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-5 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">
                          {row.title}
                        </p>
                        {row.body && <p className="truncate text-[13px] leading-[18px] text-muted-foreground">{row.body}</p>}
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(row.createdAt)}</span>
                    </Link>
                  </motion.li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
