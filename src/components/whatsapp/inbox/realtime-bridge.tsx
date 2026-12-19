"use client";

import { useEffect } from "react";
import { createClient } from "@supabase/supabase-js";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { shouldProcessInboxEvent } from "@/lib/whatsapp/inbox/state";
import {
  INBOX_REALTIME_STABLE_MS,
  INBOX_SYNC_BURST_GAP_MS,
  INBOX_SYNC_MIN_INTERVAL_MS,
  nextInboxPollDelayMs,
  planInboxRealtimeRetry,
  planInboxSync,
} from "@/lib/whatsapp/inbox/retry";

type Bootstrap = {
  url: string;
  key: string;
  token: string;
  expiresAt: number;
  topics: { messages: string; user: string };
};
export type InboxRealtimeState = "connecting" | "connected" | "unavailable" | "paused" | "off";

export type InboxRealtimeEventName =
  | "message.created"
  | "message.updated"
  | "conversation.updated"
  | "ai.run.updated"
  | "attachment.updated"
  | "read.updated";

type InboxRealtimeConversation = {
  id: string;
  recipient?: string;
  profileName?: string;
  preview?: string;
  lastMessageAt?: string;
  lastInboundAt?: string | null;
  [field: string]: unknown;
};
type InboxRealtimeMessagePayload = {
  id: string;
  seq: number;
  conversationId: string;
  direction: "inbound" | "outbound";
  status: string;
  payload: Record<string, unknown>;
  createdAt: string;
  error?: string;
  providerMessageId?: string;
  conversation: InboxRealtimeConversation;
};
export type InboxRealtimeEvent =
  | { event: "message.created" | "message.updated"; payload: InboxRealtimeMessagePayload }
  | { event: "conversation.updated"; payload: { conversation: InboxRealtimeConversation } }
  | { event: "ai.run.updated"; payload: { conversationId: string; runId: string } }
  | { event: "attachment.updated"; payload: { id: string; state: string; conversationId: string } }
  | { event: "read.updated"; payload: { conversationId: string; seq: number; unread: number } };

/**
 * Off the inbox page there is no socket, so the sidebar badge would stay stale. This keeps it fresh with one
 * summary read on mount and on becoming visible, then a slow poll while the tab is visible.
 */
function usePassiveUnreadPoll(active: boolean, scope: string) {
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let lastReadAt = 0;
    let lastUnread: number | null = null;
    // Consecutive reads that saw the same count; each one doubles the next poll delay (see nextInboxPollDelayMs).
    let unchangedPolls = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (minGapMs: number) => {
      const now = Date.now();
      if (!alive || document.visibilityState !== "visible" || !planInboxSync(lastReadAt, now, minGapMs)) return;
      lastReadAt = now;
      try {
        const response = await fetch("/api/whatsapp/inbox/summary", { cache: "no-store" });
        if (!response.ok) {
          lastReadAt = 0;
          return;
        }
        const data = (await response.json()) as { unread?: number };
        if (alive && typeof data.unread === "number") {
          const unread = Math.max(0, data.unread);
          unchangedPolls = unread === lastUnread ? unchangedPolls + 1 : 0;
          lastUnread = unread;
          window.dispatchEvent(new CustomEvent("whatsapp-inbox:unread", { detail: { unread } }));
        }
      } catch {
        lastReadAt = 0;
      }
    };
    const schedule = () => {
      if (!alive) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        await read(INBOX_SYNC_BURST_GAP_MS);
        schedule();
      }, nextInboxPollDelayMs(unchangedPolls));
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      // Coming back to the tab is a reason to look again, so the backoff starts over.
      unchangedPolls = 0;
      void read(INBOX_SYNC_MIN_INTERVAL_MS);
      schedule();
    };
    void read(INBOX_SYNC_BURST_GAP_MS);
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, scope]);
}

/**
 * Live updates are paused (`liveUpdates` false): no socket and no polling. One summary read on mount gives the
 * sidebar badge an initial value; after that it only changes when the inbox page loads or is refreshed.
 */
