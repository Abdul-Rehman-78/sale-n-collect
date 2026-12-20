import "server-only";

import { DIAGNOSTIC_CHALLENGE_HEADER, DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX } from "@/lib/email-center/inbound/challenge";
import { createDiagnosticDeps, type DiagnosticDeps } from "./deps";
import { startVerification, type StartVerificationResult, type VerificationActor } from "./run";

export type ReceivingObservationArgs = {
  /** Company that owns the approved inbound route. */
  tenantId: string;
  /** The approved receiving address the diagnostic is mailed to. */
  routeAddress: string;
  actor: VerificationActor;
};

/**
 * Approval of a Resend Receiving route (resend_org or resend_shared) starts the receiving
 * observation, as salesflow does. The run is started, or resumed when one is already waiting.
 * While waiting, the diagnostic is mailed to the approved address.
 *
 * The step completes only when the signed inbound webhook carries the challenge. Sending the
 * mail does not complete it. Failures here never undo the approval: the run's message still
 * tells the operator what to send.
 */
export async function startReceivingObservation(
  args: ReceivingObservationArgs,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<StartVerificationResult> {
  const tenant = args.tenantId.trim();
  const result = await startVerification(tenant, "resend_receiving", args.actor, deps);
  if (result.status !== "waiting") return result;

  const address = args.routeAddress.trim().toLowerCase();
  const row = await deps.states.getConnectionState(tenant, "resend_receiving");
  const token = row?.currentDiagnosticToken;
  if (!address || !token) return result;

  try {
    await deps.sendEmail({
      tenantId: tenant,
      lane: "system",
      purpose: "receiving_diagnostic",
      to: address,
      subject: `${DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX} ${token}`,
      headers: { [DIAGNOSTIC_CHALLENGE_HEADER]: token },
      html: "<p>This is a Amekit Sales and Collect receiving check for the approved address. No action is needed.</p>",
      text: "This is a Amekit Sales and Collect receiving check for the approved address. No action is needed.",
      sentByUserId: args.actor.userId,
    });
  } catch {
    // Best-effort: the waiting stage keeps the instruction visible.
  }
  return result;
}
