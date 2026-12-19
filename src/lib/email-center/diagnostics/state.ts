/**
 * Connection row helpers shared by run, delivery and challenge code.
 * Every write reads the latest row first, so a concurrent writer's fields survive.
 */

import type {
  ConnectionCapability,
  ConnectionHealth,
  ConnectionStateRow,
  DiagnosticStage,
  EmailFailureCode,
} from "@/lib/email-center/contracts";
import { canTransition } from "@/lib/email-center/engine/readiness";
import type { DiagnosticDeps } from "./deps";
import { verificationMessage } from "./messages";
import { capabilitiesForConnectionKey, stagesForConnectionKey, type VerificationStageId } from "./stages";

/** A verification run may take at most this long. */
export const RUN_TTL_MS = 60 * 60 * 1000;
/** A typed delivery code is valid for this long. */
export const DELIVERY_CODE_TTL_MS = 15 * 60 * 1000;
/** Minimum gap between two delivery codes for the same run. */
export const DELIVERY_COOLDOWN_MS = 30 * 1000;
/** Wrong delivery codes allowed per issued code. The fifth wrong code clears the digest. */
export const DELIVERY_CODE_MAX_ATTEMPTS = 5;

/** Failures that mean the saved credentials or grants no longer work. Health becomes blocked. */
const BLOCKING_CODES: ReadonlySet<EmailFailureCode> = new Set<EmailFailureCode>([
  "AUTH_REJECTED",
  "AUTH_EXPIRED",
  "SCOPE_MISSING",
  "FROM_DOMAIN_PERMISSION_DENIED",
  "SMTP_AUTH_FAILED",
  "IMAP_AUTH_FAILED",
]);

/**
 * Health after a failed run. Resend send never blocks: a rejected or under-scoped key
 * returns to needs_verification, so the user pastes a new key and verifies again.
 */
export function healthForFailure(code: EmailFailureCode, connectionKey?: string): ConnectionHealth {
  if (connectionKey === "resend_send") return "needs_verification";
  return BLOCKING_CODES.has(code) ? "blocked" : "needs_verification";
}

/** Serializable connection summary. Never carries credentials or hashes. */
export type ConnectionView = {
  connectionKey: string;
  health: ConnectionHealth;
  active: boolean;
  capabilities: ConnectionCapability[];
  failureCode: string;
  failureMessage: string;
  redactedIdentity: string;
  outboundIdentityEmail: string;
  deliveryInboxEmail: string;
  lastVerifiedAt: string | null;
  verificationRunning: boolean;
  diagnosticExpiresAt: string | null;
  stages: DiagnosticStage[];
};

export function nowIsoAt(ms: number): string {
  return new Date(ms).toISOString();
}

export function blankConnectionState(tenantId: string, connectionKey: string, updatedAt: string): ConnectionStateRow {
  return {
    tenantId,
    connectionKey,
    capabilities: capabilitiesForConnectionKey(connectionKey),
    active: false,
    health: "not_configured",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "",
    redactedIdentity: "",
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [],
    lastVerifiedAt: null,
    updatedByEmail: "",
    updatedAt,
  };
}

export function toConnectionView(row: ConnectionStateRow): ConnectionView {
  return {
    connectionKey: row.connectionKey,
    health: row.health,
    active: row.active,
    capabilities: [...row.capabilities],
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
    redactedIdentity: row.redactedIdentity,
    outboundIdentityEmail: row.outboundIdentityEmail,
    deliveryInboxEmail: row.deliveryInboxEmail,
    lastVerifiedAt: row.lastVerifiedAt,
    verificationRunning: row.currentDiagnosticToken !== null,
    diagnosticExpiresAt: row.diagnosticExpiresAt,
    stages: row.diagnosticStages.map((stage) => ({ ...stage })),
  };
}

export async function loadState(
  deps: DiagnosticDeps,
  tenantId: string,
  connectionKey: string,
): Promise<ConnectionStateRow | null> {
  return deps.states.getConnectionState(tenantId, connectionKey);
}

/** Writes the row with a fresh updatedAt. Returns the row as written. */
export async function writeState(deps: DiagnosticDeps, row: ConnectionStateRow, nowMs: number): Promise<ConnectionStateRow> {
  const next: ConnectionStateRow = { ...row, updatedAt: nowIsoAt(nowMs) };
  await deps.states.upsertConnectionState(next);
  return next;
}

/** Sets or appends one stage entry. Other stages are untouched. */
export function withStage(
  stages: readonly DiagnosticStage[],
  id: string,
  status: DiagnosticStage["status"],
  message: string | undefined,
  checkedAt: string,
): DiagnosticStage[] {
  const next: DiagnosticStage = message ? { id, status, message, checkedAt } : { id, status, checkedAt };
  const exists = stages.some((stage) => stage.id === id);
  return exists ? stages.map((stage) => (stage.id === id ? next : stage)) : [...stages, next];
}

export function stageHasStatus(row: ConnectionStateRow, id: string, status: DiagnosticStage["status"]): boolean {
  return row.diagnosticStages.some((stage) => stage.id === id && stage.status === status);
}

