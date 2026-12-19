import { describe, expect, it } from "vitest";

import { healthToneFor } from "@/components/email-center/ui";

import {
  ADDABLE_SEND_KEYS,
  activateBlockReasonKey,
  addableSendRoutes,
  healthStateForLabel,
  inboundRulesDirty,
  joinSubline,
  outreachEventsModel,
  pauseReasonError,
  PAUSE_REASON_MAX,
  readinessNeedsSetup,
  receiveSwitchModel,
  routeActionFlags,
  sendRouteRows,
  sendSwitchModel,
  withoutDisconnectedGmail,
  type HealthLabel,
} from "./view-model";

const ALL_LABELS: HealthLabel[] = [
  "ready",
  "action_needed",
  "verifying",
  "pending_approval",
  "not_enabled",
  "degraded",
  "blocked",
  "expired",
];

describe("health state for labels", () => {
  it("maps every label to a status tone that is not the neutral fallback", () => {
    for (const label of ALL_LABELS) {
      expect(healthToneFor(healthStateForLabel(label)), label).not.toBe("neutral");
    }
  });

  it("maps action needed to the warning tone and not enabled to the not-enabled tone", () => {
    expect(healthToneFor(healthStateForLabel("action_needed"))).toBe("warning");
    expect(healthToneFor(healthStateForLabel("not_enabled"))).toBe("not_enabled");
  });
});

describe("send route rows", () => {
  it("always shows the managed route and company routes once they exist, in route order", () => {
    expect(sendRouteRows([])).toEqual(["managed_send"]);
    expect(sendRouteRows([{ connectionKey: "smtp_send", health: "ready" }, { connectionKey: "resend_send", health: "ready" }])).toEqual([
      "managed_send",
      "resend_send",
      "smtp_send",
    ]);
  });

  it("offers as addable only the company send routes that have no row yet", () => {
    expect(addableSendRoutes([])).toEqual([...ADDABLE_SEND_KEYS]);
    expect(addableSendRoutes([{ connectionKey: "gmail_send" }])).toEqual(["resend_send", "smtp_send"]);
  });

  it("never offers Outlook as a separate addable send route (it is an SMTP preset)", () => {
    expect(ADDABLE_SEND_KEYS).not.toContain("outlook_send");
    expect(addableSendRoutes([])).not.toContain("outlook_send");
  });

  it("keeps an existing outlook_send row visible, so it can be read, verified and disconnected", () => {
    expect(sendRouteRows([{ connectionKey: "outlook_send", health: "ready" }])).toEqual(["managed_send", "outlook_send"]);
    expect(routeActionFlags("outlook_send")).toEqual({ canDisconnect: true, canRemove: false });
  });

  it("drops any send row once it is cleared to not_configured, but keeps the managed route and ready rows", () => {
    const cleared = withoutDisconnectedGmail([
      { connectionKey: "resend_send", health: "not_configured" as const },
      { connectionKey: "smtp_send", health: "not_configured" as const },
      { connectionKey: "managed_send", health: "not_configured" as const },
      { connectionKey: "smtp_send", health: "needs_verification" as const },
      { connectionKey: "imap_mailbox:box1", health: "not_configured" as const },
    ]);
    expect(cleared.map((route) => route.connectionKey)).toEqual(["managed_send", "smtp_send", "imap_mailbox:box1"]);
    expect(cleared.find((route) => route.connectionKey === "smtp_send")?.health).toBe("needs_verification");
  });

  it("drops an Outlook row once it is removed or never finished (not_configured)", () => {
    const removed = withoutDisconnectedGmail([{ connectionKey: "outlook_send", health: "not_configured" as const }]);
    expect(sendRouteRows(removed)).toEqual(["managed_send"]);
    const unverified = withoutDisconnectedGmail([{ connectionKey: "outlook_send", health: "needs_verification" as const }]);
    expect(sendRouteRows(unverified)).toEqual(["managed_send", "outlook_send"]);
  });
});

describe("active send route switch", () => {
  const base = { managedAvailable: true, readOnly: false };

  it("pauses an active company route and names the switch Disable as active send route", () => {
    const model = sendSwitchModel({ ...base, key: "resend_send", route: { health: "ready" }, isActive: true });
    expect(model).toMatchObject({ checked: true, disabled: false, action: "pause", ariaKey: "emailOrg.switch.disableActive" });
  });

  it("activates a verified inactive route", () => {
    const model = sendSwitchModel({ ...base, key: "smtp_send", route: { health: "ready" }, isActive: false });
    expect(model).toMatchObject({ checked: false, disabled: false, action: "activate", ariaKey: "emailOrg.switch.setActive" });
  });

  it("keeps an unverified inactive route disabled with the verify reason", () => {
    const model = sendSwitchModel({ ...base, key: "smtp_send", route: { health: "needs_verification" }, isActive: false });
    expect(model).toMatchObject({ disabled: true, action: "none", reasonKey: "emailOrg.switch.verifyFirst" });
  });

  it("never pauses the managed fallback route", () => {
    const model = sendSwitchModel({ ...base, key: "managed_send", route: null, isActive: true });
    expect(model).toMatchObject({ checked: true, disabled: true, action: "none", reasonKey: null });
  });

  it("activates the managed route when the platform route is available", () => {
    expect(sendSwitchModel({ ...base, key: "managed_send", route: null, isActive: false }).action).toBe("activate");
    expect(
      sendSwitchModel({ ...base, managedAvailable: false, key: "managed_send", route: null, isActive: false }),
    ).toMatchObject({ disabled: true, reasonKey: "emailOrg.sending.managed.unavailable" });
  });

  it("is read-only with the managed reason in superadmin_managed mode", () => {
    const model = sendSwitchModel({ ...base, readOnly: true, key: "resend_send", route: { health: "ready" }, isActive: true });
    expect(model).toMatchObject({ disabled: true, action: "none", reasonKey: "emailOrg.switch.managed" });
  });
});

