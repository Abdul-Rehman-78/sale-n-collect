import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readInboxList,
  readInboxThread,
  writeInboxList,
  writeInboxThread,
  type InboxListSnapshot,
  type InboxThreadSnapshot,
} from "./client-cache";

function makeList(id: string): InboxListSnapshot {
  return {
    conversations: [{
      id,
      recipient: "923001234567",
      profileName: id,
      lastMessageAt: "2026-11-02T12:00:00.000Z",
      lastInboundAt: null,
      preview: "Hello",
      unread: 0,
    }],
    hasMore: false,
    unread: 0,
    verified: true,
    ready: true,
    canSend: true,
    nextCursor: null,
  };
}

function makeThread(id: string, messageCount: number): InboxThreadSnapshot {
  return {
    conversation: makeList(id).conversations[0],
    messages: Array.from({ length: messageCount }, (_, index) => ({
      id: `${id}-${index}`,
      seq: index + 1,
      direction: "inbound",
      status: "received",
      payload: { type: "text", text: `${index}` },
      createdAt: "2026-11-02T12:00:00.000Z",
      error: "",
    })),
    hasMore: true,
  };
}

afterEach(() => vi.useRealTimers());

describe("WhatsApp inbox memory cache", () => {
  it("isolates list and thread data by the complete company/user scope", () => {
    writeInboxList("tenant-a:phone-a:user-a", "", false, makeList("a"));
    writeInboxThread("tenant-a:phone-a:user-a", "chat-1", makeThread("chat-1", 1));

    expect(readInboxList("tenant-a:phone-a:user-a", "", false)?.value.conversations[0].id).toBe("a");
    expect(readInboxList("tenant-b:phone-a:user-a", "", false)).toBeNull();
    expect(readInboxThread("tenant-a:phone-b:user-a", "chat-1")).toBeNull();
    expect(readInboxThread("tenant-a:phone-a:user-b", "chat-1")).toBeNull();
  });

  it("keeps a 30-second freshness window while retaining stale data for instant display", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T12:00:00.000Z"));
    writeInboxList("scope-fresh", "", false, makeList("cached"));
    expect(readInboxList("scope-fresh", "", false)?.fresh).toBe(true);

    vi.advanceTimersByTime(30_001);
    expect(readInboxList("scope-fresh", "", false)).toMatchObject({
      fresh: false,
      value: { conversations: [{ id: "cached" }] },
    });
  });

  it("keeps all active history, trims inactive chats to 200, and bounds inactive chat count", () => {
    const scope = "scope-history";
    writeInboxThread(scope, "active", makeThread("active", 240));
    expect(readInboxThread(scope, "active")?.value.messages).toHaveLength(240);

    writeInboxThread(scope, "inactive", makeThread("inactive", 240));
    expect(readInboxThread(scope, "active")?.value.messages).toHaveLength(200);
    expect(readInboxThread(scope, "active")?.value.messages[0].seq).toBe(41);

    for (let index = 0; index < 21; index += 1) {
      writeInboxThread(scope, `chat-${index}`, makeThread(`chat-${index}`, 1));
    }
    expect(readInboxThread(scope, "active")).toBeNull();
    expect(readInboxThread(scope, "chat-20")).not.toBeNull();
  });
});
