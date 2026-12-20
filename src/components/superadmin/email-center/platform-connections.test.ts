import { describe, expect, it } from "vitest";
import {
  capabilitiesFor,
  draftStateRow,
  isPlatformConnectionKey,
  isPlatformSendKey,
  platformSaveKeepsRouteState,
  receivingWebhookUrl,
} from "./platform-connections";

describe("platform route keys", () => {
  it("recognises only the three platform keys", () => {
    expect(isPlatformConnectionKey("platform_resend_send")).toBe(true);
    expect(isPlatformConnectionKey("platform_smtp_send")).toBe(true);
    expect(isPlatformConnectionKey("platform_resend_receiving")).toBe(true);
    expect(isPlatformConnectionKey("resend_send")).toBe(false);
    expect(isPlatformConnectionKey("imap_mailbox:1")).toBe(false);
  });

  it("gives send routes the send capability and receiving the webhook capability", () => {
    expect(capabilitiesFor("platform_smtp_send")).toEqual(["send"]);
    expect(capabilitiesFor("platform_resend_receiving")).toEqual(["webhook_receive"]);
    expect(isPlatformSendKey("platform_resend_send")).toBe(true);
    expect(isPlatformSendKey("platform_resend_receiving")).toBe(false);
  });
});

describe("receivingWebhookUrl", () => {
  it("builds the inbound endpoint from the origin without a double slash", () => {
    expect(receivingWebhookUrl("https://erp.salesandcollect.com/")).toBe("https://erp.salesandcollect.com/api/webhooks/resend-inbound");
    expect(receivingWebhookUrl("https://erp.salesandcollect.com")).toBe("https://erp.salesandcollect.com/api/webhooks/resend-inbound");
  });
});

describe("draftStateRow", () => {
  const now = "2026-11-07T10:00:00.000Z";

  it("starts a new route as needs verification and inactive", () => {
    const row = draftStateRow(null, "platform_resend_send", {
      actorEmail: "root@salesandcollect.com",
      now,
      fingerprint: "abc123",
      fromEmail: "hi@salesandcollect.com",
    });
    expect(row).toMatchObject({
      tenantId: "platform",
      connectionKey: "platform_resend_send",
      capabilities: ["send"],
      active: false,
      health: "needs_verification",
      credentialFingerprint: "abc123",
      outboundIdentityEmail: "hi@salesandcollect.com",
      updatedByEmail: "root@salesandcollect.com",
      updatedAt: now,
    });
  });

  it("keeps the route active flag and the stored From when the draft leaves it blank", () => {
    const base = draftStateRow(null, "platform_smtp_send", {
      actorEmail: "root@salesandcollect.com",
      now,
      fingerprint: "old",
      fromEmail: "hi@salesandcollect.com",
    });
    const next = draftStateRow(
      { ...base, active: true, health: "ready", lastVerifiedAt: now, outboundIdentityVerifiedAt: now },
      "platform_smtp_send",
      { actorEmail: "root@salesandcollect.com", now, fingerprint: "new", fromEmail: null },
    );
    expect(next.outboundIdentityEmail).toBe("hi@salesandcollect.com");
    expect(next.outboundIdentityVerifiedAt).toBe(now);
    expect(next.credentialFingerprint).toBe("new");
    expect(next.health).toBe("needs_verification");
    expect(next.diagnosticStages).toEqual([]);
  });

  it("clears the verified From when the From address changes", () => {
    const base = draftStateRow(null, "platform_resend_send", {
      actorEmail: "root@salesandcollect.com",
      now,
      fingerprint: "old",
      fromEmail: "hi@salesandcollect.com",
    });
    const next = draftStateRow(
      { ...base, outboundIdentityVerifiedAt: now },
      "platform_resend_send",
      { actorEmail: "root@salesandcollect.com", now, fingerprint: "new", fromEmail: "team@salesandcollect.com" },
    );
    expect(next.outboundIdentityEmail).toBe("team@salesandcollect.com");
    expect(next.outboundIdentityVerifiedAt).toBeNull();
  });
});

describe("platformSaveKeepsRouteState", () => {
  const stored = { apiKeys: ["re_live"], sendWebhookSecret: "whsec_1", fromName: "Acme Team" };

  it("keeps the route state when only the From name changes", () => {
    expect(
      platformSaveKeepsRouteState({
        current: stored,
        next: { ...stored, fromName: "Acme Support" },
        fromEmailChanged: false,
      }),
    ).toBe(true);
  });

  it("keeps the route state when a From name is added to a route that had none", () => {
    expect(
      platformSaveKeepsRouteState({
        current: { apiKeys: ["re_live"] },
        next: { apiKeys: ["re_live"], fromName: "Acme" },
        fromEmailChanged: false,
      }),
    ).toBe(true);
  });

  it("resets the route when a secret or host changes, even alongside a new name", () => {
    expect(
      platformSaveKeepsRouteState({
        current: stored,
        next: { ...stored, apiKeys: ["re_other"], fromName: "Acme Support" },
        fromEmailChanged: false,
      }),
    ).toBe(false);
    expect(
      platformSaveKeepsRouteState({
        current: { host: "smtp.a.test", port: 465, password: "x", fromName: "" },
        next: { host: "smtp.b.test", port: 465, password: "x", fromName: "New" },
        fromEmailChanged: false,
      }),
    ).toBe(false);
  });

  it("resets the route when the sending address changes", () => {
    expect(
      platformSaveKeepsRouteState({
        current: stored,
        next: { ...stored, fromName: "Acme Support" },
        fromEmailChanged: true,
      }),
    ).toBe(false);
  });

  it("resets the route when the From name is unchanged, so an ordinary save behaves as before", () => {
    expect(platformSaveKeepsRouteState({ current: stored, next: { ...stored }, fromEmailChanged: false })).toBe(false);
  });

  it("does not depend on key order", () => {
    expect(
      platformSaveKeepsRouteState({
        current: { host: "h", port: 465, username: "u", fromName: "A" },
        next: { username: "u", port: 465, host: "h", fromName: "B" },
        fromEmailChanged: false,
      }),
    ).toBe(true);
  });
});
