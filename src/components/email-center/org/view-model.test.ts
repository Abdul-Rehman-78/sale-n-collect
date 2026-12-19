import { describe, expect, it } from "vitest";
import { EMAIL_FAILURE_MESSAGES } from "@/lib/email-center/copy";
import {
  reusableSmtpLogin,
  smtpLogins,
  activityStatusKey,
  allowanceModeKeys,
  allowanceNoticeKey,
  autoReplyLock,
  cooldownRemaining,
  deliveryCodeAutoSubmits,
  deliveryConfirmationNeeded,
  deliveryInboxRule,
  diagnosticStageViews,
  effectiveActiveSendKey,
  failureMessageFor,
  freshnessFor,
  healthLabelFor,
  invalidEmailsIn,
  isRetryEligible,
  deriveReceivingLabel,
  isReceiveLive,
  keywordHelp,
  lookbackChangeLocked,
  lanePercent,
  managedFlags,
  needsReplaceConfirm,
  needsRepair,
  routeActionFlags,
  normalizeEmailList,
  readinessStrip,
  readyInboundChannels,
  resendReceivingStage,
  resendSendWebhookUrl,
  resendInboundWebhookUrl,
  showDiagnostics,
  type OrgAllowanceLaneView,
  type OrgInboundRouteView,
  type OrgRouteView,
  type ReadinessInput,
  DELIVERY_CODE_COOLDOWN_SECONDS,
  FRESHNESS_LIVE_MS,
  deriveFlowReadiness,
  formatActivityTime,
  readinessInputFromView,
  stageTitleKey,
  supportsDeliveryConfirmation,
  type OrgEmailView,
} from "./view-model";

function route(overrides: Partial<OrgRouteView> & Pick<OrgRouteView, "connectionKey">): OrgRouteView {
  return {
    health: "not_configured",
    active: false,
    capabilities: ["send"],
    redactedIdentity: "",
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    failureCode: "",
    diagnosticStages: [],
    deliveryCodeExpiresAt: null,
    lastVerifiedAt: null,
    updatedAt: "2026-11-07T10:00:00.000Z",
    ...overrides,
  };
}

function inbound(overrides: Partial<OrgInboundRouteView>): OrgInboundRouteView {
  return {
    id: "r1",
    address: "inbox@example.com",
    channel: "resend_org",
    active: false,
    requestStatus: "pending",
    requestedAt: "2026-11-07T10:00:00.000Z",
    reviewReason: "",
    ...overrides,
  };
}

const EMPTY_READINESS: ReadinessInput = {
  activeSend: null,
  managedAvailable: false,
  receivingRoutes: [],
  inboundRoutes: [],
  resendReceivingHealth: null,
  quotaConfigurationRequired: false,
};

function labelOf(items: ReturnType<typeof readinessStrip>, id: string) {
  return items.find((item) => item.id === id)?.label;
}

describe("healthLabelFor", () => {
  it("maps stored health onto the user-facing label set", () => {
    expect(healthLabelFor("not_configured")).toBe("not_enabled");
    expect(healthLabelFor("needs_verification")).toBe("action_needed");
    expect(healthLabelFor("verifying")).toBe("verifying");
    expect(healthLabelFor("ready")).toBe("ready");
    expect(healthLabelFor("pending_approval")).toBe("pending_approval");
    expect(healthLabelFor("degraded")).toBe("degraded");
    expect(healthLabelFor("blocked")).toBe("blocked");
    expect(healthLabelFor("expired")).toBe("expired");
  });
});

