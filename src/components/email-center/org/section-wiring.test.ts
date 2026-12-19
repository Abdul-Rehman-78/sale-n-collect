/**
 * Static markup checks for the Sending and Receiving sections: the row actions and the
 * diagnostics each route row receives. Server actions and the router are mocked, so the
 * sections render without a running app.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  usePathname: () => "/settings/email",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/actions/email-center/org", () => ({
  saveSenderSettingsAction: async () => ({ ok: true }),
  saveImapMailboxAction: async () => ({ ok: true }),
  requestInboundRouteAction: async () => ({ ok: true }),
  listActivityAction: async () => ({ ok: true, page: { rows: [], nextCursor: null } }),
  saveAutoReplyAction: async () => ({ ok: true }),
  saveSyncRulesAction: async () => ({ ok: true }),
  removeSendWebhookSecretAction: async () => ({ ok: true }),
  saveSendWebhookSecretAction: async () => ({ ok: true }),
  removeImapMailboxAction: async () => ({ ok: true }),
}));
vi.mock("@/actions/email-center/connections", () => ({
  verifyConnectionAction: async () => ({ ok: true }),
  activateRouteAction: async () => ({ ok: true }),
  deliveryConfirmAction: async () => ({ ok: true }),
  disconnectRouteAction: async () => ({ ok: true }),
  pauseRouteAction: async () => ({ ok: true }),
  resendDeliveryCodeAction: async () => ({ ok: true }),
  saveConnectionDraftAction: async () => ({ ok: true }),
  sendTestEmailAction: async () => ({ ok: true }),
  createMailboxDraftAction: async () => ({ ok: true }),
}));
vi.mock("@/actions/email-center/receiving-request", () => ({
  cancelInboundRouteRequestAction: async () => ({ ok: true }),
}));

const { SendingSection } = await import("./sending-section");
const { ReceivingSection } = await import("./receiving-section");
const { MAX_IMAP_MAILBOXES_UI } = await import("./view-model");
type OrgEmailView = import("./view-model").OrgEmailView;
type OrgRouteView = import("./view-model").OrgRouteView;
type OrgMailboxView = import("./view-model").OrgMailboxView;

function route(overrides: Partial<OrgRouteView> & { connectionKey: string }): OrgRouteView {
  return {
    health: "ready",
    active: false,
    capabilities: [],
    redactedIdentity: "",
    outboundIdentityEmail: "noreply@acme.com",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    failureCode: "",
    diagnosticStages: [],
    deliveryCodeExpiresAt: null,
    lastVerifiedAt: null,
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

function view(overrides: Partial<OrgEmailView> = {}): OrgEmailView {
  return {
    tenantId: "acme",
    origin: "https://erp.example.test",
    managementMode: "admin_managed",
    canWrite: true,
    canSend: true,
    settings: {
      senderName: "Acme",
      senderEmail: "noreply@acme.com",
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
    managedAvailable: false,
    managedSending: null,
    activeSendKey: "",
    routes: [],
    providers: { resend: null, smtp: null, resend_receiving: null },
    smtp: null,
    outlookSmtp: null,
    mailboxes: [],
    gmailMailbox: null,
    inboundRoutes: [],
    allowance: {
      lanes: [],
    } as unknown as OrgEmailView["allowance"],
    observed: null,
    activity: { rows: [], nextCursor: null },
    ...overrides,
  };
}

function mailbox(instanceId: string, routeOverrides: Partial<OrgRouteView> = {}): OrgMailboxView {
  return {
    instanceId,
    label: `Box ${instanceId}`,
    host: "imap.acme.test",
    port: 993,
    secure: true,
    username: "ops@acme.test",
    hasPassword: true,
    route: route({ connectionKey: `imap_mailbox:${instanceId}`, capabilities: ["mailbox_read"], ...routeOverrides }),
  };
}

const T = EMAIL_CENTER_ORG_EN;
const DISCONNECT_TEXT = `>${T["emailOrg.common.disconnect"]}<`;
const DIAGNOSTICS_TEXT = T["emailOrg.diagnostics.toggle"];

function renderSending(v: OrgEmailView, readOnly = false) {
  return renderToStaticMarkup(createElement(SendingSection, { view: v, readOnly, managed: false }));
}

function renderReceiving(v: OrgEmailView, readOnly = false) {
  return renderToStaticMarkup(createElement(ReceivingSection, { view: v, readOnly, managed: false }));
}

describe("SendingSection row actions", () => {
  it("offers Disconnect on a configured Resend send row", () => {
    const html = renderSending(view({ routes: [route({ connectionKey: "resend_send", active: true })], activeSendKey: "resend_send" }));
    expect(html).toContain(DISCONNECT_TEXT);
  });

  it("offers no Disconnect on a row that is not configured, or for read-only users", () => {
    const notConfigured = renderSending(view({ routes: [route({ connectionKey: "resend_send", health: "not_configured" })] }));
    expect(notConfigured).not.toContain(DISCONNECT_TEXT);

    const readOnly = renderSending(view({ routes: [route({ connectionKey: "resend_send" })] }), true);
    expect(readOnly).not.toContain(DISCONNECT_TEXT);
  });

  it("offers Disconnect on the Gmail send row when it is connected", () => {
    const html = renderSending(view({ routes: [route({ connectionKey: "gmail_send" })] }));
    expect(html).toContain(DISCONNECT_TEXT);
  });

  it("shows the Diagnostics disclosure on a route row that has stages or a failure", () => {
    const html = renderSending(
      view({
        routes: [
          route({
            connectionKey: "resend_send",
            health: "blocked",
            failureCode: "RESEND_AUTH",
            diagnosticStages: [{ id: "credentials", status: "failed", checkedAt: "2026-11-01T10:00:00.000Z", message: "Key rejected." }],
          }),
        ],
      }),
    );
    expect(html).toContain(DIAGNOSTICS_TEXT);
  });

  it("shows no Diagnostics disclosure for a row with no route", () => {
    const html = renderSending(view({ routes: [] }));
    expect(html).not.toContain(DIAGNOSTICS_TEXT);
  });
});

describe("ReceivingSection row actions", () => {
  it("shows the IMAP limit in place of an enabled Add mailbox button when the limit is reached", () => {
    const mailboxes = Array.from({ length: MAX_IMAP_MAILBOXES_UI }, (_, index) => mailbox(`box${index + 1}`));
    const html = renderReceiving(view({ mailboxes }));
    expect(html).toContain(T["emailOrg.receiving.imap.limit"].replace("{max}", String(MAX_IMAP_MAILBOXES_UI)));
    expect(html).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>${T["emailOrg.receiving.imap.add"]}</button>`));
  });

  it("keeps Add mailbox enabled below the limit", () => {
    const html = renderReceiving(view({ mailboxes: [mailbox("box1")] }));
    expect(html).not.toContain(T["emailOrg.receiving.imap.limit"].replace("{max}", String(MAX_IMAP_MAILBOXES_UI)));
    expect(html).not.toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>${T["emailOrg.receiving.imap.add"]}</button>`));
  });

  it("gives each IMAP mailbox a Remove action and a Diagnostics disclosure when it has stages", () => {
    const html = renderReceiving(
      view({
        mailboxes: [
          mailbox("box1", {
            health: "blocked",
            failureCode: "IMAP_LOGIN",
            diagnosticStages: [{ id: "connection", status: "failed", checkedAt: "2026-11-01T10:00:00.000Z", message: "Sign-in refused." }],
          }),
        ],
      }),
    );
    expect(html).toContain(`>${T["emailOrg.common.remove"]}<`);
    expect(html).toContain(DIAGNOSTICS_TEXT);
  });

  it("shows the Gmail mailbox footer with Remove connection and no verify step", () => {
    const html = renderReceiving(view({ gmailMailbox: route({ connectionKey: "gmail_mailbox", capabilities: ["mailbox_read"] }) }));
    expect(html).not.toContain(`>${T["emailOrg.common.verifyAgain"]}<`);
    expect(html).toContain(`>${T["emailOrg.gmail.removeConnection"]}<`);
  });

  it("offers Cancel setup on a pending Resend Receiving request", () => {
    const html = renderReceiving(
      view({
        inboundRoutes: [
          { id: "r1", address: "inbox@acme.test", channel: "resend_org", active: false, requestStatus: "pending", requestedAt: "2026-11-01T10:00:00.000Z", reviewReason: "" },
        ],
        routes: [route({ connectionKey: "resend_receiving", health: "needs_verification" })],
      }),
    );
    expect(html).toContain(`>${T["emailOrg.receiving.resend.cancelSetup"]}<`);
  });
});