describe("receive switch", () => {
  it("pauses an active mailbox", () => {
    expect(receiveSwitchModel({ route: { active: true, health: "ready" }, readOnly: false })).toMatchObject({
      checked: true,
      disabled: false,
      action: "pause",
      ariaKey: "emailOrg.switch.disableReceive",
    });
  });

  it("lets a ready paused mailbox be turned back on, regardless of the send route", () => {
    expect(receiveSwitchModel({ route: { active: false, health: "ready" }, readOnly: false })).toMatchObject({
      checked: false,
      disabled: false,
      action: "activate",
    });
  });

  it("asks for verification first when the mailbox is not ready", () => {
    expect(receiveSwitchModel({ route: { active: false, health: "needs_verification" }, readOnly: false }).reasonKey).toBe(
      "emailOrg.switch.verifyFirst",
    );
  });
});

describe("activation reason", () => {
  it("asks for a save with no route, and a verify when the route is not ready", () => {
    expect(activateBlockReasonKey(null)).toBe("emailOrg.route.activateNeedsSave");
    expect(activateBlockReasonKey({ health: "needs_verification" })).toBe("emailOrg.route.activateNeedsVerify");
    expect(activateBlockReasonKey({ health: "ready" })).toBeNull();
  });
});

describe("Outreach delivery events card", () => {
  it("is shown and editable when Resend sending is ready", () => {
    expect(outreachEventsModel({ resendSendReady: true, hasSecret: false, readOnly: false })).toEqual({
      visible: true,
      editable: true,
      reasonKey: null,
    });
  });

  it("stays visible while a secret is stored, so it can still be removed", () => {
    expect(outreachEventsModel({ resendSendReady: false, hasSecret: true, readOnly: false }).visible).toBe(true);
  });

  it("is hidden when Resend sending is not ready and no secret is stored", () => {
    expect(outreachEventsModel({ resendSendReady: false, hasSecret: false, readOnly: false }).visible).toBe(false);
  });

  it("is visible but not editable in superadmin_managed mode", () => {
    expect(outreachEventsModel({ resendSendReady: true, hasSecret: true, readOnly: true })).toEqual({
      visible: true,
      editable: false,
      reasonKey: "emailOrg.switch.managed",
    });
  });
});

describe("inbound rules dirty state", () => {
  const saved = { syncLookbackMinutes: 1440, syncKeywords: ["invoice", "quote"] };

  it("is clean when nothing changed", () => {
    expect(inboundRulesDirty(saved, { ...saved, syncKeywords: [...saved.syncKeywords] })).toBe(false);
  });

  it("is dirty when the lookback changes", () => {
    expect(inboundRulesDirty(saved, { ...saved, syncLookbackMinutes: 60 })).toBe(true);
  });

  it("is dirty when a keyword is added or removed", () => {
    expect(inboundRulesDirty(saved, { ...saved, syncKeywords: ["invoice"] })).toBe(true);
    expect(inboundRulesDirty(saved, { ...saved, syncKeywords: ["invoice", "quote", "po"] })).toBe(true);
  });

  it("is dirty when the keywords are reordered, since the saved order is kept", () => {
    expect(inboundRulesDirty(saved, { ...saved, syncKeywords: ["quote", "invoice"] })).toBe(true);
  });
});

describe("pause reason", () => {
  it("requires a non-blank reason of at most 200 characters", () => {
    expect(pauseReasonError("")).toBe("emailOrg.pause.reasonRequired");
    expect(pauseReasonError("   ")).toBe("emailOrg.pause.reasonRequired");
    expect(pauseReasonError("Mailbox password changed")).toBeNull();
    expect(pauseReasonError("x".repeat(PAUSE_REASON_MAX))).toBeNull();
    expect(pauseReasonError("x".repeat(PAUSE_REASON_MAX + 1))).toBe("emailOrg.pause.reasonTooLong");
  });
});

describe("layout helpers", () => {
  it("joins only the parts that have text", () => {
    expect(joinSubline(["ops@example.com", "", null, undefined, "08 Nov, 09:30"])).toBe("ops@example.com · 08 Nov, 09:30");
    expect(joinSubline([])).toBe("");
  });

  it("offers Set up for every readiness label except ready", () => {
    expect(readinessNeedsSetup("ready")).toBe(false);
    expect(readinessNeedsSetup("not_enabled")).toBe(true);
    expect(readinessNeedsSetup("action_needed")).toBe(true);
  });
});

describe("SMTP send mailbox rows", () => {
  const BOX_A = "11111111-2222-4333-8444-555555555555";
  const BOX_B = "66666666-7777-4888-8999-aaaaaaaaaaaa";

  it("lists every configured SMTP mailbox as its own row, and leaves out removed ones", () => {
    expect(
      sendRouteRows([
        { connectionKey: "resend_send", health: "ready" },
        { connectionKey: `smtp_send:${BOX_A}`, health: "ready" },
        { connectionKey: `smtp_send:${BOX_B}`, health: "needs_verification" },
        { connectionKey: "smtp_send:99999999-2222-4333-8444-555555555555", health: "not_configured" },
      ]),
    ).toEqual(["managed_send", "resend_send", `smtp_send:${BOX_A}`, `smtp_send:${BOX_B}`]);
  });
});
