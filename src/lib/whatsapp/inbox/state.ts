import type { InboxListSnapshot, InboxThreadSnapshot } from "./client-cache";
import { matchConversationLocally } from "./search";
import type { Conversation, InboxMessage } from "./types";

export function isCurrentInboxRequest(expected: number, current: number, signal?: AbortSignal) {
  return expected === current && !signal?.aborted;
}

export function shouldProcessInboxEvent(seen: Set<string>, event: string, payload: Record<string, unknown>) {
  const message = payload.message && typeof payload.message === "object"
    ? payload.message as Record<string, unknown>
    : payload;
  const conversation = payload.conversation && typeof payload.conversation === "object"
    ? payload.conversation as Record<string, unknown>
    : undefined;
  const id = String(message.id ?? payload.conversationId ?? conversation?.id ?? payload.id ?? "");
  if (!id) return true;
  const fingerprint = `${event}:${id}:${JSON.stringify(payload)}`;
  if (seen.has(fingerprint)) return false;
  seen.add(fingerprint);
  if (seen.size > 400) seen.delete(seen.values().next().value!);
  return true;
}

export function mergeInboxMessage(messages: InboxMessage[], incoming: InboxMessage): InboxMessage[] {
  const existingIndex = messages.findIndex((message) => message.id === incoming.id);
  if (existingIndex >= 0) {
    return messages.map((message, index) => index === existingIndex ? {
      ...message,
      ...incoming,
      status: statusRank(incoming.status) >= statusRank(message.status) ? incoming.status : message.status,
    } : message);
  }
  const pendingIndex = incoming.direction === "outbound"
    ? messages.findIndex((message) => message.id.startsWith("pending:") && message.status === "sending" && (
      (incoming.requestId && message.requestId === incoming.requestId) ||
      (message.payload.type === incoming.payload.type &&
        (message.payload.text ?? message.payload.caption ?? "") ===
        (incoming.payload.text ?? incoming.payload.caption ?? ""))
    ))
    : -1;
  const merged = pendingIndex >= 0
    ? messages.map((message, index) => index === pendingIndex ? { ...message, ...incoming, payload: { ...incoming.payload, ...message.payload } } : message)
    : [...messages, incoming];
  return merged.sort((a, b) => a.seq - b.seq);
}

function statusRank(status: string) {
  return ({ sending: 0, unconfirmed: 1, failed: 1, sent: 2, delivered: 3, read: 4 } as Record<string, number>)[status] ?? 1;
}

export function appendInboxPage(current: InboxListSnapshot, next: InboxListSnapshot): InboxListSnapshot {
  const rows = new Map(current.conversations.map((conversation) => [conversation.id, conversation]));
  for (const conversation of next.conversations) rows.set(conversation.id, conversation);
  return { ...next, conversations: [...rows.values()] };
}

export function mergeInboxConversationUpdate(
  list: InboxListSnapshot,
  update: Partial<Conversation> & Pick<Conversation, "id">,
  options: { query: string; unreadOnly: boolean; inboundCreated: boolean; needsHumanOnly?: boolean; assignedTo?: string | null; assignmentFilter?: "mine" | "unassigned" | "notOnWhatsApp" | "all" },
): InboxListSnapshot {
  const current = list.conversations.find((conversation) => conversation.id === update.id);
  const unread = Math.max(0, (current?.unread ?? 0) + Number(options.inboundCreated));
  const merged = current ? { ...current, ...update, unread } : {
    ...update,
    id: update.id,
    recipient: update.recipient ?? "",
    profileName: update.profileName ?? "",
    preview: update.preview ?? "",
    lastMessageAt: update.lastMessageAt ?? new Date().toISOString(),
    lastInboundAt: update.lastInboundAt ?? null,
    unread,
    partyId: update.partyId,
  };
  const query = options.query.trim();
  const matchesQuery = !query || matchConversationLocally(merged, query).matched;
  const matchesHuman = !options.needsHumanOnly || merged.needsHuman === true;
  const matchesAssignment = options.assignmentFilter === "mine" ? merged.assignedTo === options.assignedTo : options.assignmentFilter === "unassigned" ? !merged.assignedTo : options.assignmentFilter === "notOnWhatsApp" ? Boolean(merged.notOnWhatsAppAt) : true;
  const visible = matchesQuery && matchesHuman && matchesAssignment && (!options.unreadOnly || merged.unread > 0);
  const conversations = list.conversations.filter((conversation) => conversation.id !== update.id);
  if (visible && (current || update.recipient !== undefined)) conversations.push(merged);
  conversations.sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt) || a.id.localeCompare(b.id));
  return {
    ...list,
    conversations: conversations.slice(0, 25),
    unread: Math.max(0, list.unread + Number(options.inboundCreated)),
  };
}

export function reconcileInboxRead(list: InboxListSnapshot, conversationId: string, unread: number, unreadOnly: boolean): InboxListSnapshot {
  return {
    ...list,
    unread: Math.max(0, unread),
    conversations: list.conversations.flatMap((conversation) => conversation.id !== conversationId
      ? [conversation]
      : unreadOnly ? [] : [{ ...conversation, unread: 0 }]),
  };
}

export function mergeInboxThreadMessage(thread: InboxThreadSnapshot, message: InboxMessage): InboxThreadSnapshot {
  return { ...thread, messages: mergeInboxMessage(thread.messages, message) };
}
