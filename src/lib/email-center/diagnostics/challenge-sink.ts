/**
 * Inbound challenge consumer. The inbound processor calls this when a
 * challenge message arrives. A matching run stage passes, then the run is
 * closed as ready when every stage has passed.
 */

import type { ConnectionStateRow } from "@/lib/email-center/contracts";
import type { ChallengeKind } from "@/lib/email-center/inbound/challenge";
import type { ChallengeSink } from "@/lib/email-center/inbound/process-message";
import { createDiagnosticDeps, type DiagnosticDeps } from "./deps";
import { confirmDeliveryCode } from "./delivery-code";
import { startVerification } from "./run";
import {
  markReadyIfComplete,
  nowIsoAt,
  stageHasStatus,
  updateRunIfCurrent,
  withStage,
} from "./state";
import { isImapMailboxKey } from "./stages";

/** A resumed run needs no actor: the actor is only written when a run starts. */
const INBOUND_ACTOR = { userId: "", email: "" };

export type ConsumeChallengeArgs = {
  tenantId: string;
  kind: ChallengeKind;
  token?: string;
};

export type ConsumeChallengeResult = {
  consumed: boolean;
  connectionKeys: string[];
};

const NONE: ConsumeChallengeResult = { consumed: false, connectionKeys: [] };

function isMailboxKey(connectionKey: string): boolean {
  return connectionKey === "gmail_mailbox" || isImapMailboxKey(connectionKey);
}

/** Passes one awaiting stage, then closes the run if that was the last one. */
async function passAwaitingStage(
  deps: DiagnosticDeps,
  tenantId: string,
  row: ConnectionStateRow,
  stageId: "imap_challenge" | "webhook_observation",
): Promise<boolean> {
  const token = row.currentDiagnosticToken;
  if (!token) return false;
  const nowMs = deps.now();
  const passedAt = nowIsoAt(nowMs);
  const updated = await updateRunIfCurrent(deps, tenantId, row.connectionKey, token, (latest) => ({
    diagnosticStages: withStage(latest.diagnosticStages, stageId, "passed", "Challenge observed.", passedAt),
  }));
  if (!updated) return false;
  await markReadyIfComplete(deps, tenantId, row.connectionKey, nowMs);
  return true;
}

/**
 * Routes one inbound challenge to the matching waiting stage.
 * - resend_receiving + token: webhook_observation on resend_receiving, else imap_challenge.
 * - mailbox_sync_check: imap_challenge on the single mailbox waiting for it (token optional).
 * - delivery_code + code: confirms the typed code for each run waiting for it.
 */
export async function consumeChallenge(
  args: ConsumeChallengeArgs,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<ConsumeChallengeResult> {
  const tenantId = args.tenantId.trim();
  if (!tenantId) return NONE;
  const rows = await deps.states.listConnectionStates(tenantId);
  const live = rows.filter((row) => row.health === "verifying" && row.currentDiagnosticToken !== null);
  const connectionKeys: string[] = [];

  switch (args.kind) {
    case "resend_receiving": {
      if (!args.token) return NONE;
      for (const row of live) {
        if (row.currentDiagnosticToken !== args.token) continue;
        if (row.connectionKey === "resend_receiving" || row.connectionKey === "platform_resend_receiving") {
          if (stageHasStatus(row, "webhook_observation", "running") && (await passAwaitingStage(deps, tenantId, row, "webhook_observation"))) {
            connectionKeys.push(row.connectionKey);
          }
        } else if (isMailboxKey(row.connectionKey)) {
          if (stageHasStatus(row, "imap_challenge", "running") && (await passAwaitingStage(deps, tenantId, row, "imap_challenge"))) {
            connectionKeys.push(row.connectionKey);
          }
        }
      }
      break;
    }
    case "mailbox_sync_check": {
      const waiting = live.filter(
        (row) =>
          isMailboxKey(row.connectionKey) &&
          stageHasStatus(row, "imap_challenge", "running") &&
          (!args.token || row.currentDiagnosticToken === args.token),
      );
      // A subject without a token cannot pick a run when several mailboxes wait. Skip that case.
      if (waiting.length !== 1) return NONE;
      const [only] = waiting;
      if (only && (await passAwaitingStage(deps, tenantId, only, "imap_challenge"))) {
        connectionKeys.push(only.connectionKey);
      }
      break;
    }
    case "delivery_code": {
      if (!args.token) return NONE;
      for (const row of live) {
        if (!stageHasStatus(row, "delivery_confirmation", "running") || !row.deliveryCodeHash) continue;
        const result = await confirmDeliveryCode(tenantId, row.connectionKey, args.token, deps);
        if (result.status !== "confirmed") continue;
        connectionKeys.push(row.connectionKey);
        // Stages after the code (Resend: From domain) run now, as they do after a typed code.
        if (!result.ready) await startVerification(tenantId, row.connectionKey, INBOUND_ACTOR, deps);
      }
      break;
    }
  }

  return { consumed: connectionKeys.length > 0, connectionKeys };
}

/** The ChallengeSink the inbound processor takes. Failures never reach the inbound pipeline. */
export function createChallengeSink(deps: DiagnosticDeps = createDiagnosticDeps()): ChallengeSink {
  return {
    async consume(args) {
      try {
        await consumeChallenge(args, deps);
      } catch {
        // Verification state is best-effort here: the inbound message is still processed.
      }
    },
  };
}
