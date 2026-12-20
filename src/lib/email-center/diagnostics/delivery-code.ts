/**
 * Delivery confirmation. A six-digit code is mailed to a custom-domain inbox
 * and the user types it back. The code is stored only as an HMAC-SHA256 digest.
 *
 * Expected flow: a run is active and sits at delivery_confirmation, then
 * issueDeliveryCode mails the code, then confirmDeliveryCode checks it.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { ConnectionStateRow, DiagnosticStage } from "@/lib/email-center/contracts";
import { isPublicMailDomain } from "@/lib/email-center/engine/from-identity";
import { DELIVERY_CODE_SUBJECT_PREFIX } from "@/lib/email-center/inbound/challenge";
import { createDiagnosticDeps, type DiagnosticDeps } from "./deps";
import { verificationMessage, type VerificationMessageCode } from "./messages";
import {
  DELIVERY_CODE_MAX_ATTEMPTS,
  DELIVERY_CODE_TTL_MS,
  DELIVERY_COOLDOWN_MS,
  expireRunIfOverdue,
  loadState,
  nowIsoAt,
  toConnectionView,
  updateRunIfCurrent,
  withStage,
  type ConnectionView,
  markReadyIfComplete,
} from "./state";
import { stagesForConnectionKey } from "./stages";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DELIVERY_CODE_PATTERN = /^\d{6}$/;

export type DeliveryInboxCheck =
  | { ok: true; email: string }
  | { ok: false; code: "DELIVERY_INBOX_INVALID" | "DELIVERY_INBOX_PUBLIC_DOMAIN"; message: string };

/** Syntax and custom-domain check for a delivery inbox. Public providers are refused. */
export function normalizeDeliveryInbox(raw: string): DeliveryInboxCheck {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { ok: false, code: "DELIVERY_INBOX_INVALID", message: verificationMessage("DELIVERY_INBOX_INVALID") };
  }
  if (isPublicMailDomain(email)) {
    return {
      ok: false,
      code: "DELIVERY_INBOX_PUBLIC_DOMAIN",
      message: verificationMessage("DELIVERY_INBOX_PUBLIC_DOMAIN"),
    };
  }
  return { ok: true, email };
}

/** HMAC key for delivery codes. EMAIL_DIAGNOSTIC_HMAC_SECRET, else the shared LLM secrets key. */
export function deliveryCodeSecret(env: Record<string, string | undefined>): string | null {
  const secret = env.EMAIL_DIAGNOSTIC_HMAC_SECRET?.trim() || env.LLM_SECRETS_ENCRYPTION_KEY?.trim();
  return secret ? secret : null;
}

export function hashDeliveryCode(code: string, secret: string): string {
  return createHmac("sha256", secret).update(code.trim()).digest("hex");
}

/** Timing-safe check of a typed code against its stored digest and expiry. */
export function verifyDeliveryCode(input: {
  code: string;
  storedHash: string;
  expiresAtMs: number;
  nowMs: number;
  secret: string;
}): boolean {
  if (Number.isNaN(input.expiresAtMs) || input.nowMs > input.expiresAtMs) return false;
  const expected = Buffer.from(hashDeliveryCode(input.code, input.secret), "utf8");
  const stored = Buffer.from(input.storedHash, "utf8");
  if (expected.length !== stored.length) return false;
  return timingSafeEqual(expected, stored);
}

export type IssueDeliveryCodeResult =
  | { status: "sent"; expiresAt: string; deliveryInboxEmail: string; connection: ConnectionView }
  | { status: "refused"; code: VerificationMessageCode; message: string; retryAfterSeconds?: number };

export type ConfirmDeliveryCodeResult =
  | { status: "confirmed"; ready: boolean; connection: ConnectionView }
  | {
      status: "rejected";
      code: "DELIVERY_CONFIRMATION_REJECTED" | "DELIVERY_CODE_ATTEMPTS_EXCEEDED" | "DELIVERY_CODE_MISSING";
      message: string;
    }
  | { status: "refused"; code: VerificationMessageCode; message: string };

