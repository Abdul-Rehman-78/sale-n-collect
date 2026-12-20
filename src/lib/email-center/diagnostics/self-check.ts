/**
 * Gmail mailbox self-check. The mailbox proves it can be read by receiving a message that
 * Gmail sent to the same account. The message carries the run token in the diagnostic header
 * (the challenge sink matches it) and the mailbox sync subject.
 *
 * Each send is one challenge. "Check mailbox" sends a new one at most once per 60 seconds per
 * route, then runs one mailbox sync so a challenge that has already arrived is consumed now.
 */

import { DIAGNOSTIC_CHALLENGE_HEADER, MAILBOX_SYNC_CHALLENGE_SUBJECT } from "@/lib/email-center/inbound/challenge";
import type { ConnectionStateRow, EmailFailureCode } from "@/lib/email-center/contracts";
import { sendViaGmail, type GmailCredentials } from "../transports/gmail";
import type { SmtpMessage } from "../transports/smtp";
import type { DiagnosticDeps } from "./deps";
import type { GmailAccessLoader } from "./gmail-access";
import { safeProbeDetail } from "./probes";
import type { VerificationMessageCode } from "./messages";
import { verificationMessage } from "./messages";
import { loadState, nowIsoAt, updateRunIfCurrent, withStage } from "./state";
import type { StartVerificationResult, VerificationActor } from "./run";
import {
  GMAIL_SELF_CHECK_WAITING_DETAIL,
  MAILBOX_SELF_CHECK_COOLDOWN_MS,
  mailboxSelfCheckWaitMs,
} from "./self-check-rules";

const GMAIL_MAILBOX_KEY = "gmail_mailbox";

export type MailboxSelfCheckSendResult = { ok: true } | { ok: false; failureCode: EmailFailureCode; detail: string };

/**
 * Sends one self-sent challenge for the run with this token. loadAccess is the company's Gmail
 * access loader (deps.gmailAccess). Never throws: failures come back as ok false.
 */
export type MailboxSelfCheckSender = (
  tenantId: string,
  token: string,
  loadAccess: GmailAccessLoader | null,
) => Promise<MailboxSelfCheckSendResult>;

/** Message from the connected account to itself. Headers carry the token; the body has no code. */
export function buildMailboxSelfCheckMessage(input: { address: string; token: string }): SmtpMessage {
  const address = input.address.trim().toLowerCase();
  const body = "This is a Amekit Sales and Collect mailbox sync check. It has no code and needs no reply.";
  return {
    from: address,
    replyTo: "",
    to: [address],
    cc: [],
    bcc: [],
    subject: MAILBOX_SYNC_CHALLENGE_SUBJECT,
    html: `<p>${body}</p>`,
    text: body,
    attachments: [],
    headers: { [DIAGNOSTIC_CHALLENGE_HEADER]: input.token },
  };
}

/** Gmail send errors that mean the grant was refused. Everything else is a transport failure. */
function classifyGmailSendError(err: unknown): EmailFailureCode {
  const record = (err ?? {}) as { code?: unknown; responseCode?: unknown };
  const httpStatus = (err as { httpStatus?: unknown } | null)?.httpStatus;
  if (httpStatus === 401 || httpStatus === 403) return "AUTH_REJECTED";
  if (record.code === "EAUTH" || record.responseCode === 535 || record.responseCode === 534) return "AUTH_REJECTED";
  return "EMAIL_TRANSPORT_FAILED";
}

/** Production sender factory. The transport is injectable for tests. */
export function createGmailMailboxSelfCheckSender(
  send: (credentials: GmailCredentials, message: SmtpMessage) => Promise<unknown> = (credentials, message) =>
    sendViaGmail(credentials, message),
): MailboxSelfCheckSender {
  return async (tenantId, token, loadAccess) => {
    if (!loadAccess) return { ok: false, failureCode: "EMAIL_CONFIGURATION_REQUIRED", detail: "Gmail access is not available on the server." };
    let access: Awaited<ReturnType<GmailAccessLoader>>;
    try {
      access = await loadAccess(tenantId, GMAIL_MAILBOX_KEY);
    } catch (err) {
      return { ok: false, failureCode: "AUTH_REJECTED", detail: safeProbeDetail(err) };
    }
    if (!access?.accessToken || !access.accountEmail) {
      return { ok: false, failureCode: "AUTH_REJECTED", detail: "Connect the Google account first." };
    }
    const message = buildMailboxSelfCheckMessage({ address: access.accountEmail, token });
    try {
      await send({ accountEmail: access.accountEmail, accessToken: access.accessToken }, message);
      return { ok: true };
    } catch (err) {
      return { ok: false, failureCode: classifyGmailSendError(err), detail: safeProbeDetail(err, [access.accessToken]) };
    }
  };
}

/** Default sender used by production wiring. */
export const sendGmailMailboxSelfCheck: MailboxSelfCheckSender = createGmailMailboxSelfCheckSender();