/** True when every stage of the row's connection key has passed. */
export function allStagesPassed(row: ConnectionStateRow): boolean {
  const required: VerificationStageId[] = stagesForConnectionKey(row.connectionKey);
  return required.length > 0 && required.every((id) => stageHasStatus(row, id, "passed"));
}

/**
 * Applies a run update only while the run token is still the current one.
 * Returns null when the run was replaced or cleared meanwhile.
 */
export async function updateRunIfCurrent(
  deps: DiagnosticDeps,
  tenantId: string,
  connectionKey: string,
  token: string,
  change: (latest: ConnectionStateRow) => Partial<ConnectionStateRow>,
): Promise<ConnectionStateRow | null> {
  const latest = await loadState(deps, tenantId, connectionKey);
  if (!latest || latest.currentDiagnosticToken !== token) return null;
  return writeState(deps, { ...latest, ...change(latest) }, deps.now());
}

/** A run past its expiry is closed: health needs_verification, token cleared, message set. */
export async function expireRunIfOverdue(
  deps: DiagnosticDeps,
  row: ConnectionStateRow,
  nowMs: number,
): Promise<ConnectionStateRow> {
  if (!row.currentDiagnosticToken || !row.diagnosticExpiresAt) return row;
  const expiresMs = Date.parse(row.diagnosticExpiresAt);
  if (!Number.isNaN(expiresMs) && nowMs < expiresMs) return row;
  const health: ConnectionHealth =
    row.health === "verifying" && canTransition("verifying", "needs_verification") ? "needs_verification" : row.health;
  return writeState(
    deps,
    {
      ...row,
      health,
      failureCode: "",
      failureMessage: verificationMessage("VERIFY_EXPIRED"),
      currentDiagnosticToken: null,
      diagnosticStartedAt: null,
      diagnosticExpiresAt: null,
      deliveryCodeHash: "",
      deliveryCodeExpiresAt: null,
      diagnosticStages: row.diagnosticStages.map((stage) =>
        stage.status === "passed" ? stage : { ...stage, status: "failed" as const },
      ),
    },
    nowMs,
  );
}

/** Marks a run ready once every stage has passed. The token is cleared. */
/**
 * Closes a Resend Receiving key check that passed before any route is approved. The
 * connection is not ready yet: the webhook step starts only after approval, so the
 * connection stays needs_verification with the run closed.
 */
export async function settleCredentialCheck(
  deps: DiagnosticDeps,
  tenantId: string,
  connectionKey: string,
  nowMs: number,
): Promise<ConnectionStateRow | null> {
  const row = await loadState(deps, tenantId, connectionKey);
  if (!row) return null;
  // Judge only the stages this run recorded: the key-only run has no webhook stage yet.
  const recorded = row.diagnosticStages;
  const runPassed = recorded.length > 0 && recorded.every((stage) => stage.status === "passed");
  if (row.health !== "verifying" || !row.currentDiagnosticToken || !runPassed) return row;
  if (!canTransition("verifying", "needs_verification")) return row;
  return writeState(
    deps,
    {
      ...row,
      health: "needs_verification",
      failureCode: "",
      failureMessage: "",
      currentDiagnosticToken: null,
      diagnosticExpiresAt: null,
      deliveryCodeHash: "",
      deliveryCodeExpiresAt: null,
    },
    nowMs,
  );
}

export async function markReadyIfComplete(
  deps: DiagnosticDeps,
  tenantId: string,
  connectionKey: string,
  nowMs: number,
): Promise<ConnectionStateRow | null> {
  const row = await loadState(deps, tenantId, connectionKey);
  if (!row) return null;
  if (row.health !== "verifying" || !row.currentDiagnosticToken || !allStagesPassed(row)) return row;
  if (!canTransition("verifying", "ready")) return row;
  return writeState(
    deps,
    {
      ...row,
      health: "ready",
      failureCode: "",
      failureMessage: "",
      lastVerifiedAt: nowIsoAt(nowMs),
      currentDiagnosticToken: null,
      diagnosticExpiresAt: null,
      deliveryCodeHash: "",
      deliveryCodeExpiresAt: null,
    },
    nowMs,
  );
}

/** Closes a run on a failed stage. The failure code and its plain-English message are stored. */
export async function failRun(
  deps: DiagnosticDeps,
  tenantId: string,
  connectionKey: string,
  token: string,
  stageId: VerificationStageId,
  failureCode: EmailFailureCode,
  detail: string,
  nowMs: number,
  /** Plain-English copy for the stage. Defaults to the copy for the failure code. */
  copy?: string,
): Promise<ConnectionStateRow | null> {
  const health = healthForFailure(failureCode, connectionKey);
  return updateRunIfCurrent(deps, tenantId, connectionKey, token, (latest) => ({
    health,
    failureCode,
    failureMessage: copy ?? verificationMessage(failureCode),
    currentDiagnosticToken: null,
    diagnosticStartedAt: latest.diagnosticStartedAt,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: withStage(latest.diagnosticStages, stageId, "failed", detail, nowIsoAt(nowMs)),
  }));
}