/** Replaces the delivery_confirmation stage with its message and attempt count. */
function deliveryStageWithAttempts(
  stages: readonly DiagnosticStage[],
  message: string,
  attempts: number,
  checkedAt: string,
): DiagnosticStage[] {
  const next: DiagnosticStage = { id: "delivery_confirmation", status: "running", message, checkedAt, attempts };
  const exists = stages.some((stage) => stage.id === "delivery_confirmation");
  return exists
    ? stages.map((stage) => (stage.id === "delivery_confirmation" ? next : stage))
    : [...stages, next];
}

function refused(code: VerificationMessageCode, retryAfterSeconds?: number): {
  status: "refused";
  code: VerificationMessageCode;
  message: string;
  retryAfterSeconds?: number;
} {
  return {
    status: "refused",
    code,
    message: verificationMessage(code),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

function codeEmailHtml(code: string): string {
  return `<p>Your Amekit Sales and Collect verification code is <strong>${code}</strong>.</p><p>It expires in 15 minutes. If you did not start this check, ignore this email.</p>`;
}

function codeEmailText(code: string): string {
  return `Your Amekit Sales and Collect verification code is ${code}. It expires in 15 minutes. If you did not start this check, ignore this email.`;
}

/**
 * Mails a fresh code to the inbox and stores its digest. Needs an active run
 * sitting at delivery_confirmation. Cooldown: one code per 30 seconds per run.
 */
export async function issueDeliveryCode(
  tenantId: string,
  connectionKey: string,
  deliveryInbox: string,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<IssueDeliveryCodeResult> {
  const inbox = normalizeDeliveryInbox(deliveryInbox);
  if (!inbox.ok) return refused(inbox.code);
  if (!stagesForConnectionKey(connectionKey).includes("delivery_confirmation")) {
    return refused("VERIFY_INVALID_STATE");
  }
  const secret = deliveryCodeSecret(deps.env);
  if (!secret) return refused("VERIFY_NOT_CONFIGURED");

  const nowMs = deps.now();
  let row: ConnectionStateRow | null = await loadState(deps, tenantId, connectionKey);
  if (!row) return refused("VERIFY_UNKNOWN_CONNECTION");
  row = await expireRunIfOverdue(deps, row, nowMs);
  const token = row.currentDiagnosticToken;
  if (!token || row.health !== "verifying") return refused("DELIVERY_NO_ACTIVE_RUN");

  if (row.deliveryCodeExpiresAt) {
    const issuedMs = Date.parse(row.deliveryCodeExpiresAt) - DELIVERY_CODE_TTL_MS;
    const elapsed = nowMs - issuedMs;
    if (elapsed >= 0 && elapsed < DELIVERY_COOLDOWN_MS) {
      return refused("DELIVERY_COOLDOWN", Math.ceil((DELIVERY_COOLDOWN_MS - elapsed) / 1000));
    }
  }

  const code = deps.randomCode();
  const hash = hashDeliveryCode(code, secret);
  const expiresMs = nowMs + DELIVERY_CODE_TTL_MS;
  const sent = await deps.sendEmail({
    tenantId,
    lane: "system",
    // Always the platform sender: the company's active route must not decide whether a code can be delivered.
    platformOnly: true,
    purpose: "delivery_confirmation",
    to: inbox.email,
    subject: `${DELIVERY_CODE_SUBJECT_PREFIX} ${code}`,
    html: codeEmailHtml(code),
    text: codeEmailText(code),
  });
  if (!sent.ok) return refused(sent.code);

  const updated = await updateRunIfCurrent(deps, tenantId, connectionKey, token, (latest) => ({
    deliveryInboxEmail: inbox.email,
    deliveryCodeHash: hash,
    deliveryCodeExpiresAt: nowIsoAt(expiresMs),
    diagnosticStages: withStage(
      latest.diagnosticStages,
      "delivery_confirmation",
      "running",
      `Code sent to ${inbox.email}. Enter it to confirm.`,
      nowIsoAt(nowMs),
    ),
  }));
  if (!updated) return refused("VERIFY_STATE_CONFLICT");

  return {
    status: "sent",
    expiresAt: nowIsoAt(expiresMs),
    deliveryInboxEmail: inbox.email,
    connection: toConnectionView(updated),
  };
}

/**
 * Checks a typed code. A correct code passes the delivery stage and single-uses the digest.
 * Each wrong code counts against the issued code and updates the stage message with the
 * attempts left. The fifth wrong code clears the digest: the user must request a new code.
 */
export async function confirmDeliveryCode(
  tenantId: string,
  connectionKey: string,
  code: string,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<ConfirmDeliveryCodeResult> {
  const rejected = (
    message: string = verificationMessage("DELIVERY_CONFIRMATION_REJECTED"),
    rejectionCode: "DELIVERY_CONFIRMATION_REJECTED" | "DELIVERY_CODE_ATTEMPTS_EXCEEDED" | "DELIVERY_CODE_MISSING" = "DELIVERY_CONFIRMATION_REJECTED",
  ): ConfirmDeliveryCodeResult => ({ status: "rejected", code: rejectionCode, message });

  const typed = code.trim();
  if (!DELIVERY_CODE_PATTERN.test(typed)) return rejected();
  if (!stagesForConnectionKey(connectionKey).includes("delivery_confirmation")) {
    return refused("VERIFY_INVALID_STATE");
  }
  const secret = deliveryCodeSecret(deps.env);
  if (!secret) return refused("VERIFY_NOT_CONFIGURED");

  const nowMs = deps.now();
  let row: ConnectionStateRow | null = await loadState(deps, tenantId, connectionKey);
  if (!row) return refused("VERIFY_UNKNOWN_CONNECTION");
  row = await expireRunIfOverdue(deps, row, nowMs);
  const token = row.currentDiagnosticToken;
  if (!token || row.health !== "verifying") return refused("DELIVERY_NO_ACTIVE_RUN");
  if (!row.deliveryCodeHash || !row.deliveryCodeExpiresAt) {
    return rejected(verificationMessage("DELIVERY_CODE_MISSING"), "DELIVERY_CODE_MISSING");
  }

  const valid = verifyDeliveryCode({
    code: typed,
    storedHash: row.deliveryCodeHash,
    expiresAtMs: Date.parse(row.deliveryCodeExpiresAt),
    nowMs,
    secret,
  });
  if (!valid) {
    return recordWrongCode(deps, tenantId, connectionKey, token, nowMs);
  }

  const passedAt = nowIsoAt(nowMs);
  const updated = await updateRunIfCurrent(deps, tenantId, connectionKey, token, (latest) => ({
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: withStage(latest.diagnosticStages, "delivery_confirmation", "passed", "Delivery confirmed.", passedAt),
  }));
  if (!updated) return refused("VERIFY_STATE_CONFLICT");

  const finished = await markReadyIfComplete(deps, tenantId, connectionKey, nowMs);
  const current = finished ?? updated;
  return { status: "confirmed", ready: current.health === "ready", connection: toConnectionView(current) };
}

/** Counts one wrong code for the live run. The last allowed attempt clears the stored digest. */
async function recordWrongCode(
  deps: DiagnosticDeps,
  tenantId: string,
  connectionKey: string,
  token: string,
  nowMs: number,
): Promise<ConfirmDeliveryCodeResult> {
  const checkedAt = nowIsoAt(nowMs);
  let exhausted = false;
  let message = "";
  const updated = await updateRunIfCurrent(deps, tenantId, connectionKey, token, (latest) => {
    const stage = latest.diagnosticStages.find((item) => item.id === "delivery_confirmation");
    const attempts = (stage?.attempts ?? 0) + 1;
    exhausted = attempts >= DELIVERY_CODE_MAX_ATTEMPTS;
    message = exhausted
      ? verificationMessage("DELIVERY_CODE_ATTEMPTS_EXCEEDED")
      : `Incorrect code. ${DELIVERY_CODE_MAX_ATTEMPTS - attempts} ${DELIVERY_CODE_MAX_ATTEMPTS - attempts === 1 ? "attempt" : "attempts"} left.`;
    return {
      ...(exhausted ? { deliveryCodeHash: "" } : {}),
      diagnosticStages: deliveryStageWithAttempts(latest.diagnosticStages, message, attempts, checkedAt),
    };
  });
  if (!updated) return refused("VERIFY_STATE_CONFLICT");
  return exhausted
    ? { status: "rejected", code: "DELIVERY_CODE_ATTEMPTS_EXCEEDED", message }
    : { status: "rejected", code: "DELIVERY_CONFIRMATION_REJECTED", message };
}
