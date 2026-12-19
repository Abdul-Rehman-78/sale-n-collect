import { describe, expect, it } from "vitest";
import { appendInboxPage, isCurrentInboxRequest, mergeInboxConversationUpdate, mergeInboxMessage, reconcileInboxRead, shouldProcessInboxEvent } from "./state";
import type { InboxListSnapshot } from "./client-cache";
import type { Conversation, InboxMessage } from "./types";

const conversation: Conversation = {
  id: "chat-a",
  recipient: "923001234567",
  profileName: "Ayesha",
  lastMessageAt: "2026-11-02T12:00:00.000Z",
  lastInboundAt: "2026-11-02T12:00:00.000Z",
  preview: "Hello",
  unread: 0,
};
const list: InboxListSnapshot = {
  conversations: [conversation],
  hasMore: false,
  unread: 0,
  verified: true,
  ready: true,
  canSend: true,
};

function message(overrides: Partial<InboxMessage> = {}): InboxMessage {
  return {
    id: "message-a",
    seq: 1,
    requestId: "request-a",
    direction: "outbound",
    status: "sent",
    payload: { type: "text", text: "hello" },
    createdAt: "2026-11-02T12:00:00.000Z",
    error: "",
    ...overrides,
  };
}

describe("WhatsApp inbox event and snapshot reconciliation", () => {
  it("deduplicates repeated broadcasts before they can increment unread twice", () => {
    const seen = new Set<string>();
    const event = { id: "message-a", direction: "inbound", seq: 5 };
    expect(shouldProcessInboxEvent(seen, "message.created", event)).toBe(true);
    expect(shouldProcessInboxEvent(seen, "message.created", event)).toBe(false);
    expect(shouldProcessInboxEvent(seen, "message.updated", event)).toBe(true);

    const conversationEvent = { conversation: { id: "chat-a", unread: 1 }, preview: "Hello" };
    expect(shouldProcessInboxEvent(seen, "conversation.updated", conversationEvent)).toBe(true);
    expect(shouldProcessInboxEvent(seen, "conversation.updated", conversationEvent)).toBe(false);
  });

  it("reconciles the optimistic row by request ID and never regresses a newer receipt", () => {
    const optimistic = message({ id: "pending:request-a", seq: 1.5, status: "sending" });
    const sent = message({ id: "message-a", seq: 2, status: "sent" });
    const delivered = message({ id: "message-a", seq: 2, status: "delivered" });
    const merged = mergeInboxMessage([optimistic], sent);
    expect(merged).toHaveLength(1);
    expect(mergeInboxMessage(merged, delivered)[0].status).toBe("delivered");
    expect(mergeInboxMessage(mergeInboxMessage(merged, delivered), sent)).toHaveLength(1);
  });

  it("updates unread counts once and respects the active search/unread filter", () => {
    const inbound: Partial<Conversation> & Pick<Conversation, "id"> = {
      id: "chat-a",
      preview: "New invoice question",
      lastMessageAt: "2026-11-02T12:01:00.000Z",
    };
    const unreadList = mergeInboxConversationUpdate(list, inbound, {
      query: "invoice",
      unreadOnly: true,
      inboundCreated: true,
    });
    expect(unreadList.unread).toBe(1);
    expect(unreadList.conversations[0]).toMatchObject({ unread: 1, preview: "New invoice question" });

    const filtered = mergeInboxConversationUpdate(list, inbound, {
      query: "does not match",
      unreadOnly: false,
      inboundCreated: true,
    });
    expect(filtered.unread).toBe(1);
    expect(filtered.conversations).toHaveLength(0);
    expect(reconcileInboxRead(unreadList, "chat-a", 0, true).conversations).toHaveLength(0);
  });

  it("appends cursor pages without duplicate conversation rows", () => {
    const next: InboxListSnapshot = { ...list, conversations: [conversation, { ...conversation, id: "chat-b" }], hasMore: true };
    const merged = appendInboxPage(list, next);
    expect(merged.conversations.map((row) => row.id)).toEqual(["chat-a", "chat-b"]);
    expect(merged.hasMore).toBe(true);
  });

  it("rejects stale and aborted list/thread responses", () => {
    const controller = new AbortController();
    expect(isCurrentInboxRequest(4, 4, controller.signal)).toBe(true);
    expect(isCurrentInboxRequest(3, 4, controller.signal)).toBe(false);
    controller.abort();
    expect(isCurrentInboxRequest(4, 4, controller.signal)).toBe(false);
  });
});