describe("readinessStrip", () => {
  it("reports four items in order, each with an anchor for its Set up action", () => {
    const items = readinessStrip(EMPTY_READINESS);
    expect(items.map((item) => item.id)).toEqual(["sending", "receiving", "inboundRouting", "automation"]);
    expect(items.every((item) => item.anchor.startsWith("email-"))).toBe(true);
  });

  it("uses the managed platform route as ready sending when no company route is active", () => {
    const items = readinessStrip({ ...EMPTY_READINESS, managedAvailable: true });
    expect(labelOf(items, "sending")).toBe("ready");
    expect(labelOf(items, "automation")).toBe("ready");
  });

  it("reports sending not enabled when neither a company route nor the platform route is available", () => {
    const items = readinessStrip(EMPTY_READINESS);
    expect(labelOf(items, "sending")).toBe("not_enabled");
    expect(labelOf(items, "automation")).toBe("not_enabled");
  });

  it("takes the health of the active company route over the managed fallback", () => {
    const items = readinessStrip({
      ...EMPTY_READINESS,
      managedAvailable: true,
      activeSend: { connectionKey: "resend_send", active: true, health: "blocked" },
    });
    expect(labelOf(items, "sending")).toBe("blocked");
  });

  it("prefers ready over worse receiving rows and surfaces the worst otherwise", () => {
    const withReady = readinessStrip({
      ...EMPTY_READINESS,
      receivingRoutes: [{ health: "ready", active: true }, { health: "blocked", active: false }],
    });
    expect(labelOf(withReady, "receiving")).toBe("ready");

    const paused = readinessStrip({
      ...EMPTY_READINESS,
      receivingRoutes: [{ health: "ready", active: false }],
    });
    expect(labelOf(paused, "receiving")).toBe("action_needed");

    const worst = readinessStrip({
      ...EMPTY_READINESS,
      receivingRoutes: [{ health: "verifying", active: false }, { health: "expired", active: false }],
    });
    expect(labelOf(worst, "receiving")).toBe("expired");
  });

  it("derives inbound routing from the Resend Receiving request state", () => {
    const pending = readinessStrip({
      ...EMPTY_READINESS,
      inboundRoutes: [{ requestStatus: "pending", active: false }],
    });
    expect(labelOf(pending, "inboundRouting")).toBe("pending_approval");

    const approvedNoWebhook = readinessStrip({
      ...EMPTY_READINESS,
      inboundRoutes: [{ requestStatus: "approved", active: true }],
      resendReceivingHealth: "needs_verification",
    });
    expect(labelOf(approvedNoWebhook, "inboundRouting")).toBe("action_needed");

    const approvedReady = readinessStrip({
      ...EMPTY_READINESS,
      inboundRoutes: [{ requestStatus: "approved", active: true }],
      resendReceivingHealth: "ready",
    });
    expect(labelOf(approvedReady, "inboundRouting")).toBe("ready");

    const revoked = readinessStrip({
      ...EMPTY_READINESS,
      inboundRoutes: [{ requestStatus: "revoked", active: false }],
    });
    expect(labelOf(revoked, "inboundRouting")).toBe("blocked");
  });

  it("marks automation as action needed when sending works but the policy is unconfirmed", () => {
    const items = readinessStrip({
      ...EMPTY_READINESS,
      managedAvailable: true,
      quotaConfigurationRequired: true,
    });
    expect(labelOf(items, "automation")).toBe("action_needed");
  });
});

describe("allowance labels", () => {
  it("returns mode label keys for Off, Observe and Enforce", () => {
    expect(allowanceModeKeys("off").label).toBe("emailOrg.allowance.mode.off");
    expect(allowanceModeKeys("observe").label).toBe("emailOrg.allowance.mode.observe");
    expect(allowanceModeKeys("enforce").label).toBe("emailOrg.allowance.mode.enforce");
  });

  it("returns warning copy at 80%, 90%, the limit and for unreadable usage only", () => {
    expect(allowanceNoticeKey("warning80")).toBe("emailOrg.allowance.warning80");
    expect(allowanceNoticeKey("warning90")).toBe("emailOrg.allowance.warning90");
    expect(allowanceNoticeKey("blocked")).toBe("emailOrg.allowance.blocked");
    expect(allowanceNoticeKey("unknown")).toBe("emailOrg.allowance.unknown");
    expect(allowanceNoticeKey("ok")).toBeNull();
  });

  it("computes the share used including reservations and caps it at 100", () => {
    const lane: OrgAllowanceLaneView = {
      lane: "manual",
      limit: 50,
      unlimited: false,
      used: 30,
      reserved: 5,
      remaining: 15,
      warning: "ok",
    };
    expect(lanePercent(lane)).toBe(70);
    expect(lanePercent({ ...lane, used: 60, reserved: 0 })).toBe(100);
    expect(lanePercent({ ...lane, limit: null, unlimited: true })).toBeNull();
  });
});

