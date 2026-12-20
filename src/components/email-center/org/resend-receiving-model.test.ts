import { describe, expect, it } from "vitest";

import {
  RECEIVING_CHANNEL_LABEL_KEYS,
  approvedCopyKey,
  canCancelReceivingRequest,
  receivingCredentialCheckPassed,
  receivingCredentialFieldsShown,
  receivingNeedsCredentials,
  receivingProgressIndex,
  receivingSetupStep,
  receivingFailureText,
  receivingSetupDone,
  resendReceivingWebhookUrl,
  shouldVerifyOnEntry,
  validateReceivingSecrets,
  waitingWebhookCopy,
  webhookObservationStage,
  webhookTimedOut,
  webhookUrlLabelKey,
} from "./resend-receiving-model";
import type { OrgDiagnosticStage } from "./view-model";

const ORIGIN = "https://erp.salesandcollect.com/";
const TENANT = "tenant-acme";

describe("Resend Receiving webhook URL", () => {
  it("shows the shared endpoint for the shared channel", () => {
    expect(resendReceivingWebhookUrl("resend_shared", ORIGIN, TENANT)).toBe(
      "https://erp.salesandcollect.com/api/webhooks/resend-inbound",
    );
  });

  it("never shows the company URL for the shared channel", () => {
    expect(resendReceivingWebhookUrl("resend_shared", ORIGIN, TENANT)).not.toContain(TENANT);
  });

  it("shows the company endpoint for the organization channel", () => {
    expect(resendReceivingWebhookUrl("resend_org", ORIGIN, TENANT)).toBe(
      `https://erp.salesandcollect.com/api/webhooks/resend-inbound/${TENANT}`,
    );
  });

  it("labels the URL by channel", () => {
    expect(webhookUrlLabelKey("resend_shared")).toBe("emailOrg.receiving.resend.sharedWebhookUrl");
    expect(webhookUrlLabelKey("resend_org")).toBe("emailOrg.receiving.resend.orgWebhookUrl");
  });

  it("defaults the channel options to Organization Receiving and Shared Receiving", () => {
    expect(RECEIVING_CHANNEL_LABEL_KEYS.resend_org).toBe("emailOrg.receiving.resend.channelOrganization");
    expect(RECEIVING_CHANNEL_LABEL_KEYS.resend_shared).toBe("emailOrg.receiving.resend.channelShared");
  });
});

describe("credential fields by channel", () => {
  it("asks for the company's receiving key and signing secret on the org channel", () => {
    expect(receivingCredentialFieldsShown("resend_org")).toBe(true);
    expect(receivingCredentialFieldsShown(null)).toBe(true);
  });

  it("hides them on the shared channel, which verifies with the platform secret", () => {
    expect(receivingCredentialFieldsShown("resend_shared")).toBe(false);
  });

  it("uses the shared copy for the approved step on the shared channel only", () => {
    expect(approvedCopyKey("resend_shared")).toBe("emailOrg.receiving.resend.sharedCopy");
    expect(approvedCopyKey("resend_org")).toBe("emailOrg.receiving.resend.approvedCopy");
  });
});

describe("cancel setup", () => {
  it("is offered only for a pending request the user can write", () => {
    expect(canCancelReceivingRequest("pending", false)).toBe(true);
    expect(canCancelReceivingRequest("pending", true)).toBe(false);
  });

  it("is never offered for approved, rejected, revoked or no request", () => {
    for (const stage of ["none", "approved", "rejected", "revoked"] as const) {
      expect(canCancelReceivingRequest(stage, false)).toBe(false);
    }
  });
});

describe("done state", () => {
  it("is done when the route is approved, active and the receiving connection is ready", () => {
    expect(receivingSetupDone({ approved: true, routeActive: true, health: "ready" })).toBe(true);
  });

  it("is not done for a route that is only verified or still verifying", () => {
    expect(receivingSetupDone({ approved: true, routeActive: true, health: "verifying" })).toBe(false);
    expect(receivingSetupDone({ approved: true, routeActive: true, health: "needs_verification" })).toBe(false);
  });

  it("is not done for an inactive route", () => {
    expect(receivingSetupDone({ approved: true, routeActive: false, health: "ready" })).toBe(false);
  });

  it("is not done before approval or without a connection", () => {
    expect(receivingSetupDone({ approved: false, routeActive: true, health: "ready" })).toBe(false);
    expect(receivingSetupDone({ approved: true, routeActive: true, health: null })).toBe(false);
  });
});