function useOneShotUnreadRead(active: boolean, scope: string) {
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void (async () => {
      try {
        const response = await fetch("/api/whatsapp/inbox/summary", { cache: "no-store" });
        if (!response.ok || !alive) return;
        const data = (await response.json()) as { unread?: number };
        if (alive && typeof data.unread === "number") {
          window.dispatchEvent(new CustomEvent("whatsapp-inbox:unread", { detail: { unread: Math.max(0, data.unread) } }));
        }
      } catch {
        // Best effort: the badge simply stays at its last value.
      }
    })();
    return () => {
      alive = false;
    };
  }, [active, scope]);
}

/**
 * One private Realtime connection per ERP tab while `live` (the inbox page). Elsewhere, with `enabled`,
 * only the unread badge is refreshed by a slow summary poll (no socket, no toasts).
 */
export function WhatsAppInboxRealtimeBridge({
  enabled,
  scope,
  live = true,
  liveUpdates = true,
}: {
  enabled: boolean;
  scope: string;
  live?: boolean;
  /** False pauses everything below (socket, token calls, unread polling). Set by WHATSAPP_INBOX_LIVE_UPDATES. */
  liveUpdates?: boolean;
}) {
  usePassiveUnreadPoll(enabled && !live && liveUpdates, scope);
  useOneShotUnreadRead(enabled && !liveUpdates, scope);
  useEffect(() => {
    const socketEnabled = enabled && live && liveUpdates;
    // Keep the last badge value when only the socket is off; reset it only when the inbox is unavailable.
    if (!enabled) window.dispatchEvent(new CustomEvent("whatsapp-inbox:unread", { detail: { unread: 0 } }));
    const initialState: InboxRealtimeState = socketEnabled ? "connecting" : enabled && !liveUpdates ? "off" : "unavailable";
    // The inbox page can mount after this effect ran (it streams in), so the state is also kept on `window`.
    (window as Window & { __jadeedxInboxRealtimeState?: InboxRealtimeState }).__jadeedxInboxRealtimeState = initialState;
    window.dispatchEvent(new CustomEvent("whatsapp-inbox:connection", { detail: { connected: false, state: initialState } }));
    if (!socketEnabled) return;

    let alive = true;
    let tokenTimer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 1000;
    let retriesScheduled = 0;
    let retryPaused = false;
    let summaryTimer: ReturnType<typeof setTimeout> | undefined;
    // Fallback polls that saw the same unread count in a row; each one doubles the next delay.
    let unchangedPolls = 0;
    // A retry came due while the tab was hidden; it runs when the tab is visible again.
    let connectWhenVisible = false;
    let stableTimer: ReturnType<typeof setTimeout> | undefined;
    let lastSyncAt = 0;
    // Bumped whenever channels are replaced, so close events from removed channels are ignored.
    let channelGeneration = 0;
    let unread = 0;
    let connected = false;
    let everConnected = false;
    let channelsReady = false;
    let configurationMissing = false;
    const seen = new Set<string>();
    const clientRef: { current: SupabaseClient | null } = { current: null };
    const channels: RealtimeChannel[] = [];
    const subscribed = new Set<string>();
    const allowedEvents = new Set<InboxRealtimeEventName>([
      "message.created",
      "message.updated",
      "conversation.updated",
      "ai.run.updated",
      "attachment.updated",
      "read.updated",
    ]);
    const publishState = (isConnected: boolean, state: InboxRealtimeState = isConnected ? "connected" : "connecting") => {
      (window as Window & { __jadeedxInboxRealtimeConnected?: boolean }).__jadeedxInboxRealtimeConnected = isConnected;
      (window as Window & { __jadeedxInboxRealtimeState?: InboxRealtimeState }).__jadeedxInboxRealtimeState = state;
      window.dispatchEvent(
        new CustomEvent("whatsapp-inbox:connection", {
          detail: { connected: isConnected, state },
        }),
      );
    };
    const pauseAutomaticUpdates = () => {
      if (retryPaused) return;
      retryPaused = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (tokenTimer) clearTimeout(tokenTimer);
      if (summaryTimer) clearTimeout(summaryTimer);
      if (stableTimer) clearTimeout(stableTimer);
      retryTimer = undefined;
      tokenTimer = undefined;
      summaryTimer = undefined;
      stableTimer = undefined;
      channelGeneration += 1;
      channels.splice(0).forEach((channel) => void clientRef.current?.removeChannel(channel));
      subscribed.clear();
      channelsReady = false;
      connected = false;
      clientRef.current?.realtime.disconnect();
      clientRef.current = null;
      publishState(false, "paused");
    };
    const scheduleRetry = () => {
      if (!alive || retryPaused || retryTimer) return;
      const plan = planInboxRealtimeRetry(retriesScheduled, retryDelay);
      if (!plan) {
        pauseAutomaticUpdates();
        return;
      }
      retriesScheduled = plan.retriesScheduled;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        // A hidden tab does not need a live socket; reconnecting waits until it is visible again.
        if (document.visibilityState !== "visible") {
          connectWhenVisible = true;
          return;
        }
        void connect();
      }, plan.delayMs);
      retryDelay = plan.nextDelayMs;
    };
    const setUnread = (value: number) => {
      const next = Math.max(0, value);
      if (unread === next) return;
      unread = next;
      window.dispatchEvent(
        new CustomEvent("whatsapp-inbox:unread", { detail: { unread } }),
      );
    };
    // Only de-duplicates bursts (mount, subscribe, reconnect). The 60 s cadence is the poll timer's job.
    const sync = async () => {
      if (!alive || retryPaused) return;
      const now = Date.now();
      if (!planInboxSync(lastSyncAt, now, INBOX_SYNC_BURST_GAP_MS)) return;
      lastSyncAt = now;
      try {
        const response = await fetch("/api/whatsapp/inbox/summary", {
          cache: "no-store",
        });
        if (!response.ok) {
          lastSyncAt = 0;
          return;
        }
        const data = (await response.json()) as { unread?: number };
        if (alive && !retryPaused) {
          const next = Math.max(0, data.unread ?? unread);
          unchangedPolls = next === unread ? unchangedPolls + 1 : 0;
          setUnread(next);
        }
      } catch {
        // A failed read does not count against the gap, so the next reconnect or poll tick retries it.
        lastSyncAt = 0;
      }
    };
    const startSummaryPolling = () => {
      if (summaryTimer) clearTimeout(summaryTimer);
      const tick = () => {
        summaryTimer = setTimeout(() => {
          if (!connected && !retryPaused && document.visibilityState === "visible") void sync();
          if (alive && !retryPaused) tick();
        }, nextInboxPollDelayMs(unchangedPolls));
      };
      tick();
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !alive || retryPaused || connected) return;
      unchangedPolls = 0;
      if (connectWhenVisible) {
        connectWhenVisible = false;
        void connect();
      }
      startSummaryPolling();
      void sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    startSummaryPolling();
    // On /whatsapp/inbox (live=true), SSR already provides initialList.unread and workspace.tsx
    // broadcasts whatsapp-inbox:unread on mount, so skip an immediate duplicate /summary call here.
    const accept = (name: string, payload: Record<string, unknown>) => {
      if (!alive || retryPaused || !allowedEvents.has(name as InboxRealtimeEventName)) return;
      if (!shouldProcessInboxEvent(seen, name, payload)) return;
      const message = (payload.message ?? payload) as Record<string, unknown>;
      const event = name as InboxRealtimeEventName;
      window.dispatchEvent(
        new CustomEvent<InboxRealtimeEvent>("whatsapp-inbox:event", {
          detail: { event, payload } as InboxRealtimeEvent,
        }),
      );
      const direction = String(message?.direction ?? payload.direction ?? "");
      if (event === "message.created" && direction === "inbound")
        setUnread(unread + 1);
      if (event === "read.updated" && typeof payload.unread === "number")
        setUnread(payload.unread);
    };

    async function connect() {
      if (!alive || retryPaused) return;
      try {
        const response = await fetch("/api/whatsapp/inbox/realtime", {
          cache: "no-store",
        });
        if (!response.ok) {
          const failure = await response.json().catch(() => null) as { code?: string } | null;
          if (failure?.code === "realtime_unconfigured") {
            configurationMissing = true;
            const error = new Error("Realtime signing is not configured");
            Object.assign(error, { code: "realtime_unconfigured" });
            throw error;
          }
          throw new Error("Realtime unavailable");
        }
        const bootstrap = (await response.json()) as Bootstrap;
        if (!alive || retryPaused) return;
        if (!clientRef.current) {
          const client = createClient(bootstrap.url, bootstrap.key, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          clientRef.current = client;
        }
        await clientRef.current.realtime.setAuth(bootstrap.token);
        if (!channelsReady) {
          const activeClient = clientRef.current;
          if (!activeClient) return;
          channelGeneration += 1;
          const generation = channelGeneration;
          channels.splice(0).forEach((channel) => void clientRef.current?.removeChannel(channel));
          subscribed.clear();
          const subscribe = (topic: string) => {
            const channel = activeClient
              .channel(topic, { config: { private: true } })
              .on("broadcast", { event: "*" }, ({ event, payload }) => {
                accept(String(event), (payload ?? {}) as Record<string, unknown>);
              })
              .subscribe((status) => {
                if (!alive || retryPaused || generation !== channelGeneration) return;
                if (status === "SUBSCRIBED") {
                  subscribed.add(topic);
                  if (subscribed.size === 2 && alive && !connected) {
                    connected = true;
                    channelsReady = true;
                    configurationMissing = false;
                    if (retryTimer) clearTimeout(retryTimer);
                    retryTimer = undefined;
                    // Refill the retry budget only after the socket stays up (see INBOX_REALTIME_STABLE_MS).
                    if (stableTimer) clearTimeout(stableTimer);
                    stableTimer = setTimeout(() => {
                      stableTimer = undefined;
                      retriesScheduled = 0;
                      retryDelay = 1000;
                    }, INBOX_REALTIME_STABLE_MS);
                    publishState(true);
                    if (everConnected) void sync();
                    everConnected = true;
                  }
                } else if (
                  status === "CHANNEL_ERROR" ||
                  status === "TIMED_OUT" ||
                  status === "CLOSED"
                ) {
                  subscribed.delete(topic);
                  connected = false;
                  channelsReady = false;
                  unchangedPolls = 0;
                  if (stableTimer) clearTimeout(stableTimer);
                  stableTimer = undefined;
                  publishState(false, configurationMissing ? "unavailable" : "connecting");
                  scheduleRetry();
                }
              });
            channels.push(channel);
          };
          subscribe(bootstrap.topics.messages);
          subscribe(bootstrap.topics.user);
        }
        if (tokenTimer) clearTimeout(tokenTimer);
        tokenTimer = setTimeout(
          () => void connect(),
          Math.max(30_000, bootstrap.expiresAt - Date.now() - 60_000),
        );
      } catch (e) {
        if (alive && !retryPaused) {
          connected = false;
          const unavailable = (e as Error & { code?: string }).code === "realtime_unconfigured";
          publishState(false, unavailable ? "unavailable" : "connecting");
          scheduleRetry();
        }
      }
    }
    const requestReconnect = () => {
      if (!alive || !retryPaused) return;
      retryPaused = false;
      retriesScheduled = 0;
      retryDelay = 1000;
      configurationMissing = false;
      connected = false;
      channelsReady = false;
      startSummaryPolling();
      publishState(false, "connecting");
      void connect();
    };
    window.addEventListener("whatsapp-inbox:reconnect", requestReconnect);
    void connect();
    return () => {
      alive = false;
      if (tokenTimer) clearTimeout(tokenTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (summaryTimer) clearTimeout(summaryTimer);
      if (stableTimer) clearTimeout(stableTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("whatsapp-inbox:reconnect", requestReconnect);
      publishState(false);
      channelGeneration += 1;
      channels.forEach((channel) => void clientRef.current?.removeChannel(channel));
      clientRef.current?.realtime.disconnect();
    };
  }, [enabled, live, liveUpdates, scope]);

  return null;
}