describe("freshnessFor", () => {
  const now = Date.parse("2026-11-07T12:00:00.000Z");

  it("labels observations live under 5 minutes, recent under 15 and stale otherwise", () => {
    expect(freshnessFor("2026-11-07T11:58:00.000Z", now)).toBe("live");
    expect(freshnessFor("2026-11-07T11:50:00.000Z", now)).toBe("recent");
    expect(freshnessFor("2026-11-07T11:00:00.000Z", now)).toBe("stale");
    expect(FRESHNESS_LIVE_MS).toBe(300_000);
  });

  it("reports never when nothing was observed or the timestamp is unreadable", () => {
    expect(freshnessFor(null, now)).toBe("never");
    expect(freshnessFor("not a date", now)).toBe("never");
  });
});

describe("keywordHelp", () => {
  it("locks keyword rules until an inbound channel is ready", () => {
    const help = keywordHelp([]);
    expect(help.locked).toBe(true);
    expect(help.helpKey).toBe("emailOrg.keywords.helpLocked");
  });

  it("names exactly the ready channels the keywords apply to", () => {
    const channels = readyInboundChannels({
      gmailReady: true,
      imapReady: false,
      resendOrgReady: true,
      resendSharedReady: false,
    });
    const help = keywordHelp(channels);
    expect(help.locked).toBe(false);
    expect(help.channels).toEqual(["gmail", "resend_org"]);
  });
});

describe("autoReplyLock", () => {
  const ready = { managedBySuperadmin: false, sendReady: true, receiveReady: true, fromVerified: true };

  it("unlocks only when send, receive and the verified From identity are all ready", () => {
    expect(autoReplyLock(ready)).toEqual({ locked: false, reason: null, reasonKey: null });
  });

  it("shows the first missing requirement as the locked reason", () => {
    expect(autoReplyLock({ ...ready, sendReady: false })).toMatchObject({ locked: true, reason: "send" });
    expect(autoReplyLock({ ...ready, receiveReady: false })).toMatchObject({ locked: true, reason: "receive" });
    expect(autoReplyLock({ ...ready, fromVerified: false })).toMatchObject({ locked: true, reason: "from" });
  });

  it("reports Superadmin management ahead of every other reason", () => {
    const lock = autoReplyLock({ ...ready, managedBySuperadmin: true, sendReady: false });
    expect(lock.reason).toBe("superadmin");
    expect(lock.reasonKey).toBe("emailOrg.autoReply.lockedSuperadmin");
  });
});

describe("managedFlags", () => {
  it("makes every setup control read-only in superadmin_managed mode and keeps keywords and test send", () => {
    const flags = managedFlags({ managementMode: "superadmin_managed", canWrite: true, canSend: true });
    expect(flags.setupReadOnly).toBe(true);
    expect(flags.managedBadge).toBe(true);
    expect(flags.keywordsEditable).toBe(true);
    expect(flags.testSendAvailable).toBe(true);
    expect(flags.autoReplyManagedBySuperadmin).toBe(true);
  });

  it("is editable for admins in admin_managed mode and read-only without settings permission", () => {
    expect(managedFlags({ managementMode: "admin_managed", canWrite: true, canSend: true }).setupReadOnly).toBe(false);
    const viewer = managedFlags({ managementMode: "admin_managed", canWrite: false, canSend: false });
    expect(viewer.setupReadOnly).toBe(true);
    expect(viewer.keywordsEditable).toBe(false);
    expect(viewer.testSendAvailable).toBe(false);
  });
});

