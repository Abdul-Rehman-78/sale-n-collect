import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { runDueEmailAutomations } from "@/lib/collections/email-billing/service";
import { processDocumentEmailQueue } from "@/lib/document-email/send-document-email";
import { runDueMailboxSyncs, type MailboxSyncTickCounts } from "@/lib/email-center/mailbox/tick-sync";
import { isMailboxBackgroundSyncEnabled } from "@/lib/mailbox/background-sync";

/**
 * Scheduled tick for the email control center. Pg_cron calls the route every
 * five minutes with the shared bearer secret (EMAIL_TICK_SECRET). Each step is
 * isolated so one failing step never stops the other. The mailbox sync runs last
 * and is bounded by its own count and time limits (see mailbox/tick-sync.ts).
 */

export type EmailBillingTickCounts = {
  ran: number;
  sent: number;
  failed: number;
  skipped: number;
};

export type EmailTickStepRunners = {
  processDocumentQueue: () => Promise<number>;
  runEmailAutomations: () => Promise<EmailBillingTickCounts>;
  runMailboxSyncs: () => Promise<MailboxSyncTickCounts>;
};

export type EmailTickStepResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export type EmailTickBody = {
  ok: boolean;
  steps: {
    documentQueue: EmailTickStepResult<{ processed: number }>;
    emailBilling: EmailTickStepResult<EmailBillingTickCounts>;
    mailboxSync: EmailTickStepResult<MailboxSyncTickCounts>;
  };
};

export const defaultEmailTickRunners: EmailTickStepRunners = {
  processDocumentQueue: () => processDocumentEmailQueue(),
  runEmailAutomations: () => runDueEmailAutomations(),
  // Automatic mailbox syncing is paused unless EMAIL_INBOX_BACKGROUND_SYNC=on; the other tick steps still run.
  runMailboxSyncs: async () =>
    isMailboxBackgroundSyncEnabled()
      ? runDueMailboxSyncs()
      : { candidates: 0, synced: 0, skipped: 0, failed: 0, deferred: 0 },
};

const STEP_FAILED = "step_failed";

function describeFailure(step: string, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  // Only our own step labels and the error text reach the logs. Never request headers or env values.
  console.error(`[email-tick] ${step} failed: ${message}`);
  return STEP_FAILED;
}

/** Runs every step in order. A failing step is reported and the next step still runs. */
export async function runEmailTick(runners: EmailTickStepRunners): Promise<EmailTickBody> {
  let documentQueue: EmailTickBody["steps"]["documentQueue"];
  try {
    const processed = await runners.processDocumentQueue();
    documentQueue = { ok: true, processed };
  } catch (err) {
    documentQueue = { ok: false, error: describeFailure("documentQueue", err) };
  }

  let emailBilling: EmailTickBody["steps"]["emailBilling"];
  try {
    const counts = await runners.runEmailAutomations();
    emailBilling = { ok: true, ...counts };
  } catch (err) {
    emailBilling = { ok: false, error: describeFailure("emailBilling", err) };
  }

  let mailboxSync: EmailTickBody["steps"]["mailboxSync"];
  try {
    const counts = await runners.runMailboxSyncs();
    mailboxSync = { ok: true, ...counts };
  } catch (err) {
    mailboxSync = { ok: false, error: describeFailure("mailboxSync", err) };
  }

  return {
    ok: documentQueue.ok && emailBilling.ok && mailboxSync.ok,
    steps: { documentQueue, emailBilling, mailboxSync },
  };
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Constant-time comparison. Both values are hashed first so the length is not leaked. */
export function secretsMatch(provided: string, expected: string): boolean {
  return timingSafeEqual(digest(provided), digest(expected));
}

/** Extracts the token from an "Authorization: Bearer <token>" header. */
export function bearerTokenFrom(header: string | null): string {
  if (!header) return "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : "";
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * HTTP entry point. 503 when EMAIL_TICK_SECRET is unset, 401 when the bearer
 * token is missing or wrong, otherwise 200 with per-step results (ok=false in the
 * body when a step failed).
 */
export async function handleEmailTick(
  request: Request,
  runners: EmailTickStepRunners = defaultEmailTickRunners,
): Promise<Response> {
  const expected = process.env.EMAIL_TICK_SECRET?.trim() ?? "";
  if (!expected) {
    return json({ ok: false, error: "tick_not_configured" }, 503);
  }

  const provided = bearerTokenFrom(request.headers.get("authorization"));
  if (!provided || !secretsMatch(provided, expected)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  const body = await runEmailTick(runners);
  return json(body, 200);
}
