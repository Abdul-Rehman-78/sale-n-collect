/**
 * Pure decisions for the Resend send setup. Kept out of the components so the
 * save-and-verify chain, the auto-verify rule and the failure copy can be tested
 * without rendering.
 */

export type ResendPhase = "saving" | "verifying" | null;

/** Copy key for a Resend failure code, or null when the generic route copy applies. */
export function resendFailureCopyKey(code: string | undefined): string | null {
  switch (code) {
    case "AUTH_REJECTED":
    case "AUTH_EXPIRED":
      return "emailOrg.resend.error.authRejected";
    case "SCOPE_MISSING":
      return "emailOrg.resend.error.scopeMissing";
    case "FROM_DOMAIN_UNVERIFIED":
    case "FROM_DOMAIN_PERMISSION_DENIED":
      return "emailOrg.resend.error.fromDomain";
    default:
      return null;
  }
}

/** The one primary button: its label follows the phase of the chain. */
export function resendPrimaryLabelKey(phase: ResendPhase): string {
  if (phase === "saving") return "emailOrg.common.saving";
  if (phase === "verifying") return "emailOrg.route.verifying";
  return "emailOrg.route.saveAndVerify";
}

/**
 * Auto-verify runs once when the setup opens on a stored key that is not verified yet.
 * The caller resets `alreadyRan` when the dialog closes.
 */
export function shouldAutoVerifyResend(input: {
  open: boolean;
  routeKey: string;
  readOnly: boolean;
  health: string | undefined;
  hasStoredKey: boolean;
  alreadyRan: boolean;
}): boolean {
  return (
    input.open &&
    input.routeKey === "resend_send" &&
    !input.readOnly &&
    input.hasStoredKey &&
    input.health === "needs_verification" &&
    !input.alreadyRan
  );
}

/**
 * Save and verify as one action. Verify starts only when the save succeeded. The
 * phase is reported so the button can say Saving, then Verifying, and is cleared at the end.
 */
export async function saveThenVerify(steps: {
  save: () => Promise<boolean>;
  verify: () => Promise<unknown>;
  onPhase: (phase: ResendPhase) => void;
}): Promise<boolean> {
  steps.onPhase("saving");
  try {
    const saved = await steps.save();
    if (!saved) return false;
    steps.onPhase("verifying");
    await steps.verify();
    return true;
  } finally {
    steps.onPhase(null);
  }
}