function stage(id: OrgDiagnosticStage["id"], status: OrgDiagnosticStage["status"], message?: string): OrgDiagnosticStage {
  return { id, status, checkedAt: "2026-11-08T10:00:00.000Z", ...(message ? { message } : {}) };
}

describe("webhook step", () => {
  const instruction = 'Send an email to the receiving address with the subject "[Amekit Sales and Collect Email Diagnostic] tok". The check finishes when the webhook arrives.';

  it("reports a timeout when the waiting stage failed and the connection needs verification", () => {
    const failed = stage("webhook_observation", "failed");
    expect(webhookTimedOut("needs_verification", failed)).toBe(true);
  });

  it("does not report a timeout while the run is still waiting", () => {
    expect(webhookTimedOut("verifying", stage("webhook_observation", "running", instruction))).toBe(false);
    expect(webhookTimedOut("needs_verification", null)).toBe(false);
  });

  it("finds the webhook observation stage", () => {
    const stages = [stage("receiving_credential", "passed"), stage("webhook_observation", "running", instruction)];
    expect(webhookObservationStage(stages)?.message).toBe(instruction);
    expect(webhookObservationStage([stage("receiving_credential", "passed")])).toBeNull();
  });

  it("shows the stage's own waiting instruction under the webhook step", () => {
    expect(
      waitingWebhookCopy({ health: "verifying", stage: stage("webhook_observation", "running", instruction) }),
    ).toEqual({ message: instruction, key: null });
  });

  it("falls back to the generic waiting line when the stage has no message", () => {
    expect(waitingWebhookCopy({ health: "verifying", stage: stage("webhook_observation", "running") })).toEqual({
      message: null,
      key: "emailOrg.receiving.resend.waitingWebhook",
    });
  });

  it("shows no waiting line when nothing is awaited", () => {
    expect(waitingWebhookCopy({ health: "ready", stage: stage("webhook_observation", "passed") })).toBeNull();
  });
});

describe("entry verification", () => {
  const base = {
    approved: true,
    readOnly: false,
    hasStoredCredentials: true,
    health: "verifying" as const,
    timedOut: false,
    done: false,
  };

  it("runs once for an approved route with stored credentials that is waiting or needs its first run", () => {
    expect(shouldVerifyOnEntry(base)).toBe(true);
    expect(shouldVerifyOnEntry({ ...base, health: "needs_verification" })).toBe(true);
  });

  it("does not run without stored credentials", () => {
    expect(shouldVerifyOnEntry({ ...base, hasStoredCredentials: false })).toBe(false);
  });

  it("does not run for a read-only company, a done route, a timed-out run, or before approval", () => {
    expect(shouldVerifyOnEntry({ ...base, readOnly: true })).toBe(false);
    expect(shouldVerifyOnEntry({ ...base, done: true })).toBe(false);
    expect(shouldVerifyOnEntry({ ...base, timedOut: true, health: "needs_verification" })).toBe(false);
    expect(shouldVerifyOnEntry({ ...base, approved: false })).toBe(false);
  });
});

describe("failure copy", () => {
  it("maps the webhook secret and no-challenge codes to their copy", () => {
    expect(receivingFailureText("WEBHOOK_SECRET_INVALID")).toEqual({ key: "emailOrg.receiving.resend.errSecretInvalid" });
    expect(receivingFailureText("WEBHOOK_NOT_OBSERVED")).toEqual({ key: "emailOrg.receiving.resend.errNotObserved" });
  });

  it("uses the shared copy for other codes and nothing when there is no code", () => {
    expect(receivingFailureText("RECEIVING_CREDENTIAL_MISSING")).toEqual({
      text: "Receiving credentials are required before verification.",
    });
    expect(receivingFailureText("")).toBeNull();
  });
});

