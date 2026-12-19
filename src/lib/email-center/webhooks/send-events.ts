import type {
  EmailMessageRow,
  EmailMessageStatus,
  SuppressionReason,
} from "@/lib/email-center/contracts";
import type { VerifiedWebhookEvent } from "./verify";

/* ------------------------------------------------------------------ */
/* Pure mapping                                                        */
/* ------------------------------------------------------------------ */

/**
 * Resend event type -> ledger status it implies, or null when the event does
 * not move the ledger (delivery_delayed, clicked, unknown types).
 */
export function mapResendEventType(type: string): EmailMessageStatus | null {
  switch (type) {
    case "email.sent":
      return "sent";
    case "email.delivered":
      return "delivered";
    case "email.bounced":
      return "bounced";
    case "email.complained":
      return "complained";
    case "email.opened":
      return "opened";
    default:
      return null;
  }
}

/**
 * Statuses from which a transition to `to` is allowed. A message never moves
 * backwards: delivered cannot overwrite bounced or complained, and opened only
 * follows sent or delivered. bounced and complained may still arrive after
 * delivery or open.
 */
const ALLOWED_FROM: Partial<Record<EmailMessageStatus, readonly EmailMessageStatus[]>> = {
  sent: ["queued"],
  delivered: ["queued", "sent"],
  opened: ["sent", "delivered"],
  bounced: ["queued", "sent", "delivered", "opened"],
  complained: ["queued", "sent", "delivered", "opened", "bounced"],
};

export function canTransitionStatus(from: EmailMessageStatus, to: EmailMessageStatus): boolean {
  return ALLOWED_FROM[to]?.includes(from) ?? false;
}

/* ------------------------------------------------------------------ */
/* Payload parsing                                                     */
/* ------------------------------------------------------------------ */

export class SendEventPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SendEventPayloadError";
  }
}