describe("routes", () => {
  it("prefers the single active company send route and falls back to managed", () => {
    const routes = [route({ connectionKey: "resend_send", active: true, health: "ready" })];
    expect(effectiveActiveSendKey(routes, true)).toBe("resend_send");
    expect(effectiveActiveSendKey([], true)).toBe("managed_send");
    expect(effectiveActiveSendKey([], false)).toBe("");
  });

  it("requires confirmation only when replacing a different active route", () => {
    expect(needsReplaceConfirm("resend_send", "smtp_send")).toBe(true);
    expect(needsReplaceConfirm("resend_send", "resend_send")).toBe(false);
    expect(needsReplaceConfirm("", "smtp_send")).toBe(false);
  });

  it("requires delivery confirmation for Resend, SMTP and Outlook send, not Gmail (OAuth is ready on connect)", () => {
    expect(
      deliveryConfirmationNeeded({ connectionKey: "smtp_send", failureCode: "DELIVERY_CONFIRMATION_PENDING" }),
    ).toBe(true);
    expect(
      deliveryConfirmationNeeded({ connectionKey: "gmail_send", failureCode: "DELIVERY_CONFIRMATION_PENDING" }),
    ).toBe(false);
    expect(
      deliveryConfirmationNeeded({ connectionKey: "outlook_send", failureCode: "DELIVERY_CONFIRMATION_REJECTED" }),
    ).toBe(true);
    expect(deliveryConfirmationNeeded({ connectionKey: "resend_send", failureCode: "" })).toBe(false);
    expect(deliveryConfirmationNeeded({ connectionKey: "gmail_mailbox", failureCode: "DELIVERY_CONFIRMATION_PENDING" })).toBe(false);
  });

  it("auto-submits the delivery code for Resend only", () => {
    expect(deliveryCodeAutoSubmits("resend_send")).toBe(true);
    expect(deliveryCodeAutoSubmits("smtp_send")).toBe(false);
    expect(deliveryCodeAutoSubmits("gmail_send")).toBe(false);
    expect(deliveryCodeAutoSubmits("outlook_send")).toBe(false);
  });

  it("applies the provider delivery rules to platform send routes", () => {
    expect(supportsDeliveryConfirmation("platform_resend_send")).toBe(true);
    expect(supportsDeliveryConfirmation("platform_smtp_send")).toBe(true);
    expect(supportsDeliveryConfirmation("platform_resend_receiving")).toBe(false);
    expect(deliveryCodeAutoSubmits("platform_resend_send")).toBe(true);
    expect(deliveryCodeAutoSubmits("platform_smtp_send")).toBe(false);
  });

  it("offers disconnect for credential routes and remove for IMAP mailboxes", () => {
    expect(routeActionFlags("resend_send")).toEqual({ canDisconnect: true, canRemove: false });
    expect(routeActionFlags("outlook_send")).toEqual({ canDisconnect: true, canRemove: false });
    expect(routeActionFlags("resend_receiving")).toEqual({ canDisconnect: true, canRemove: false });
    expect(routeActionFlags("imap_mailbox:abc")).toEqual({ canDisconnect: false, canRemove: true });
    expect(routeActionFlags("managed_send")).toEqual({ canDisconnect: false, canRemove: false });
  });

  it("shows diagnostics for a route with stages or a blocked or unverified health", () => {
    expect(showDiagnostics({ health: "verifying", diagnosticStages: [] })).toBe(false);
    expect(showDiagnostics({ health: "verifying", diagnosticStages: [{ id: "credentials", status: "passed", checkedAt: "" }] })).toBe(true);
    expect(showDiagnostics({ health: "blocked", diagnosticStages: [] })).toBe(true);
    expect(showDiagnostics({ health: "needs_verification", diagnosticStages: [] })).toBe(true);
    expect(showDiagnostics({ health: "expired", diagnosticStages: [] })).toBe(false);
  });

  it("repairs only blocked and needs-verification routes", () => {
    expect(needsRepair("blocked")).toBe(true);
    expect(needsRepair("needs_verification")).toBe(true);
    expect(needsRepair("degraded")).toBe(false);
    expect(needsRepair("expired")).toBe(false);
  });

  it("maps diagnostic stages to views with a null time or message when absent", () => {
    const [first, second] = diagnosticStageViews([
      { id: "smtp_auth", status: "failed", checkedAt: "2026-11-08T10:00:00.000Z", message: "  Login refused.  " },
      { id: "delivery_confirmation", status: "pending", checkedAt: "" },
    ]);
    expect(first).toMatchObject({ id: "smtp_auth", status: "failed", checkedAt: "2026-11-08T10:00:00.000Z", message: "Login refused." });
    expect(first?.titleKey).toBe("emailOrg.diagnostics.stage.generic");
    expect(second).toMatchObject({ checkedAt: null, message: null, statusKey: "emailOrg.diagnostics.pending" });
  });

  it("uses plain-word titles for known stages and a generic title for unknown ones", () => {
    expect(stageTitleKey("test_send")).toBe("emailOrg.diagnostics.stage.testSend");
    expect(stageTitleKey("something_new")).toBe("emailOrg.diagnostics.stage.generic");
  });

  it("builds the Resend Receiving request state from the newest live request", () => {
    expect(resendReceivingStage([]).stage).toBe("none");
    expect(resendReceivingStage([inbound({ requestStatus: "rejected" })]).stage).toBe("rejected");
    const live = resendReceivingStage([
      inbound({ id: "old", requestStatus: "revoked" }),
      inbound({ id: "live", requestStatus: "pending" }),
    ]);
    expect(live.stage).toBe("pending");
    expect(live.route?.id).toBe("live");
  });

  it("builds the webhook URLs from the origin and tenant without a trailing slash", () => {
    expect(resendInboundWebhookUrl("https://erp.example.com/", "t_1")).toBe(
      "https://erp.example.com/api/webhooks/resend-inbound/t_1",
    );
    expect(resendSendWebhookUrl("https://erp.example.com", "t_1")).toBe(
      "https://erp.example.com/api/webhooks/resend-send/t_1",
    );
  });
});

