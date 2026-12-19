import { describe, expect, it } from "vitest";

import {
  resendFailureCopyKey,
  resendPrimaryLabelKey,
  saveThenVerify,
  shouldAutoVerifyResend,
  type ResendPhase,
} from "./resend-send-flow";

describe("resendFailureCopyKey", () => {
  it("maps rejected and expired keys to the replace-and-verify copy", () => {
    expect(resendFailureCopyKey("AUTH_REJECTED")).toBe("emailOrg.resend.error.authRejected");
    expect(resendFailureCopyKey("AUTH_EXPIRED")).toBe("emailOrg.resend.error.authRejected");
  });

  it("maps a key without send permission to the Sending access copy", () => {
    expect(resendFailureCopyKey("SCOPE_MISSING")).toBe("emailOrg.resend.error.scopeMissing");
  });

  it("maps both From-domain failures to the verified-domain copy", () => {
    expect(resendFailureCopyKey("FROM_DOMAIN_UNVERIFIED")).toBe("emailOrg.resend.error.fromDomain");
    expect(resendFailureCopyKey("FROM_DOMAIN_PERMISSION_DENIED")).toBe("emailOrg.resend.error.fromDomain");
  });

  it("leaves other codes and a missing code on the generic route copy", () => {
    expect(resendFailureCopyKey("EMAIL_TRANSPORT_FAILED")).toBeNull();
    expect(resendFailureCopyKey(undefined)).toBeNull();
  });
});

describe("resendPrimaryLabelKey", () => {
  it("shows Saving, then Verifying, then the Save and verify label", () => {
    const labels: Record<string, string> = {
      saving: "emailOrg.common.saving",
      verifying: "emailOrg.route.verifying",
      idle: "emailOrg.route.saveAndVerify",
    };
    expect(resendPrimaryLabelKey("saving")).toBe(labels.saving);
    expect(resendPrimaryLabelKey("verifying")).toBe(labels.verifying);
    expect(resendPrimaryLabelKey(null)).toBe(labels.idle);
  });
});

describe("shouldAutoVerifyResend", () => {
  const due = {
    open: true,
    routeKey: "resend_send",
    readOnly: false,
    health: "needs_verification",
    hasStoredKey: true,
    alreadyRan: false,
  };

  it("runs when the dialog opens on a stored, unverified key", () => {
    expect(shouldAutoVerifyResend(due)).toBe(true);
  });

  it("does not run twice in one open", () => {
    expect(shouldAutoVerifyResend({ ...due, alreadyRan: true })).toBe(false);
  });

  it("does not run when the key is not stored, the route is verified, or the surface is read-only", () => {
    expect(shouldAutoVerifyResend({ ...due, hasStoredKey: false })).toBe(false);
    expect(shouldAutoVerifyResend({ ...due, health: "ready" })).toBe(false);
    expect(shouldAutoVerifyResend({ ...due, readOnly: true })).toBe(false);
  });

  it("does not run when closed or for another route", () => {
    expect(shouldAutoVerifyResend({ ...due, open: false })).toBe(false);
    expect(shouldAutoVerifyResend({ ...due, routeKey: "smtp_send" })).toBe(false);
  });
});

describe("saveThenVerify", () => {
  it("verifies only after a successful save, and reports the phases in order", async () => {
    const phases: ResendPhase[] = [];
    const calls: string[] = [];
    const ok = await saveThenVerify({
      save: async () => {
        calls.push("save");
        return true;
      },
      verify: async () => {
        calls.push("verify");
      },
      onPhase: (phase) => phases.push(phase),
    });

    expect(ok).toBe(true);
    expect(calls).toEqual(["save", "verify"]);
    expect(phases).toEqual(["saving", "verifying", null]);
  });

  it("does not verify when the save is refused, and still clears the phase", async () => {
    const phases: ResendPhase[] = [];
    let verified = false;
    const ok = await saveThenVerify({
      save: async () => false,
      verify: async () => {
        verified = true;
      },
      onPhase: (phase) => phases.push(phase),
    });

    expect(ok).toBe(false);
    expect(verified).toBe(false);
    expect(phases).toEqual(["saving", null]);
  });

  it("clears the phase when verify throws", async () => {
    const phases: ResendPhase[] = [];
    await expect(
      saveThenVerify({
        save: async () => true,
        verify: async () => {
          throw new Error("network");
        },
        onPhase: (phase) => phases.push(phase),
      }),
    ).rejects.toThrow("network");
    expect(phases.at(-1)).toBeNull();
  });
});
