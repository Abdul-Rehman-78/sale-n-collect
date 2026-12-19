/**
 * Verification run orchestration. A run walks the stages for a connection key
 * in order, persists each result, and ends ready, failed, or waiting on an
 * outside event (a typed delivery code, an inbound challenge, a webhook).
 *
 * Only one run per connection. A start while a run is still inside its TTL resumes
 * that run (the waiting stage is returned, nothing is re-sent). A run that cannot be
 * resumed returns VERIFY_STATE_CONFLICT. A run lasts RUN_TTL_MS (60 minutes).
 */

import type { ConnectionStateRow, EmailFailureCode } from "@/lib/email-center/contracts";
import { createDiagnosticDeps, asFailureCodeOr, type DiagnosticDeps } from "./deps";
import { codeInboxFor } from "@/lib/email-center/delivery-inbox";
import { issueDeliveryCode } from "./delivery-code";
import { verificationMessage, type VerificationMessageCode } from "./messages";
import { runStage, type StageOutcome } from "./stage-runners";
import {
  expireRunIfOverdue,
  failRun,
  loadState,
  markReadyIfComplete,
  nowIsoAt,
  RUN_TTL_MS,
  settleCredentialCheck,
  stageHasStatus,
  toConnectionView,
  updateRunIfCurrent,
  withStage,
  writeState,
  type ConnectionView,
} from "./state";
import { isImapMailboxKey, stagesForConnectionKey, type VerificationStageId } from "./stages";

export type VerificationActor = { userId: string; email: string };

export type StartVerificationResult =
  | { status: "verified"; connection: ConnectionView }
  | {
      status: "waiting";
      connection: ConnectionView;
      waitingFor: VerificationStageId;
      message: string;
      expiresAt: string;
    }
  | {
      status: "failed";
      connection: ConnectionView;
      failedStage: VerificationStageId;
      failureCode: EmailFailureCode;
      message: string;
    }
  | { status: "refused"; code: VerificationMessageCode; message: string };

function refuse(code: VerificationMessageCode): StartVerificationResult {
  return { status: "refused", code, message: verificationMessage(code) };
}

/**
 * Starts a run and walks its stages. Returns when the run is ready, failed, or
 * waiting. Never throws for provider or policy outcomes.
 */
