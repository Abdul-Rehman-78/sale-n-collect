import { describe, expect, it } from "vitest";

import {
  codeAutoSubmitDecision,
  deliveryBlockMode,
  deliveryBlockVisible,
  deliveryStageMessage,
  deliveryStageWaiting,
  inboxToPersist,
  newInboxProblem,
  wrongInboxChangeAllowed,
} from "./delivery-flow";

type Stage = { id: string; status: "passed" | "failed" | "running" | "pending"; checkedAt: string; message?: string };

function route(connectionKey: string, health: string, stages: Stage[]) {
  return {
    connectionKey,
    health: health as never,
    diagnosticStages: stages,
  };
}

const WAITING: Stage[] = [
  { id: "gmail_scope", status: "passed", checkedAt: "2026-11-08T10:00:00Z" },
  { id: "delivery_confirmation", status: "running", checkedAt: "2026-11-08T10:01:00Z" },
];

describe("deliveryStageWaiting", () => {
  it("is true for outlook, resend and smtp send when the run is verifying at the delivery stage", () => {
    for (const key of ["outlook_send", "resend_send", "smtp_send"]) {
      expect(deliveryStageWaiting(route(key, "verifying", WAITING)), key).toBe(true);
    }
  });

  it("is false when the delivery stage is only pending (not reached yet)", () => {
    const stages: Stage[] = [{ id: "delivery_confirmation", status: "pending", checkedAt: "2026-11-08T10:00:00Z" }];
    expect(deliveryStageWaiting(route("gmail_send", "verifying", stages))).toBe(false);
  });

  it("is false once the run has expired or the route is no longer verifying", () => {
    expect(deliveryStageWaiting(route("gmail_send", "needs_verification", WAITING))).toBe(false);
    const expired: Stage[] = [{ id: "delivery_confirmation", status: "failed", checkedAt: "2026-11-08T10:00:00Z" }];
    expect(deliveryStageWaiting(route("gmail_send", "verifying", expired))).toBe(false);
  });

  it("is false for routes without a delivery step and for no route", () => {
    expect(deliveryStageWaiting(route("resend_receiving", "verifying", WAITING))).toBe(false);
    expect(deliveryStageWaiting(null)).toBe(false);
  });
});

describe("deliveryStageMessage", () => {
  it("returns the trimmed delivery stage message when the loader sends one", () => {
    const stages: Stage[] = [{ id: "delivery_confirmation", status: "running", checkedAt: "x", message: "  Incorrect code. 4 attempts left.  " }];
    expect(deliveryStageMessage({ diagnosticStages: stages })).toBe("Incorrect code. 4 attempts left.");
  });

  it("returns null when there is no message", () => {
    const stages: Stage[] = [{ id: "delivery_confirmation", status: "running", checkedAt: "x" }];
    expect(deliveryStageMessage({ diagnosticStages: stages })).toBeNull();
    expect(deliveryStageMessage(null)).toBeNull();
  });
});

describe("deliveryBlockMode", () => {
  it("is draft when nothing is waiting", () => {
    expect(deliveryBlockMode({ waiting: false, savedInbox: "ops@acme.pk", inboxEditing: false })).toBe("draft");
  });

  it("is enterInbox when waiting with no saved inbox, whatever the editing flag", () => {
    expect(deliveryBlockMode({ waiting: true, savedInbox: "", inboxEditing: false })).toBe("enterInbox");
    expect(deliveryBlockMode({ waiting: true, savedInbox: "  ", inboxEditing: true })).toBe("enterInbox");
  });

  it("is check when waiting with a saved inbox, and change after Wrong inbox", () => {
    expect(deliveryBlockMode({ waiting: true, savedInbox: "ops@acme.pk", inboxEditing: false })).toBe("check");
    expect(deliveryBlockMode({ waiting: true, savedInbox: "ops@acme.pk", inboxEditing: true })).toBe("change");
  });
});