describe("delivery confirmation", () => {
  it("enforces the custom-domain rule for the delivery inbox", () => {
    expect(deliveryInboxRule("")).toEqual({ ok: false, reasonKey: "emailOrg.delivery.required" });
    expect(deliveryInboxRule("not-an-email")).toEqual({ ok: false, reasonKey: "emailOrg.delivery.invalid" });
    expect(deliveryInboxRule("someone@gmail.com")).toEqual({ ok: false, reasonKey: "emailOrg.delivery.publicDomain" });
    expect(deliveryInboxRule("ops@acme.pk")).toEqual({ ok: true });
  });

  it("counts the 30-second resend cooldown down and stops at zero", () => {
    const sentAt = Date.parse("2026-11-07T12:00:00.000Z");
    expect(cooldownRemaining(null, sentAt)).toBe(0);
    expect(cooldownRemaining(sentAt, sentAt + 10_000)).toBe(DELIVERY_CODE_COOLDOWN_SECONDS - 10);
    expect(cooldownRemaining(sentAt, sentAt + 60_000)).toBe(0);
  });
});

describe("failure copy", () => {
  it("renders known codes through EMAIL_FAILURE_MESSAGES", () => {
    expect(failureMessageFor("AUTH_EXPIRED")).toBe(EMAIL_FAILURE_MESSAGES.AUTH_EXPIRED);
  });

  it("falls back to generic copy for unknown codes and never echoes raw provider text", () => {
    const message = failureMessageFor("RAW_PROVIDER_TEXT: 550 mailbox full");
    expect(message).toBe("Something went wrong. Try again.");
    expect(message).not.toContain("550");
    expect(failureMessageFor("")).toBe("");
  });
});

describe("activity helpers", () => {
  it("maps statuses to keys and treats unknown statuses as unknown", () => {
    expect(activityStatusKey("delivered")).toBe("emailOrg.status.delivered");
    expect(activityStatusKey("weird")).toBe("emailOrg.status.unknown");
  });

  it("allows retry only for failed outbound rows with a transient failure code", () => {
    expect(isRetryEligible({ direction: "outbound", status: "failed", errorCode: "EMAIL_TRANSPORT_FAILED" })).toBe(true);
    expect(isRetryEligible({ direction: "inbound", status: "failed", errorCode: "EMAIL_TRANSPORT_FAILED" })).toBe(false);
    expect(isRetryEligible({ direction: "outbound", status: "sent", errorCode: "" })).toBe(false);
    expect(isRetryEligible({ direction: "outbound", status: "failed", errorCode: "" })).toBe(false);
  });
});

describe("settings helpers", () => {
  it("normalizes and dedupes email lists and reports invalid entries", () => {
    expect(normalizeEmailList([" A@x.com ", "a@x.com", "", "b@x.com"])).toEqual(["a@x.com", "b@x.com"]);
    expect(invalidEmailsIn(["ok@x.com", "bad"])).toEqual(["bad"]);
  });

  it("keeps every copy key under the emailOrg namespace", () => {
    expect(stageTitleKey("credentials")).toMatch(/^emailOrg\./);
    expect(activityStatusKey("opened")).toMatch(/^emailOrg\./);
  });
});