describe("credential validation", () => {
  it("asks for the API key first when it is being replaced and blank", () => {
    expect(validateReceivingSecrets({ keyReplace: true, key: "  ", secretReplace: true, secret: "" })).toEqual({
      ok: false,
      messageKey: "emailOrg.receiving.resend.keyRequired",
    });
  });

  it("asks for the signing secret when it is being replaced and blank", () => {
    expect(validateReceivingSecrets({ keyReplace: false, key: "", secretReplace: true, secret: " " })).toEqual({
      ok: false,
      messageKey: "emailOrg.receiving.resend.secretRequired",
    });
  });

  it("accepts kept values without typed input", () => {
    expect(validateReceivingSecrets({ keyReplace: false, key: "", secretReplace: false, secret: "" })).toEqual({ ok: true });
  });
});

describe("receivingSetupStep", () => {
  const base = {
    stage: "none" as const,
    done: false,
    health: "not_configured" as const,
    hasStoredKey: false,
    failureCode: "",
    credentialCheckPassed: false,
  };

  it("asks for the keys first when none are saved", () => {
    expect(receivingSetupStep(base)).toBe("credentials");
  });

  it("checks saved keys before the address request", () => {
    expect(receivingSetupStep({ ...base, health: "needs_verification", hasStoredKey: true })).toBe("verify");
  });

  it("requests an address once the key check has passed", () => {
    expect(
      receivingSetupStep({ ...base, health: "needs_verification", hasStoredKey: true, credentialCheckPassed: true }),
    ).toBe("request");
  });

  it("asks for the keys again when a check rejected them", () => {
    expect(
      receivingSetupStep({ ...base, health: "needs_verification", hasStoredKey: true, failureCode: "AUTH_REJECTED", credentialCheckPassed: true }),
    ).toBe("credentials");
  });

  it("shows the pending request while the address waits for approval", () => {
    expect(receivingSetupStep({ ...base, stage: "pending", health: "needs_verification", hasStoredKey: true, credentialCheckPassed: true })).toBe("pending");
  });

  it("runs the webhook step once the route is approved", () => {
    expect(
      receivingSetupStep({ ...base, stage: "approved", health: "verifying", hasStoredKey: true, credentialCheckPassed: true }),
    ).toBe("webhook");
  });

  it("is done when the approved route is active and the webhook observed", () => {
    expect(receivingSetupStep({ ...base, stage: "approved", done: true, health: "ready", hasStoredKey: true })).toBe("done");
  });

  it("shows a running check before a route exists", () => {
    expect(receivingSetupStep({ ...base, health: "verifying", hasStoredKey: true })).toBe("checking");
  });

  it("returns to the address request after a rejection with the keys still good", () => {
    expect(
      receivingSetupStep({ ...base, stage: "rejected", health: "needs_verification", hasStoredKey: true, credentialCheckPassed: true }),
    ).toBe("request");
  });
});

describe("receivingNeedsCredentials", () => {
  it("is false for saved keys with no failure", () => {
    expect(receivingNeedsCredentials({ hasStoredKey: true, health: "needs_verification", failureCode: "" })).toBe(false);
  });

  it("is true for blocked or expired connections", () => {
    expect(receivingNeedsCredentials({ hasStoredKey: true, health: "blocked", failureCode: "" })).toBe(true);
    expect(receivingNeedsCredentials({ hasStoredKey: true, health: "expired", failureCode: "" })).toBe(true);
  });

  it("is true for a missing connection", () => {
    expect(receivingNeedsCredentials({ hasStoredKey: true, health: null, failureCode: "" })).toBe(true);
  });
});

describe("receivingCredentialCheckPassed and receivingProgressIndex", () => {
  it("reads the key-check stage only", () => {
    expect(receivingCredentialCheckPassed([{ id: "receiving_credential", status: "passed" }])).toBe(true);
    expect(receivingCredentialCheckPassed([{ id: "receiving_credential", status: "failed" }])).toBe(false);
    expect(receivingCredentialCheckPassed([{ id: "webhook_observation", status: "passed" }])).toBe(false);
  });

  it("maps each step to its progress position", () => {
    expect(receivingProgressIndex("credentials")).toBe(0);
    expect(receivingProgressIndex("verify")).toBe(0);
    expect(receivingProgressIndex("request")).toBe(1);
    expect(receivingProgressIndex("pending")).toBe(1);
    expect(receivingProgressIndex("webhook")).toBe(2);
    expect(receivingProgressIndex("done")).toBe(3);
  });
});

