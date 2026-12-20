import type { Conversation, InboxMessage, InboxPaymentAllocation, InboxTemplate } from "./types";

export type InboxListSnapshot = {
  conversations: Conversation[];
  hasMore: boolean;
  unread: number;
  /** Company sends through the shared Amekit Sales and Collect number: read-only, replies are not received. */
  sendOnly?: boolean;
  verified: boolean;
  ready: boolean;
  canSend: boolean;
  canAssign?: boolean;
  canConfirmPayment?: boolean;
  currentUserId?: string;
  nextCursor?: { lastMessageAt: string; id: string } | null;
};
export type InboxAttachmentSnapshot = {
  id: string;
  mime: string;
  filename: string;
  state: string;
  url?: string;
  extractionStatus?: string;
  extraction?: Record<string, unknown> | null;
};
export type InboxPaymentReceiptSnapshot = {
  id: string;
  messageId: string;
  attachmentId: string;
  amount: number | null;
  currency: string;
  bankName: string | null;
  transactionRef: string | null;
  transactionDate: string | null;
  transactionStatus: string;
  confidence: number | null;
  status: "pending_review" | "auto_recorded" | "confirmed" | "rejected" | "duplicate";
  guardrailReasons: string[];
  matchedReceivableId: string | null;
  matchedInvoiceNo: string | null;
  paymentId: string | null;
  paymentKind: "full" | "partial" | null;
  remainingAfter: number | null;
  suggestedAllocations?: InboxPaymentAllocation[] | null;
  allocations?: InboxPaymentAllocation[] | null;
  draftReplyText: string | null;
  createdAt: string;
};
export type InboxThreadSnapshot = {
  conversation: Conversation;
  messages: InboxMessage[];
  hasMore: boolean;
  attachments?: Record<string, InboxAttachmentSnapshot>;
  paymentReceipts?: InboxPaymentReceiptSnapshot[];
  party?: { id?: string; name: string; email: string; phone: string; address: string; kind: string } | null;
  aiRuns?: Array<{ id: string; status: string; decision?: Record<string, unknown> | null; sourceRefs?: unknown[]; timingsMs?: Record<string, unknown> | null; error?: string | null; createdAt: string; updatedAt: string; inboundWaMessageId: string }>;
  aiEvents?: Array<{ id: string; eventType: string; details?: Record<string, unknown>; actorUserId?: string | null; createdAt: string }>;
  latestHandoffBriefId?: string | null;
};

export type InboxTemplatesCacheValue = {
  templates: InboxTemplate[];
  variableDefaults: Record<string, string>;
};
export type InboxAssigneeOption = { id: string; name: string; role: string };

const FRESH_MS = 30_000;
const LIST_MAX = 120;
const THREAD_MAX = 21;
const THREAD_HISTORY_MAX = 200;
const lists = new Map<string, { at: number; value: InboxListSnapshot }>();
const threads = new Map<string, { at: number; value: InboxThreadSnapshot }>();
const contacts = new Map<string, { at: number; value: { id: string; name: string; phone: string }[] }>();
const templateSets = new Map<string, { at: number; value: InboxTemplatesCacheValue }>();
const assigneeSets = new Map<string, { at: number; value: InboxAssigneeOption[] }>();

function putBounded<T>(map: Map<string, { at: number; value: T }>, key: string, value: T, max: number) {
  map.delete(key);
  map.set(key, { at: Date.now(), value });
  while (map.size > max) map.delete(map.keys().next().value!);
}
function key(scope: string, kind: string, id = "") { return `${scope}\u0000${kind}\u0000${id}`; }

export function readInboxList(scope: string, query: string, unread: boolean, filter = "all") {
  const cached = lists.get(key(scope, "list", `${filter}:${unread ? 1 : 0}:${query}`));
  return cached ? { value: cached.value, fresh: Date.now() - cached.at < FRESH_MS } : null;
}
export function writeInboxList(scope: string, query: string, unread: boolean, value: InboxListSnapshot, filter = "all") {
  putBounded(lists, key(scope, "list", `${filter}:${unread ? 1 : 0}:${query}`), value, LIST_MAX);
}
export function readInboxThread(scope: string, id: string) {
  const cached = threads.get(key(scope, "thread", id));
  return cached ? { value: cached.value, fresh: Date.now() - cached.at < FRESH_MS } : null;
}
export function writeInboxThread(scope: string, id: string, value: InboxThreadSnapshot, options: { active?: boolean } = {}) {
  for (const [cacheKey, cached] of threads) {
    if (cacheKey.startsWith(`${scope}\u0000thread\u0000`) && cacheKey !== key(scope, "thread", id)) {
      cached.value = { ...cached.value, messages: cached.value.messages.slice(-THREAD_HISTORY_MAX) };
    }
  }
  const active = options.active !== false;
  const cachedValue = active || value.messages.length <= THREAD_HISTORY_MAX
    ? value
    : { ...value, messages: value.messages.slice(-THREAD_HISTORY_MAX), hasMore: true };
  putBounded(threads, key(scope, "thread", id), cachedValue, THREAD_MAX);
}
export function readInboxContacts(scope: string) {
  const cached = contacts.get(key(scope, "contacts"));
  return cached && Date.now() - cached.at < 5 * 60_000 ? cached.value : null;
}
export function writeInboxContacts(scope: string, value: { id: string; name: string; phone: string }[]) {
  putBounded(contacts, key(scope, "contacts"), value, 50);
}
export function readInboxTemplates(scope: string) {
  const cached = templateSets.get(key(scope, "templates"));
  return cached && Date.now() - cached.at < 5 * 60_000 ? cached.value : null;
}
export function writeInboxTemplates(
  scope: string,
  value: InboxTemplate[] | InboxTemplatesCacheValue,
) {
  const normalized: InboxTemplatesCacheValue = Array.isArray(value)
    ? { templates: value, variableDefaults: {} }
    : value;
  putBounded(templateSets, key(scope, "templates"), normalized, 50);
}
export function readInboxAssignees(scope: string) {
  const cached = assigneeSets.get(key(scope, "assignees"));
  return cached && Date.now() - cached.at < 5 * 60_000 ? cached.value : null;
}
export function writeInboxAssignees(scope: string, value: InboxAssigneeOption[]) {
  putBounded(assigneeSets, key(scope, "assignees"), value, 50);
}