function viewFixture(overrides: Partial<OrgEmailView> = {}): OrgEmailView {
  return {
    tenantId: "tenant_a",
    origin: "https://erp.example.com",
    managementMode: "admin_managed",
    canWrite: true,
    canSend: true,
    settings: {
      senderName: "Acme",
      senderEmail: "billing@acme.pk",
      replyTo: "",
      defaultCc: [],
      defaultBcc: [],
      signature: "",
      bankDetails: "",
      syncLookbackMinutes: 10080,
      syncKeywords: [],
    },
    autoReplyEnabled: false,
    allowGmailOAuth: true,
    managedAvailable: true,
    managedSending: null,
    activeSendKey: "managed_send",
    routes: [],
    providers: { resend: null, smtp: null, resend_receiving: null },
    smtp: null,
    outlookSmtp: null,
    mailboxes: [],
    gmailMailbox: null,
    inboundRoutes: [],
    allowance: {
      mode: "observe",
      configuredMode: "observe",
      configurationRequired: false,
      timezone: "Asia/Karachi",
      resetsAt: "2026-11-08T00:00:00.000Z",
      pool: "split",
      lanes: [],
      pooled: null,
    },
    observed: null,
    activity: { rows: [], nextCursor: null },
    ...overrides,
  };
}

describe("view-derived readiness", () => {
  it("treats the managed route as ready sending and verified From when the platform route is available", () => {
    const flow = deriveFlowReadiness(viewFixture());
    expect(flow.sendReady).toBe(true);
    expect(flow.fromVerified).toBe(true);
    expect(flow.receiveReady).toBe(false);
  });

  it("needs a ready receiving channel and an approved address for Resend channels", () => {
    const base = viewFixture({
      activeSendKey: "resend_send",
      managedAvailable: false,
      routes: [
        route({ connectionKey: "resend_send", active: true, health: "ready", outboundIdentityVerifiedAt: "2026-11-07T09:00:00.000Z" }),
        route({ connectionKey: "resend_receiving", health: "ready", active: true }),
      ],
      inboundRoutes: [
        inbound({ channel: "resend_org", requestStatus: "approved", active: true }),
      ],
    });
    const flow = deriveFlowReadiness(base);
    expect(flow.sendReady).toBe(true);
    expect(flow.fromVerified).toBe(true);
    expect(flow.readyChannels).toEqual(["resend_org"]);
    expect(flow.receiveReady).toBe(true);

    const withoutWebhook = deriveFlowReadiness({
      ...base,
      routes: base.routes.map((item) =>
        item.connectionKey === "resend_receiving" ? { ...item, health: "needs_verification" } : item,
      ),
    });
    expect(withoutWebhook.receiveReady).toBe(false);
  });

  it("builds readiness strip inputs from the loaded view", () => {
    const input = readinessInputFromView(
      viewFixture({
        managedAvailable: false,
        activeSendKey: "",
        routes: [route({ connectionKey: "gmail_mailbox", health: "ready", active: true })],
        allowance: { ...viewFixture().allowance, configurationRequired: true },
      }),
    );
    expect(input.activeSend).toBeNull();
    expect(input.receivingRoutes).toHaveLength(1);
    expect(input.quotaConfigurationRequired).toBe(true);
    const items = readinessStrip(input);
    expect(labelOf(items, "receiving")).toBe("ready");
    expect(labelOf(items, "sending")).toBe("not_enabled");
  });

  it("formats activity times in the company timezone", () => {
    // 2026-11-07T00:00:00Z is 05:00 in Asia/Karachi (UTC+5).
    expect(formatActivityTime("2026-11-07T00:00:00.000Z")).toContain("05:00");
    expect(formatActivityTime("nope")).toBe("");
  });
});

describe("paused receive routes", () => {
  it("counts a receive route as live only when it is ready and switched on", () => {
    expect(isReceiveLive(route({ connectionKey: "gmail_mailbox", health: "ready", active: true }))).toBe(true);
    expect(isReceiveLive(route({ connectionKey: "gmail_mailbox", health: "ready", active: false }))).toBe(false);
    expect(isReceiveLive(route({ connectionKey: "gmail_mailbox", health: "verifying", active: true }))).toBe(false);
    expect(isReceiveLive(null)).toBe(false);
  });

  it("labels a ready but paused receive route as action needed, not ready", () => {
    expect(deriveReceivingLabel([{ health: "ready", active: false }])).toBe("action_needed");
    expect(deriveReceivingLabel([{ health: "ready", active: true }])).toBe("ready");
    expect(deriveReceivingLabel([{ health: "ready", active: false }, { health: "ready", active: true }])).toBe("ready");
  });

  it("does not count a paused Gmail or Resend route as a ready inbound channel", () => {
    const flow = deriveFlowReadiness(
      viewFixture({
        routes: [route({ connectionKey: "gmail_mailbox", health: "ready", active: false })],
      }),
    );
    expect(flow.readyChannels).toEqual([]);
    expect(flow.receiveReady).toBe(false);
  });
});