describe("deliveryBlockVisible", () => {
  it("shows the block for outlook and resend send once a route exists", () => {
    expect(deliveryBlockVisible(route("outlook_send", "needs_verification", []))).toBe(true);
    expect(deliveryBlockVisible(route("resend_send", "needs_verification", []))).toBe(true);
  });

  it("never shows the delivery block for gmail send, which has no code step", () => {
    expect(deliveryBlockVisible(route("gmail_send", "ready", []))).toBe(false);
    expect(deliveryBlockVisible(route("gmail_send", "verifying", WAITING))).toBe(false);
  });

  it("hides the block with no route, for an unconfigured route, and for unsupported keys", () => {
    expect(deliveryBlockVisible(null)).toBe(false);
    expect(deliveryBlockVisible(route("resend_send", "not_configured", []))).toBe(false);
    expect(deliveryBlockVisible(route("resend_receiving", "needs_verification", []))).toBe(false);
  });
});

describe("wrongInboxChangeAllowed", () => {
  it("is shown for custom SMTP, including the Outlook and Hostinger tabs saved under smtp_send", () => {
    expect(wrongInboxChangeAllowed("smtp_send")).toBe(true);
  });

  it("stays hidden for a legacy outlook_send row", () => {
    expect(wrongInboxChangeAllowed("outlook_send")).toBe(false);
    expect(wrongInboxChangeAllowed("platform_resend_send")).toBe(false);
  });

  it("is shown for Resend and Gmail send", () => {
    expect(wrongInboxChangeAllowed("resend_send")).toBe(true);
    expect(wrongInboxChangeAllowed("gmail_send")).toBe(true);
  });
});

describe("newInboxProblem", () => {
  it("refuses a new public mail address", () => {
    expect(newInboxProblem("someone@gmail.com", "ops@acme.pk")).toBe("emailOrg.delivery.publicDomain");
  });

  it("keeps the current inbox valid even when it is a public address (Gmail send)", () => {
    expect(newInboxProblem("Owner@Gmail.com", "owner@gmail.com")).toBeNull();
  });

  it("accepts a new custom-domain address", () => {
    expect(newInboxProblem("ops@acme.pk", "owner@gmail.com")).toBeNull();
  });

  it("requires an address and a valid format", () => {
    expect(newInboxProblem("   ", "ops@acme.pk")).toBe("emailOrg.delivery.required");
    expect(newInboxProblem("not-an-email", "")).toBe("emailOrg.delivery.invalid");
  });
});

describe("inboxToPersist", () => {
  it("returns nothing when the inbox did not change, so the stored inbox is kept", () => {
    expect(inboxToPersist("Ops@Acme.pk ", "ops@acme.pk")).toBeUndefined();
    expect(inboxToPersist("", "ops@acme.pk")).toBeUndefined();
  });

  it("returns the normalized inbox when it changed or none is saved yet", () => {
    expect(inboxToPersist(" New@Acme.pk ", "ops@acme.pk")).toBe("new@acme.pk");
    expect(inboxToPersist("ops@acme.pk", "")).toBe("ops@acme.pk");
  });
});

describe("codeAutoSubmitDecision", () => {
  const base = { autoSubmit: true, mode: "check" as const, busy: false, code: "123456", lastSubmitted: "" };

  it("submits a resend six-digit code while waiting in check mode", () => {
    expect(codeAutoSubmitDecision(base)).toBe(true);
  });

  it("does not submit before six digits", () => {
    expect(codeAutoSubmitDecision({ ...base, code: "12345" })).toBe(false);
  });

  it("does not submit for routes that keep the Confirm button", () => {
    expect(codeAutoSubmitDecision({ ...base, autoSubmit: false })).toBe(false);
  });

  it("does not submit outside check mode, while busy, or for a code already submitted", () => {
    expect(codeAutoSubmitDecision({ ...base, mode: "change" })).toBe(false);
    expect(codeAutoSubmitDecision({ ...base, busy: true })).toBe(false);
    expect(codeAutoSubmitDecision({ ...base, lastSubmitted: "123456" })).toBe(false);
  });
});