export async function startVerification(
  tenantId: string,
  connectionKey: string,
  actor: VerificationActor,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<StartVerificationResult> {
  const known = stagesForConnectionKey(connectionKey);
  if (known.length === 0) return refuse("VERIFY_UNKNOWN_CONNECTION");
  const tenant = tenantId.trim();
  if (!tenant) return refuse("VALIDATION_FAILED");
  const stages = await stagesForRun(tenant, connectionKey, known, deps);

  let row = await loadState(deps, tenant, connectionKey);
  if (!row || row.health === "not_configured") return refuse("VERIFY_NOT_CONFIGURED");
  row = await expireRunIfOverdue(deps, row, deps.now());
  if (row.currentDiagnosticToken) {
    return isResumable(row, deps.now())
      ? resumeRun(tenant, connectionKey, row, stages, deps)
      : refuse("VERIFY_STATE_CONFLICT");
  }
  if (row.health !== "needs_verification" && row.health !== "degraded") return refuse("VERIFY_INVALID_STATE");

  const startedMs = deps.now();
  const startedIso = nowIsoAt(startedMs);
  const expiresIso = nowIsoAt(startedMs + RUN_TTL_MS);
  const token = deps.newToken();
  const claimed = await writeState(
    deps,
    {
      ...row,
      health: "verifying",
      failureCode: "",
      failureMessage: "",
      currentDiagnosticToken: token,
      diagnosticStartedAt: startedIso,
      diagnosticExpiresAt: expiresIso,
      deliveryCodeHash: "",
      deliveryCodeExpiresAt: null,
      diagnosticStages: stages.map((id) => ({ id, status: "pending" as const, checkedAt: startedIso })),
      updatedByEmail: actor.email,
    },
    startedMs,
  );

  // Two starts can race past the first check. The later writer owns the run.
  const owner = await loadState(deps, tenant, connectionKey);
  if (!owner || owner.currentDiagnosticToken !== token) return refuse("VERIFY_STATE_CONFLICT");

  return walkStages(tenant, connectionKey, token, claimed, stages, expiresIso, deps);
}

/**
 * Resend Receiving checks its key before any route exists (the key is saved first, then the
 * address is requested). The webhook step waits for an approved route: approval starts it
 * (diagnostics/approval.ts). So a run before approval stops after the key check.
 */
async function stagesForRun(
  tenant: string,
  connectionKey: string,
  stages: VerificationStageId[],
  deps: DiagnosticDeps,
): Promise<VerificationStageId[]> {
  if (connectionKey !== "resend_receiving") return stages;
  const approved = await deps.inboundRoutes.approvedResendChannelForTenant(tenant).catch(() => null);
  return approved ? stages : stages.filter((id) => id !== "webhook_observation");
}

/** Closes a run whose stages all passed. A Resend Receiving key-only check stays needs_verification. */
function closeRun(
  deps: DiagnosticDeps,
  tenant: string,
  connectionKey: string,
  stages: VerificationStageId[],
  nowMs: number,
): Promise<ConnectionStateRow | null> {
  if (connectionKey === "resend_receiving" && !stages.includes("webhook_observation")) {
    return settleCredentialCheck(deps, tenant, connectionKey, nowMs);
  }
  return markReadyIfComplete(deps, tenant, connectionKey, nowMs);
}

/** A run is resumable while it is verifying and inside its TTL. */
function isResumable(row: ConnectionStateRow, nowMs: number): boolean {
  if (row.health !== "verifying" || !row.diagnosticExpiresAt) return false;
  const expiresMs = Date.parse(row.diagnosticExpiresAt);
  return !Number.isNaN(expiresMs) && nowMs < expiresMs;
}

/**
 * Returns the live run without re-running anything: the first unfinished stage is reported
 * as waiting, or the stages are walked again from a stage that never started (for example
 * after a crash). A delivery code already mailed is never mailed again.
 */
async function resumeRun(
  tenant: string,
  connectionKey: string,
  saved: ConnectionStateRow,
  stages: VerificationStageId[],
  deps: DiagnosticDeps,
): Promise<StartVerificationResult> {
  const row = await readMailboxForCheck(tenant, connectionKey, saved, deps);
  const token = row.currentDiagnosticToken ?? "";
  const expiresIso = row.diagnosticExpiresAt ?? nowIsoAt(deps.now());
  const pending = stages.find((id) => !stageHasStatus(row, id, "passed"));
  if (!pending) {
    const ready = await closeRun(deps, tenant, connectionKey, stages, deps.now());
    return { status: "verified", connection: toConnectionView(ready ?? row) };
  }
  const started = row.diagnosticStages.find((stage) => stage.id === pending);
  if (started?.status === "running") {
    return {
      status: "waiting",
      connection: toConnectionView(row),
      waitingFor: pending,
      message: started.message ?? "",
      expiresAt: expiresIso,
    };
  }
  return walkStages(tenant, connectionKey, token, row, stages.slice(stages.indexOf(pending)), expiresIso, deps);
}

/**
 * An IMAP check waiting at imap_challenge is passed by reading the mailbox. Each resume syncs it
 * once, so the check email passes the stage as soon as it has landed. A failed sync keeps the
 * saved row: the next resume reads again.
 */
async function readMailboxForCheck(
  tenant: string,
  connectionKey: string,
  row: ConnectionStateRow,
  deps: DiagnosticDeps,
): Promise<ConnectionStateRow> {
  if (!isImapMailboxKey(connectionKey) || !stageHasStatus(row, "imap_challenge", "running")) return row;
  const token = row.currentDiagnosticToken;
  // The inbox is synced first. Mail filters often file the check in Junk, which the sync never reads, so that is searched too.
  await deps.syncMailbox?.(tenant, connectionKey).catch(() => undefined);
  if (token && deps.findCheckMail) {
    const inJunk = await deps.findCheckMail(tenant, connectionKey, token).catch(() => false);
    if (inJunk) await passCheckStage(deps, tenant, connectionKey, token);
  }
  return (await loadState(deps, tenant, connectionKey)) ?? row;
}

/** Passes the IMAP check stage for a run whose check email was found, then closes the run if it was the last stage. */
async function passCheckStage(deps: DiagnosticDeps, tenant: string, connectionKey: string, token: string): Promise<void> {
  const nowMs = deps.now();
  const passedAt = nowIsoAt(nowMs);
  const updated = await updateRunIfCurrent(deps, tenant, connectionKey, token, (latest) => ({
    diagnosticStages: withStage(latest.diagnosticStages, "imap_challenge", "passed", "Check email found in the junk folder.", passedAt),
  }));
  if (updated) await markReadyIfComplete(deps, tenant, connectionKey, nowMs);
}

/** Runs stages in order until one fails, waits, or the run is ready. */
async function walkStages(
  tenant: string,
  connectionKey: string,
  token: string,
  claimed: ConnectionStateRow,
  stages: VerificationStageId[],
  expiresIso: string,
  deps: DiagnosticDeps,
): Promise<StartVerificationResult> {
  let current = claimed;
  for (const stageId of stages) {
    if (stageId === "delivery_confirmation") {
      return startDeliveryStage(tenant, connectionKey, token, current, deps);
    }

    const outcome: StageOutcome = await runStage(stageId, {
      tenantId: tenant,
      connectionKey,
      row: current,
      deps,
      nowMs: deps.now(),
    });

    if (outcome.status === "failed") {
      const copy = outcome.copy ?? verificationMessage(outcome.failureCode);
      const stopped = await failRun(deps, tenant, connectionKey, token, stageId, outcome.failureCode, outcome.detail, deps.now(), copy);
      const view = toConnectionView(stopped ?? current);
      return {
        status: "failed",
        connection: view,
        failedStage: stageId,
        failureCode: outcome.failureCode,
        message: copy,
      };
    }

    const checkedAt = nowIsoAt(deps.now());
    if (outcome.status === "running") {
      const waiting = await updateRunIfCurrent(deps, tenant, connectionKey, token, (latest) => ({
        diagnosticStages: withStage(latest.diagnosticStages, stageId, "running", outcome.detail, checkedAt),
      }));
      const shown = waiting ?? current;
      return {
        status: "waiting",
        connection: toConnectionView(shown),
        waitingFor: stageId,
        message: outcome.detail,
        expiresAt: shown.diagnosticExpiresAt ?? expiresIso,
      };
    }

    const next = await updateRunIfCurrent(deps, tenant, connectionKey, token, (latest) => ({
      ...(outcome.patch ?? {}),
      diagnosticStages: withStage(latest.diagnosticStages, stageId, "passed", outcome.detail, checkedAt),
    }));
    if (!next) return refuse("VERIFY_STATE_CONFLICT");
    current = next;
  }

  const ready = await closeRun(deps, tenant, connectionKey, stages, deps.now());
  return { status: "verified", connection: toConnectionView(ready ?? current) };
}

/** The delivery stage mails a code, then waits for the user to type it back. */
async function startDeliveryStage(
  tenant: string,
  connectionKey: string,
  token: string,
  current: ConnectionStateRow,
  deps: DiagnosticDeps,
): Promise<StartVerificationResult> {
  const inbox = codeInboxFor(current);
  if (!inbox) {
    const waiting = await updateRunIfCurrent(deps, tenant, connectionKey, token, (latest) => ({
      diagnosticStages: withStage(
        latest.diagnosticStages,
        "delivery_confirmation",
        "running",
        "Enter the address that should receive a verification code.",
        nowIsoAt(deps.now()),
      ),
    }));
    const shown = waiting ?? current;
    return {
      status: "waiting",
      connection: toConnectionView(shown),
      waitingFor: "delivery_confirmation",
      message: "Enter the address that should receive a verification code.",
      expiresAt: shown.diagnosticExpiresAt ?? nowIsoAt(deps.now()),
    };
  }

  const issued = await issueDeliveryCode(tenant, connectionKey, inbox, deps);
  if (issued.status === "refused") {
    const code = asFailureCodeOr(issued.code, "EMAIL_TRANSPORT_FAILED");
    const stopped = await failRun(deps, tenant, connectionKey, token, "delivery_confirmation", code, issued.message, deps.now());
    return {
      status: "failed",
      connection: toConnectionView(stopped ?? current),
      failedStage: "delivery_confirmation",
      failureCode: code,
      message: verificationMessage(code),
    };
  }
  return {
    status: "waiting",
    connection: issued.connection,
    waitingFor: "delivery_confirmation",
    message: `Enter the six-digit code sent to ${issued.deliveryInboxEmail}.`,
    expiresAt: issued.expiresAt,
  };
}