describe("lookbackChangeLocked", () => {
  it("never locks a save that leaves the lookback alone or omits it", () => {
    const base = { managementMode: "superadmin_managed" as const, superadmin: false, currentMinutes: 10080 };
    expect(lookbackChangeLocked({ ...base, nextMinutes: undefined })).toBe(false);
    expect(lookbackChangeLocked({ ...base, nextMinutes: 10080 })).toBe(false);
  });

  it("locks a changed lookback for a company user in managed mode only", () => {
    const base = { currentMinutes: 10080, nextMinutes: 1440 };
    expect(lookbackChangeLocked({ ...base, managementMode: "superadmin_managed", superadmin: false })).toBe(true);
    expect(lookbackChangeLocked({ ...base, managementMode: "superadmin_managed", superadmin: true })).toBe(false);
    expect(lookbackChangeLocked({ ...base, managementMode: "admin_managed", superadmin: false })).toBe(false);
  });
});

describe("SMTP mailbox delivery confirmation", () => {
  const BOX = "11111111-2222-4333-8444-555555555555";

  it("runs the same six-digit delivery step as the fixed SMTP route", () => {
    expect(supportsDeliveryConfirmation(`smtp_send:${BOX}`)).toBe(supportsDeliveryConfirmation("smtp_send"));
    expect(supportsDeliveryConfirmation(`smtp_send:${BOX}`)).toBe(true);
    expect(deliveryCodeAutoSubmits(`smtp_send:${BOX}`)).toBe(false);
  });
});

describe("SMTP logins for IMAP reuse", () => {
  const BOX_A = "11111111-2222-4333-8444-555555555555";
  const BOX_B = "66666666-7777-4888-8999-aaaaaaaaaaaa";

  function viewWith(overrides: Record<string, unknown>) {
    return {
      smtp: null,
      outlookSmtp: null,
      mailboxes: [],
      routes: [],
      ...overrides,
    } as unknown as Pick<OrgEmailView, "smtp" | "routes" | "mailboxes">;
  }

  it("lists the fixed SMTP login and every SMTP send mailbox login, each with its own route key", () => {
    const view = viewWith({
      smtp: { host: "smtp.hostinger.com", port: 465, secure: true, username: "info@acme.test", hasPassword: true },
      routes: [
        { connectionKey: `smtp_send:${BOX_A}`, smtpSettings: { host: "smtp.hostinger.com", username: "moiz@acme.test", hasPassword: true } },
        { connectionKey: `smtp_send:${BOX_B}`, smtpSettings: { host: "smtp.hostinger.com", username: "", hasPassword: false } },
      ],
    });
    expect(smtpLogins(view)).toEqual([
      { key: "smtp_send", host: "smtp.hostinger.com", username: "info@acme.test" },
      { key: `smtp_send:${BOX_A}`, host: "smtp.hostinger.com", username: "moiz@acme.test" },
    ]);
  });

  it("offers a login only when its provider matches and no mailbox already receives through it", () => {
    const view = viewWith({
      smtp: { host: "smtp.hostinger.com", port: 465, secure: true, username: "info@acme.test", hasPassword: true },
      routes: [{ connectionKey: `smtp_send:${BOX_A}`, smtpSettings: { host: "smtp.hostinger.com", username: "moiz@acme.test", hasPassword: true } }],
      mailboxes: [{ instanceId: "m1", username: "info@acme.test" }],
    });
    const hostinger = (host: string) => host.includes("hostinger");
    expect(reusableSmtpLogin(view, null, hostinger)).toEqual({ key: `smtp_send:${BOX_A}`, host: "smtp.hostinger.com", username: "moiz@acme.test" });
    expect(reusableSmtpLogin(view, null, (host) => host.includes("godaddy"))).toBeNull();
  });
});
