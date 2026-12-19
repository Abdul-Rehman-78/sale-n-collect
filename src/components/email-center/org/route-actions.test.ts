import { describe, expect, it } from "vitest";

import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";
import { EMAIL_CENTER_ORG_UR } from "@/lib/i18n/email-center-org-ur";
import { EMAIL_CENTER_ORG_UR_AR } from "@/lib/i18n/email-center-org-ur-ar";

import { GMAIL_DISCONNECT_KEYS, canShowDisconnect, canShowRemove, disconnectCopyKeys, routeDiagnostics } from "./route-actions";
import { routeActionFlags, type OrgDiagnosticStage, type OrgRouteView } from "./view-model";

function route(overrides: Partial<OrgRouteView> = {}): OrgRouteView {
  return {
    connectionKey: "resend_send",
    health: "ready",
    active: true,
    capabilities: [],
    redactedIdentity: "1 key",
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

const DISCONNECT_KEYS = ["resend_send", "smtp_send", "outlook_send", "resend_receiving"] as const;
const DICTIONARIES = { en: EMAIL_CENTER_ORG_EN, ur: EMAIL_CENTER_ORG_UR, "ur-ar": EMAIL_CENTER_ORG_UR_AR };

describe("disconnectCopyKeys", () => {
  it("returns title, description and confirm keys for every generic-confirm route", () => {
    for (const key of DISCONNECT_KEYS) {
      const copy = disconnectCopyKeys(key);
      expect(copy, key).not.toBeNull();
      expect(copy?.confirmKey).toBe("emailOrg.common.disconnect");
    }
  });

  it("has copy in en, ur and ur-ar for every generic-confirm key", () => {
    for (const key of DISCONNECT_KEYS) {
      const copy = disconnectCopyKeys(key);
      if (!copy) throw new Error(`missing copy for ${key}`);
      for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
        for (const messageKey of [copy.titleKey, copy.descriptionKey, copy.confirmKey]) {
          expect(dictionary[messageKey], `${locale} ${messageKey}`).toBeTruthy();
        }
      }
    }
  });

  it("names what stops in the description, not only the route", () => {
    expect(EMAIL_CENTER_ORG_EN["emailOrg.disconnect.resend_send.title"]).toBe("Disconnect Resend send?");
    expect(EMAIL_CENTER_ORG_EN["emailOrg.disconnect.resend_send.description"]).toBe(
      "Outbound email through this key stops until you connect again.",
    );
  });

  it("uses the setup-cancel copy for an incomplete Resend Receiving setup", () => {
    const copy = disconnectCopyKeys("resend_receiving", { incompleteResendSetup: true });
    expect(copy).toEqual({
      titleKey: "emailOrg.disconnect.cancelSetup.title",
      descriptionKey: "emailOrg.disconnect.cancelSetup.description",
      confirmKey: "emailOrg.receiving.resend.cancelSetup",
    });
  });

  it("keeps the normal disconnect copy for a Resend Receiving route that is approved", () => {
    expect(disconnectCopyKeys("resend_receiving")?.titleKey).toBe("emailOrg.disconnect.resend_receiving.title");
    expect(disconnectCopyKeys("resend_receiving", { incompleteResendSetup: false })?.titleKey).toBe(
      "emailOrg.disconnect.resend_receiving.title",
    );
  });

  it("returns null for Gmail (its own confirm names the account) and IMAP (remove copy)", () => {
    expect(disconnectCopyKeys("gmail_send")).toBeNull();
    expect(disconnectCopyKeys("gmail_mailbox")).toBeNull();
    expect(disconnectCopyKeys("imap_mailbox:box1")).toBeNull();
  });

  it("covers every disconnect-capable key with either generic copy or the Gmail confirm", () => {
    for (const key of ["resend_send", "smtp_send", "outlook_send", "gmail_send", "gmail_mailbox", "resend_receiving"]) {
      expect(routeActionFlags(key).canDisconnect, key).toBe(true);
      const covered = disconnectCopyKeys(key) !== null || GMAIL_DISCONNECT_KEYS.has(key);
      expect(covered, key).toBe(true);
    }
  });
});

describe("canShowDisconnect", () => {
  it("offers Disconnect for a configured send route the server can disconnect", () => {
    expect(canShowDisconnect("resend_send", route(), false)).toBe(true);
    expect(canShowDisconnect("smtp_send", route({ connectionKey: "smtp_send" }), false)).toBe(true);
    expect(canShowDisconnect("gmail_send", route({ connectionKey: "gmail_send" }), false)).toBe(true);
  });

  it("hides Disconnect for read-only users, rows with no route, and routes with nothing to clear", () => {
    expect(canShowDisconnect("resend_send", route(), true)).toBe(false);
    expect(canShowDisconnect("resend_send", null, false)).toBe(false);
    expect(canShowDisconnect("resend_send", route({ health: "not_configured" }), false)).toBe(false);
  });

  it("hides Disconnect for IMAP mailboxes (they are removed) and for managed send", () => {
    expect(canShowDisconnect("imap_mailbox:box1", route({ connectionKey: "imap_mailbox:box1" }), false)).toBe(false);
    expect(canShowDisconnect("managed_send", route({ connectionKey: "managed_send" }), false)).toBe(false);
  });
});

describe("canShowRemove", () => {
  it("offers Remove for IMAP mailboxes only, and never to read-only users", () => {
    expect(canShowRemove("imap_mailbox:box1", false)).toBe(true);
    expect(canShowRemove("imap_mailbox:box1", true)).toBe(false);
    expect(canShowRemove("resend_send", false)).toBe(false);
    expect(canShowRemove("gmail_mailbox", false)).toBe(false);
  });
});

describe("routeDiagnostics", () => {
  it("passes nothing for a row with no route", () => {
    expect(routeDiagnostics(null, { readOnly: false, onRepair: () => undefined })).toBeUndefined();
  });

  it("passes the route's stages, failure code and health through", () => {
    const stages: OrgDiagnosticStage[] = [
      { id: "connection", status: "failed", checkedAt: "2026-11-01T10:00:00.000Z", message: "Host did not answer." },
    ];
    const props = routeDiagnostics(route({ diagnosticStages: stages, failureCode: "SMTP_CONNECTION", health: "blocked" }), {
      readOnly: false,
      onRepair: () => undefined,
    });
    expect(props).toMatchObject({ stages, failureCode: "SMTP_CONNECTION", health: "blocked" });
    expect(typeof props?.onRepair).toBe("function");
  });

  it("drops Repair for read-only users", () => {
    const props = routeDiagnostics(route({ health: "blocked" }), { readOnly: true, onRepair: () => undefined });
    expect(props?.onRepair).toBeUndefined();
  });
});

describe("SMTP mailbox remove and disconnect", () => {
  const BOX = "11111111-2222-4333-8444-555555555555";

  it("opens the SMTP confirm copy and offers Disconnect, like the SMTP route", () => {
    expect(disconnectCopyKeys(`smtp_send:${BOX}`)).toEqual(disconnectCopyKeys("smtp_send"));
    expect(disconnectCopyKeys(`smtp_send:${BOX}`)).not.toBeNull();
    expect(routeActionFlags(`smtp_send:${BOX}`).canDisconnect).toBe(true);
  });
});