export type GmailMailboxCheckResult =
  | { status: "verified"; message: string }
  | { status: "waiting"; message: string; retryAfterSeconds: number }
  | { status: "cooldown"; message: string; retryAfterSeconds: number }
  | { status: "failed"; failureCode: EmailFailureCode; message: string }
  | { status: "refused"; code: VerificationMessageCode; message: string };

export type GmailMailboxCheckDeps = {
  diagnostic: DiagnosticDeps;
  /** Starts or resumes the mailbox run (run.ts startVerification). */
  start(tenantId: string, connectionKey: string, actor: VerificationActor): Promise<StartVerificationResult>;
  /** One mailbox sync for the route (mailbox/tick-sync syncMailboxRoute). Errors are ignored here. */
  sync(route: { tenantId: string; connectionKey: string }): Promise<unknown>;
  /** Sends the challenge for an open run. */
  send: MailboxSelfCheckSender;
};

const CHECK_PENDING_MESSAGE = "The check message has not arrived yet. Check again in a minute.";
const VERIFIED_MESSAGE = "Verified. The connection is ready.";

function refuse(code: VerificationMessageCode): GmailMailboxCheckResult {
  return { status: "refused", code, message: verificationMessage(code) };
}

function cooldown(waitMs: number): GmailMailboxCheckResult {
  const retryAfterSeconds = Math.ceil(waitMs / 1000);
  return {
    status: "cooldown",
    retryAfterSeconds,
    message: `Check again in ${retryAfterSeconds} seconds.`,
  };
}

/**
 * Handles one "Check mailbox" click.
 * - Inside the cooldown: nothing is sent or synced.
 * - An open run waiting at imap_challenge: a new challenge is sent into that run.
 * - Otherwise the run is started or resumed (the run itself sends the challenge at imap_challenge).
 * Then one mailbox sync runs, so a challenge that has already arrived passes the stage now.
 */
export async function checkGmailMailbox(
  args: { tenantId: string; actor: VerificationActor },
  deps: GmailMailboxCheckDeps,
): Promise<GmailMailboxCheckResult> {
  const tenantId = args.tenantId.trim();
  if (!tenantId) return refuse("VALIDATION_FAILED");
  const { diagnostic } = deps;

  const row = await loadState(diagnostic, tenantId, GMAIL_MAILBOX_KEY);
  if (!row || row.health === "not_configured") return refuse("VERIFY_NOT_CONFIGURED");
  if (row.health === "ready") return { status: "verified", message: VERIFIED_MESSAGE };

  const waitMs = mailboxSelfCheckWaitMs(row.diagnosticStages, diagnostic.now());
  if (waitMs > 0) return cooldown(waitMs);

  if (row.health === "verifying" && row.currentDiagnosticToken && isImapChallengeRunning(row)) {
    const token = row.currentDiagnosticToken;
    const sent = await deps.send(tenantId, token, diagnostic.gmailAccess);
    if (!sent.ok) return { status: "failed", failureCode: sent.failureCode, message: sent.detail };
    await updateRunIfCurrent(diagnostic, tenantId, GMAIL_MAILBOX_KEY, token, (latest) => ({
      diagnosticStages: withStage(
        latest.diagnosticStages,
        "imap_challenge",
        "running",
        GMAIL_SELF_CHECK_WAITING_DETAIL,
        nowIsoAt(diagnostic.now()),
      ),
    }));
  } else {
    const started = await deps.start(tenantId, GMAIL_MAILBOX_KEY, args.actor);
    if (started.status === "refused") return { status: "refused", code: started.code, message: started.message };
    if (started.status === "verified") return { status: "verified", message: VERIFIED_MESSAGE };
    if (started.status === "failed") return { status: "failed", failureCode: started.failureCode, message: started.message };
    // Waiting: the run sent its challenge when it reached imap_challenge.
  }

  try {
    await deps.sync({ tenantId, connectionKey: GMAIL_MAILBOX_KEY });
  } catch {
    // The scheduled sync picks the challenge up later. The check still reports its state below.
  }

  const after = await loadState(diagnostic, tenantId, GMAIL_MAILBOX_KEY);
  if (!after) return refuse("VERIFY_NOT_CONFIGURED");
  if (after.health === "ready") return { status: "verified", message: VERIFIED_MESSAGE };
  if (after.health === "verifying") {
    return {
      status: "waiting",
      message: CHECK_PENDING_MESSAGE,
      retryAfterSeconds: Math.ceil(MAILBOX_SELF_CHECK_COOLDOWN_MS / 1000),
    };
  }
  return {
    status: "failed",
    failureCode: after.failureCode as EmailFailureCode,
    message: after.failureMessage || verificationMessage("VERIFY_EXPIRED"),
  };
}

function isImapChallengeRunning(row: ConnectionStateRow): boolean {
  return row.diagnosticStages.some((stage) => stage.id === "imap_challenge" && stage.status === "running");
}