export type ParsedSendEvent = {
  type: string;
  providerMessageId: string;
  /** Normalized, de-duplicated recipient addresses from data.to. */
  recipients: string[];
  createdAt: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function normalizeRecipientAddress(raw: string): string | null {
  const candidate = raw.trim().toLowerCase();
  if (!candidate || !candidate.includes("@")) return null;
  return candidate;
}

/** Parses a verified Resend send-event payload. Throws SendEventPayloadError when unusable. */
export function parseResendSendEvent(payload: unknown): ParsedSendEvent {
  const root = asRecord(payload);
  if (!root) throw new SendEventPayloadError("Webhook payload is not an object");

  const type = typeof root.type === "string" ? root.type.trim() : "";
  if (!type) throw new SendEventPayloadError("Missing event type");

  const data = asRecord(root.data);
  const providerMessageId = typeof data?.email_id === "string" ? data.email_id.trim() : "";
  if (!providerMessageId) throw new SendEventPayloadError("Missing email_id");

  const rawTo = data?.to;
  const list = Array.isArray(rawTo) ? rawTo : typeof rawTo === "string" ? [rawTo] : [];
  const recipients: string[] = [];
  for (const entry of list) {
    if (typeof entry !== "string") continue;
    const normalized = normalizeRecipientAddress(entry);
    if (normalized && !recipients.includes(normalized)) recipients.push(normalized);
  }

  const createdAt =
    typeof root.created_at === "string"
      ? root.created_at
      : typeof data?.created_at === "string"
        ? data.created_at
        : null;

  return { type, providerMessageId, recipients, createdAt };
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

export type SendEventOutcome = "applied" | "duplicate" | "ignored" | "unknown_message";

/** Stored in EmailSendWebhookEvent.result. */
export type SendEventResult =
  | "applied"
  | "ignored_informational"
  | "ignored_no_transition"
  | "unknown_message";

export type SendWebhookEventClaim = {
  svixId: string;
  tenantId: string;
  eventType: string;
  providerMessageId: string;
  receivedAt: string;
};

export interface SendWebhookEventStore {
  /** Inserts the dedupe row. Returns "duplicate" when svixId already exists. */
  claim(row: SendWebhookEventClaim): Promise<"claimed" | "duplicate">;
  /** Records the outcome on the claimed row. */
  complete(svixId: string, result: SendEventResult): Promise<void>;
  /** Removes a claim after a processing failure so the redelivery is retried. */
  release(svixId: string): Promise<void>;
}

export type MessageLookup = Pick<EmailMessageRow, "id" | "status" | "toEmails">;

export interface SendWebhookMessageStore {
  /** Tenant-scoped lookup by Resend email_id (the ledger providerMessageId). */
  findByProviderMessageId(tenantId: string, providerMessageId: string): Promise<MessageLookup | null>;
  updateMessageStatus(
    tenantId: string,
    id: string,
    patch: { status: EmailMessageStatus; statusUpdatedAt: string },
  ): Promise<void>;
}

export interface SendWebhookSuppressionStore {
  add(
    tenantId: string,
    emailNormalized: string,
    reason: SuppressionReason,
    sourceMessageId: string,
  ): Promise<void>;
}

export type SendWebhookDeps = {
  events: SendWebhookEventStore;
  messages: SendWebhookMessageStore;
  suppressions: SendWebhookSuppressionStore;
  now?: () => Date;
};

export type ApplySendEventArgs = {
  tenantId: string;
  event: VerifiedWebhookEvent;
  deps: SendWebhookDeps;
};

/**
 * Applies one verified send-event to the transport ledger.
 *
 * 1. Dedupe by svix id (a conflicting claim means the event was already handled).
 * 2. Find the tenant's ledger row by providerMessageId.
 * 3. Move the status forward when the transition is allowed.
 * 4. On bounced or complained, suppress every recipient for that tenant.
 *
 * Throws SendEventPayloadError for unusable payloads. Other errors release the
 * claim and rethrow, so the provider retries.
 */
export async function applySendEvent(args: ApplySendEventArgs): Promise<SendEventOutcome> {
  const { tenantId, event, deps } = args;
  const parsed = parseResendSendEvent(event.payload);
  const now = (deps.now ?? (() => new Date()))();

  const claim = await deps.events.claim({
    svixId: event.svixId,
    tenantId,
    eventType: parsed.type,
    providerMessageId: parsed.providerMessageId,
    receivedAt: now.toISOString(),
  });
  if (claim === "duplicate") return "duplicate";

  try {
    const { outcome, result } = await processClaimedEvent({ tenantId, parsed, now, deps });
    await deps.events.complete(event.svixId, result);
    return outcome;
  } catch (err) {
    await deps.events.release(event.svixId).catch(() => undefined);
    throw err;
  }
}

async function processClaimedEvent(input: {
  tenantId: string;
  parsed: ParsedSendEvent;
  now: Date;
  deps: SendWebhookDeps;
}): Promise<{ outcome: SendEventOutcome; result: SendEventResult }> {
  const { tenantId, parsed, now, deps } = input;

  const message = await deps.messages.findByProviderMessageId(tenantId, parsed.providerMessageId);
  if (!message) {
    return { outcome: "unknown_message", result: "unknown_message" };
  }

  const nextStatus = mapResendEventType(parsed.type);
  if (nextStatus === null) {
    return { outcome: "ignored", result: "ignored_informational" };
  }

  let changed = false;
  if (canTransitionStatus(message.status, nextStatus)) {
    await deps.messages.updateMessageStatus(tenantId, message.id, {
      status: nextStatus,
      statusUpdatedAt: now.toISOString(),
    });
    changed = true;
  }

  if (nextStatus === "bounced" || nextStatus === "complained") {
    const reason: SuppressionReason = nextStatus === "bounced" ? "bounce" : "complaint";
    // Suppression applies even when the status did not move: it protects the sender.
    const recipients =
      parsed.recipients.length > 0
        ? parsed.recipients
        : message.toEmails
            .map((address) => normalizeRecipientAddress(address))
            .filter((address): address is string => address !== null);
    for (const address of recipients) {
      await deps.suppressions.add(tenantId, address, reason, message.id);
      changed = true;
    }
  }

  return changed
    ? { outcome: "applied", result: "applied" }
    : { outcome: "ignored", result: "ignored_no_transition" };
}
