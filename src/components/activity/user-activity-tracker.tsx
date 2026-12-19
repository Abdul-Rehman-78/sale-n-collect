"use client";

import { useEffect } from "react";
import {
  ACTIVITY_ENDPOINT,
  createActivityTrackerEngine,
  restorePendingSeconds,
  TICK_INTERVAL_MS,
  type ActivityPulsePayload,
} from "@/lib/activity/client-tracker";

function makeTabId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function sendPayloadWithFetch(
  payload: ActivityPulsePayload,
  userId: string,
): Promise<void> {
  try {
    const res = await fetch(ACTIVITY_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
      credentials: "same-origin",
    });
    if (res.ok) {
      return;
    }
    if (res.status >= 500) {
      restorePendingSeconds(window.localStorage, userId, payload.dayKey, payload.deltaSeconds);
    }
  } catch {
    restorePendingSeconds(window.localStorage, userId, payload.dayKey, payload.deltaSeconds);
  }
}

function sendPayloadWithBeacon(
  payload: ActivityPulsePayload,
  userId: string,
): void {
  const body = JSON.stringify(payload);
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const sent = navigator.sendBeacon(
      ACTIVITY_ENDPOINT,
      new Blob([body], { type: "application/json" }),
    );
    if (sent) {
      return;
    }
  }
  void sendPayloadWithFetch(payload, userId);
}

/**
 * Tracks active ERP usage per authenticated company user with zero polling overhead:
 * - Stops counting after 3 minutes of inactivity or whenever the tab is hidden.
 * - Deduplicates multiple open tabs via a localStorage leader lease.
 * - Flushes at most once every 10 minutes via fetch, or on tab hide/close via sendBeacon.
 */
export function UserActivityTracker({
  userId,
  userRole,
}: {
  userId: string;
  userRole: string;
}) {
  useEffect(() => {
    if (!userId || userRole === "superadmin" || typeof window === "undefined") {
      return;
    }

    const tabId = makeTabId();

    const engine = createActivityTrackerEngine({
      storage: window.localStorage,
      userId,
      tabId,
      initiallyVisible: document.visibilityState === "visible",
    });

    let lastInteractionThrottleAt = 0;
    const onInteraction = () => {
      const now = Date.now();
      if (now - lastInteractionThrottleAt < 1000) return;
      lastInteractionThrottleAt = now;
      engine.recordInteraction(now);
    };

    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      if (!visible) {
        const payload = engine.flushNow(Date.now());
        engine.onVisibilityChange(false, Date.now());
        if (payload) sendPayloadWithBeacon(payload, userId);
      } else {
        engine.onVisibilityChange(true, Date.now());
      }
    };

    const onPageHide = () => {
      const payload = engine.flushNow(Date.now());
      engine.onVisibilityChange(false, Date.now());
      if (payload) sendPayloadWithBeacon(payload, userId);
    };

    const timer = window.setInterval(() => {
      const payload = engine.onTick(Date.now());
      if (payload) void sendPayloadWithFetch(payload, userId);
    }, TICK_INTERVAL_MS);

    const events: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "wheel",
      "touchstart",
      "scroll",
    ];
    for (const eventName of events) {
      window.addEventListener(eventName, onInteraction, { passive: true });
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.clearInterval(timer);
      for (const eventName of events) {
        window.removeEventListener(eventName, onInteraction);
      }
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      engine.onVisibilityChange(false, Date.now());
    };
  }, [userId, userRole]);

  return null;
}
