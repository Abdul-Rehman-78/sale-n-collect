import { beforeEach, describe, expect, it } from "vitest";
import type { ConnectionStateRow } from "@/lib/email-center/contracts";
import {
  activateRoute,
  createMailboxDraft,
  disconnectRoute,
  pauseRoute,
  saveConnectionDraft,
  sendTestEmail,
} from "./service";
import { rowKey, settingsRow, stateRow, createFakeWorld, FakeWorld, T0 } from "@/lib/email-center/diagnostics/test-fakes";
import { verificationMessage } from "@/lib/email-center/diagnostics/messages";

const ACTOR = { userId: "u1", email: "admin@acme.com" };
const TENANT = "acme-tenant";
const OPEN_RUN = { currentDiagnosticToken: "tok-1", diagnosticExpiresAt: new Date(T0 + 3_600_000).toISOString() };

let world: FakeWorld;

function row(key: string) {
  return world.states.get(rowKey(TENANT, key))!;
}

function readyRoute(key: string, extra: Partial<ConnectionStateRow> = {}) {
  world.states.set(
    rowKey(TENANT, key),
    stateRow({
      tenantId: TENANT,
      connectionKey: key,
      health: "ready",
      lastVerifiedAt: new Date(T0 - 1000).toISOString(),
      ...extra,
    }),
  );
}

beforeEach(() => {
  world = createFakeWorld();
});

describe("saveConnectionDraft (resend_send)", () => {
  it("stores a replaced key list, sets needs_verification, and returns no secret", async () => {
    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "blocked", ...OPEN_RUN }));

    const result = await saveConnectionDraft(
      TENANT,
      "resend_send",
      { resendApiKeys: { action: "replace", value: ["re_new_secret_9999"] }, fromEmail: "ops@acme.com" },
      ACTOR,
      world.deps,
    );

    expect(result.status).toBe("saved");
    expect(JSON.stringify(result)).not.toContain("re_new_secret_9999");
    const stored = world.companyProviders.get(rowKey(TENANT, "resend"))!;
    expect(stored.credentials.apiKeys).toEqual(["re_new_secret_9999"]);
    expect(stored.usePlatformDefaults).toBe(false);
    expect(row("resend_send")).toMatchObject({
      health: "needs_verification",
      currentDiagnosticToken: null,
      diagnosticStages: [],
      redactedIdentity: "1 key ending 9999",
      updatedByEmail: ACTOR.email,
    });
    // The From belongs to the route; the company sender identity is not written by a route save.
    expect(row("resend_send")).toMatchObject({ outboundIdentityEmail: "ops@acme.com" });
    expect(world.settings.get(TENANT)?.senderEmail).not.toBe("ops@acme.com");
  });

  it("keeps the stored keys when the field action is keep, and preserves other stored fields", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_old_key_0001"], sendWebhookSecret: "whsec_send" },
    });
    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send" }));

    const result = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "keep" } }, ACTOR, world.deps);

    expect(result.status).toBe("saved");
    expect(world.companyProviders.get(rowKey(TENANT, "resend"))!.credentials).toEqual({
      apiKeys: ["re_old_key_0001"],
      sendWebhookSecret: "whsec_send",
    });
  });

  it("refuses an empty key list, more than ten keys, and keep with nothing stored", async () => {
    const empty = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value: [" "] } }, ACTOR, world.deps);
    expect(empty).toMatchObject({ status: "refused", code: "VALIDATION_FAILED" });
    if (empty.status === "refused") expect(empty.fieldErrors?.resendApiKeys).toMatch(/between 1 and 10/);

    const tooMany = Array.from({ length: 11 }, (_, index) => `re_key_${index}`);
    const many = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value: tooMany } }, ACTOR, world.deps);
    expect(many.status).toBe("refused");

    const keepEmpty = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "keep" } }, ACTOR, world.deps);
    expect(keepEmpty.status).toBe("refused");
    expect(world.savedProviders).toHaveLength(0);
  });

  it("accepts a complete payload built by the superadmin screen", async () => {
    const result = await saveConnectionDraft(
      TENANT,
      "resend_send",
      { credentials: { apiKeys: ["re_payload_key_7777"], sendWebhookSecret: "whsec" }, fromEmail: "" },
      ACTOR,
      world.deps,
    );
    expect(result.status).toBe("saved");
    expect(world.companyProviders.get(rowKey(TENANT, "resend"))!.credentials).toEqual({
      apiKeys: ["re_payload_key_7777"],
      sendWebhookSecret: "whsec",
    });
  });

  it("removes the stored Resend keys from the org form and deactivates the route", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_old_key_0001", "re_old_key_0002"], apiKey: "re_legacy_0003", sendWebhookSecret: "whsec_send" },
    });
    readyRoute("resend_send", { active: true, redactedIdentity: "2 keys ending 0002" });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "resend_send" });

    const result = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "remove" } }, ACTOR, world.deps);

    expect(result).toMatchObject({ status: "saved" });
    // The legacy single key is dropped too, and the shared webhook secret is kept.
    expect(world.companyProviders.get(rowKey(TENANT, "resend"))!.credentials).toEqual({
      apiKeys: [],
      sendWebhookSecret: "whsec_send",
    });
    expect(row("resend_send")).toMatchObject({
      health: "not_configured",
      active: false,
      lastVerifiedAt: null,
      redactedIdentity: "Sending key not set",
    });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("");
  });

  it("a later save after remove starts a fresh needs_verification route", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_old_key_0001"], sendWebhookSecret: "whsec_send" },
    });
    readyRoute("resend_send", { active: true });
    await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "remove" } }, ACTOR, world.deps);
    expect(row("resend_send").health).toBe("not_configured");

    const again = await saveConnectionDraft(
      TENANT,
      "resend_send",
      { resendApiKeys: { action: "replace", value: ["re_fresh_key_4444"] } },
      ACTOR,
      world.deps,
    );

    expect(again.status).toBe("saved");
    expect(row("resend_send")).toMatchObject({ health: "needs_verification", redactedIdentity: "1 key ending 4444" });
  });

  it("removes the Resend keys from a superadmin complete payload with no keys", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_old_key_0001"] },
    });
    readyRoute("resend_send", { active: true });

    const result = await saveConnectionDraft(
      TENANT,
      "resend_send",
      { credentials: { apiKeys: [], sendWebhookSecret: "whsec_send" } },
      ACTOR,
      world.deps,
    );

    expect(result).toMatchObject({ status: "saved" });
    expect(world.companyProviders.get(rowKey(TENANT, "resend"))!.credentials).toEqual({
      apiKeys: [],
      sendWebhookSecret: "whsec_send",
    });
    expect(row("resend_send")).toMatchObject({ health: "not_configured", active: false });
  });

  it("still refuses a blank replacement of the Resend key list", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_old_key_0001"] },
    });

    for (const value of [[], ["", "   "]]) {
      const result = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value } }, ACTOR, world.deps);
      expect(result).toMatchObject({ status: "refused", code: "VALIDATION_FAILED" });
      if (result.status === "refused") expect(result.fieldErrors?.resendApiKeys).toBe("Enter between 1 and 10 Resend API keys.");
    }
    expect(world.companyProviders.get(rowKey(TENANT, "resend"))!.credentials).toEqual({ apiKeys: ["re_old_key_0001"] });
    expect(world.savedProviders).toHaveLength(0);
  });

  it("accepts a key list of 1 to 10 keys and refuses 11", async () => {
    for (const count of [1, 10]) {
      const keys = Array.from({ length: count }, (_, index) => `re_count_key_${index}`);
      const result = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value: keys } }, ACTOR, world.deps);
      expect(result).toMatchObject({ status: "saved" });
      expect(world.companyProviders.get(rowKey(TENANT, "resend"))!.credentials.apiKeys).toEqual(keys);
    }

    const eleven = Array.from({ length: 11 }, (_, index) => `re_count_key_${index}`);
    const refused = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value: eleven } }, ACTOR, world.deps);
    expect(refused).toMatchObject({ status: "refused" });
    if (refused.status === "refused") expect(refused.fieldErrors?.resendApiKeys).toBe("Enter between 1 and 10 Resend API keys.");
  });

  it("rejects an invalid From address and a public-domain delivery inbox", async () => {
    const badFrom = await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value: ["re_k"] }, fromEmail: "not-an-address" }, ACTOR, world.deps);
    expect(badFrom).toMatchObject({ status: "refused" });
    if (badFrom.status === "refused") expect(badFrom.fieldErrors?.fromEmail).toBeDefined();

    const publicInbox = await saveConnectionDraft(
      TENANT,
      "resend_send",
      { resendApiKeys: { action: "replace", value: ["re_k"] }, deliveryInboxEmail: "owner@gmail.com" },
      ACTOR,
      world.deps,
    );
    expect(publicInbox).toMatchObject({ status: "refused" });
    if (publicInbox.status === "refused") expect(publicInbox.fieldErrors?.deliveryInboxEmail).toBe(verificationMessage("DELIVERY_INBOX_PUBLIC_DOMAIN"));
    expect(world.savedProviders).toHaveLength(0);
  });

  it("creates the company settings row so route resolution can find the company route", async () => {
    await saveConnectionDraft(TENANT, "resend_send", { resendApiKeys: { action: "replace", value: ["re_k_1"] } }, ACTOR, world.deps);
    expect(world.settings.get(TENANT)).toBeDefined();
  });

  it("refuses Gmail keys and managed-send credentials", async () => {
    expect(await saveConnectionDraft(TENANT, "gmail_send", {}, ACTOR, world.deps)).toMatchObject({ status: "refused", code: "VERIFY_INVALID_STATE" });
    expect(await saveConnectionDraft(TENANT, "managed_send", { resendApiKeys: { action: "replace", value: ["re_k"] } }, ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "VALIDATION_FAILED",
    });
  });
});

describe("saveConnectionDraft (smtp_send)", () => {
  it("validates the port range and requires a password for a new value", async () => {
    const badPort = await saveConnectionDraft(
      TENANT,
      "smtp_send",
      { smtp: { host: "smtp.acme.com", port: 70000, username: "mailer", password: { action: "replace", value: "pw" } } },
      ACTOR,
      world.deps,
    );
    expect(badPort.status).toBe("refused");
    if (badPort.status === "refused") expect(badPort.fieldErrors?.smtpPort).toBeDefined();

    const noPassword = await saveConnectionDraft(
      TENANT,
      "smtp_send",
      { smtp: { host: "smtp.acme.com", port: 587, username: "mailer", password: { action: "keep" } } },
      ACTOR,
      world.deps,
    );
    expect(noPassword.status).toBe("refused");
    if (noPassword.status === "refused") expect(noPassword.fieldErrors?.smtpPassword).toBeDefined();
  });

  it("keeps the stored password on keep and never returns it", async () => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { host: "smtp.old.com", port: 587, username: "old", password: "stored-pw" },
    });
    const result = await saveConnectionDraft(
      TENANT,
      "smtp_send",
      { smtp: { host: "smtp.acme.com", port: 465, username: "mailer", password: { action: "keep" } } },
      ACTOR,
      world.deps,
    );
    expect(result.status).toBe("saved");
    expect(JSON.stringify(result)).not.toContain("stored-pw");
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))!.credentials).toMatchObject({
      host: "smtp.acme.com",
      port: 465,
      username: "mailer",
      password: "stored-pw",
    });
    expect(row("smtp_send").redactedIdentity).toBe("mailer at smtp.acme.com");
  });

  it("refuses a remove action on the password, which is required", async () => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { host: "smtp.acme.com", port: 587, username: "mailer", password: "pw" },
    });
    expect(
      await saveConnectionDraft(
        TENANT,
        "smtp_send",
        { smtp: { host: "smtp.acme.com", port: 587, username: "mailer", password: { action: "remove" } } },
        ACTOR,
        world.deps,
      ),
    ).toMatchObject({ status: "refused" });
  });

  it("saves the TLS flag as the user set it on a non-465 port", async () => {
    const result = await saveConnectionDraft(
      TENANT,
      "smtp_send",
      { smtp: { host: "smtp.acme.com", port: 587, secure: true, username: "mailer", password: { action: "replace", value: "pw" } } },
      ACTOR,
      world.deps,
    );
    expect(result.status).toBe("saved");
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))!.credentials).toMatchObject({ port: 587, secure: true });
  });

  it("forces TLS on for port 465 even when the form sent it off", async () => {
    const result = await saveConnectionDraft(
      TENANT,
      "smtp_send",
      { smtp: { host: "smtp.acme.com", port: 465, secure: false, username: "mailer", password: { action: "replace", value: "pw" } } },
      ACTOR,
      world.deps,
    );
    expect(result.status).toBe("saved");
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))!.credentials).toMatchObject({ port: 465, secure: true });
  });
});

describe("saveConnectionDraft (IMAP mailbox and receiving)", () => {
  it("updates an existing mailbox and keeps its stored password", async () => {
    world.mailboxes.set(rowKey(TENANT, "box1"), { host: "imap.old.com", port: 993, username: "a", password: "keep-me" });
    world.states.set(rowKey(TENANT, "imap_mailbox:box1"), stateRow({ tenantId: TENANT, connectionKey: "imap_mailbox:box1", capabilities: ["mailbox_read"] }));

    const result = await saveConnectionDraft(
      TENANT,
      "imap_mailbox:box1",
      { mailbox: { host: "imap.acme.com", port: 993, username: "inbox@acme.com", password: { action: "keep" } } },
      ACTOR,
      world.deps,
    );

    expect(result.status).toBe("saved");
    expect(world.mailboxes.get(rowKey(TENANT, "box1"))).toMatchObject({ host: "imap.acme.com", password: "keep-me", secure: true });
  });

  it("refuses an unknown mailbox", async () => {
    expect(await saveConnectionDraft(TENANT, "imap_mailbox:missing", {}, ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_UNKNOWN_CONNECTION",
    });
  });

  it("stores receiving keys in the same apiKeys shape the superadmin screen uses", async () => {
    const result = await saveConnectionDraft(
      TENANT,
      "resend_receiving",
      { receiving: { apiKey: { action: "replace", value: "re_recv_1111" }, webhookSecret: { action: "replace", value: "whsec_r" } } },
      ACTOR,
      world.deps,
    );
    expect(result.status).toBe("saved");
    expect(world.companyProviders.get(rowKey(TENANT, "resend_receiving"))!.credentials).toEqual({
      apiKeys: ["re_recv_1111"],
      webhookSecret: "whsec_r",
    });
  });

  it("saves a complete payload with the receiving key removed as needs_verification", async () => {
    world.states.set(rowKey(TENANT, "resend_receiving"), stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "ready" }));

    const result = await saveConnectionDraft(
      TENANT,
      "resend_receiving",
      { credentials: { apiKeys: [], webhookSecret: "whsec_r" } },
      ACTOR,
      world.deps,
    );

    expect(result).toMatchObject({ status: "saved" });
    expect(world.companyProviders.get(rowKey(TENANT, "resend_receiving"))!.credentials).toEqual({
      apiKeys: [],
      webhookSecret: "whsec_r",
    });
    expect(row("resend_receiving")).toMatchObject({ health: "needs_verification", redactedIdentity: "Receiving key not set" });
  });
});

describe("createMailboxDraft", () => {
  it("creates an imap_mailbox:<id> row in needs_verification with a redacted identity", async () => {
    const result = await createMailboxDraft(
      TENANT,
      { host: "imap.acme.com", port: 993, username: "inbox@acme.com", password: { action: "replace", value: "pw" } },
      ACTOR,
      world.deps,
    );
    expect(result).toMatchObject({ status: "created", connectionKey: "imap_mailbox:box1" });
    expect(row("imap_mailbox:box1")).toMatchObject({ health: "needs_verification", redactedIdentity: "inbox@acme.com at imap.acme.com" });
  });

  it("refuses when the mailbox store is full", async () => {
    world.deps.mailboxes.add = async () => ({ ok: false, reason: "limit_reached" });
    expect(
      await createMailboxDraft(TENANT, { host: "imap.acme.com", port: 993, username: "u", password: { action: "replace", value: "p" } }, ACTOR, world.deps),
    ).toMatchObject({ status: "refused", code: "VALIDATION_FAILED" });
  });
});

describe("activateRoute", () => {
  it("refuses a route that is not ready or has never been verified", async () => {
    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "needs_verification" }));
    expect(await activateRoute(TENANT, "resend_send", ACTOR, {}, world.deps)).toMatchObject({ status: "refused", code: "ROUTE_NOT_READY" });

    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "ready", lastVerifiedAt: null }));
    expect(await activateRoute(TENANT, "resend_send", ACTOR, {}, world.deps)).toMatchObject({ status: "refused", code: "ROUTE_NOT_READY" });
    expect(row("resend_send").active).toBe(false);
  });

  it("activates a ready route through the atomic store call", async () => {
    readyRoute("resend_send");
    const result = await activateRoute(TENANT, "resend_send", ACTOR, {}, world.deps);
    expect(result.status).toBe("activated");
    expect(row("resend_send").active).toBe(true);
    expect(world.settings.get(TENANT)).toBeUndefined();
  });

  it("returns replace_required when another send route is active, and replaces only when told to", async () => {
    readyRoute("smtp_send", { active: true });
    readyRoute("resend_send");

    const blocked = await activateRoute(TENANT, "resend_send", ACTOR, {}, world.deps);
    expect(blocked).toEqual({
      status: "replace_required",
      currentKey: "smtp_send",
      message: "smtp_send is the active send route. Confirm to replace it.",
    });
    expect(row("smtp_send").active).toBe(true);

    const replaced = await activateRoute(TENANT, "resend_send", ACTOR, { replaceActive: true }, world.deps);
    expect(replaced.status).toBe("activated");
    expect(row("smtp_send").active).toBe(false);
    expect(row("resend_send").active).toBe(true);
  });

  it("activates a receiving route directly and refuses unknown keys", async () => {
    readyRoute("resend_receiving", { capabilities: ["webhook_receive"] });
    expect(await activateRoute(TENANT, "resend_receiving", ACTOR, {}, world.deps)).toMatchObject({ status: "activated" });
    expect(await activateRoute(TENANT, "sendgrid_send", ACTOR, {}, world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_UNKNOWN_CONNECTION",
    });
  });
});

describe("pauseRoute", () => {
  it("passes the operator's reason through and deactivates the route", async () => {
    readyRoute("resend_send", { active: true });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "resend_send" });

    const result = await pauseRoute(TENANT, "resend_send", "  Provider invoice overdue  ", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "paused", reason: "Provider invoice overdue" });
    expect(row("resend_send")).toMatchObject({ active: false, failureMessage: "Provider invoice overdue" });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("");
  });

  it("refuses a missing or overlong reason", async () => {
    readyRoute("resend_send", { active: true });
    expect(await pauseRoute(TENANT, "resend_send", "   ", ACTOR, world.deps)).toMatchObject({ status: "refused", code: "VALIDATION_FAILED" });
    expect(await pauseRoute(TENANT, "resend_send", "x".repeat(201), ACTOR, world.deps)).toMatchObject({ status: "refused" });
    expect(row("resend_send").active).toBe(true);
  });
});

describe("disconnectRoute", () => {
  it("clears the key list, keeps the shared send-webhook secret, and sets not_configured", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_gone"], sendWebhookSecret: "whsec_keep" },
    });
    readyRoute("resend_send", { active: true, redactedIdentity: "1 key ending gone" });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "resend_send" });

    const result = await disconnectRoute(TENANT, "resend_send", ACTOR, world.deps);

    expect(result.status).toBe("disconnected");
    expect(world.companyProviders.get(rowKey(TENANT, "resend"))).toMatchObject({
      enabled: false,
      credentials: { sendWebhookSecret: "whsec_keep" },
    });
    expect(row("resend_send")).toMatchObject({
      health: "not_configured",
      active: false,
      redactedIdentity: "",
      lastVerifiedAt: null,
    });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("");
  });

  it("clears SMTP credentials and removes the IMAP mailbox", async () => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), { usePlatformDefaults: false, enabled: true, credentials: { password: "x" } });
    await disconnectRoute(TENANT, "smtp_send", ACTOR, world.deps);
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))).toMatchObject({ enabled: false, credentials: {} });

    world.mailboxes.set(rowKey(TENANT, "box9"), { host: "h", port: 993, username: "u", password: "p" });
    world.states.set(rowKey(TENANT, "imap_mailbox:box9"), stateRow({ tenantId: TENANT, connectionKey: "imap_mailbox:box9", capabilities: ["mailbox_read"] }));
    await disconnectRoute(TENANT, "imap_mailbox:box9", ACTOR, world.deps);
    expect(world.mailboxes.has(rowKey(TENANT, "box9"))).toBe(false);
    expect(row("imap_mailbox:box9").health).toBe("not_configured");
  });
});

describe("disconnectRoute for Gmail", () => {
  it("clears the Gmail grant and resets both Gmail routes when gmail_mailbox is disconnected", async () => {
    readyRoute("gmail_send", { active: true, redactedIdentity: "owner@acme.com" });
    readyRoute("gmail_mailbox", { capabilities: ["mailbox_read"], active: true, redactedIdentity: "owner@acme.com" });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "gmail_send" });

    const result = await disconnectRoute(TENANT, "gmail_mailbox", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "disconnected", connection: { connectionKey: "gmail_mailbox", health: "not_configured" } });
    expect(world.gmailDisconnects).toEqual([TENANT]);
    expect(row("gmail_send")).toMatchObject({ health: "not_configured", active: false, redactedIdentity: "", lastVerifiedAt: null });
    expect(row("gmail_mailbox")).toMatchObject({ health: "not_configured", active: false, redactedIdentity: "" });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("");
  });

  it("clears the Gmail grant when gmail_send is disconnected", async () => {
    readyRoute("gmail_send", { active: true });
    readyRoute("gmail_mailbox", { capabilities: ["mailbox_read"] });

    const result = await disconnectRoute(TENANT, "gmail_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "disconnected", connection: { connectionKey: "gmail_send", health: "not_configured" } });
    expect(world.gmailDisconnects).toEqual([TENANT]);
    expect(row("gmail_mailbox")).toMatchObject({ health: "not_configured", active: false });
  });
});

describe("disconnectRoute per key", () => {
  it("disconnecting SMTP clears only the SMTP record and leaves outlook_send alone", async () => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), { usePlatformDefaults: false, enabled: true, credentials: { password: "x" } });
    world.companyProviders.set(rowKey(TENANT, "smtp_outlook"), { usePlatformDefaults: false, enabled: true, credentials: { password: "y" } });
    readyRoute("smtp_send", { active: true, redactedIdentity: "ops@acme.com" });
    readyRoute("outlook_send", { redactedIdentity: "outlook@acme.com" });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "smtp_send" });

    const result = await disconnectRoute(TENANT, "smtp_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "disconnected", connection: { connectionKey: "smtp_send", health: "not_configured" } });
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))).toMatchObject({ enabled: false, credentials: {} });
    expect(row("smtp_send")).toMatchObject({ health: "not_configured", active: false, redactedIdentity: "" });
    expect(row("outlook_send")).toMatchObject({ health: "ready", redactedIdentity: "outlook@acme.com" });
    expect(world.companyProviders.get(rowKey(TENANT, "smtp_outlook"))).toMatchObject({ enabled: true, credentials: { password: "y" } });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("");
  });

  it("removing outlook_send clears only the Outlook record and leaves the SMTP login alone", async () => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), { usePlatformDefaults: false, enabled: true, credentials: { password: "x" } });
    world.companyProviders.set(rowKey(TENANT, "smtp_outlook"), { usePlatformDefaults: false, enabled: true, credentials: { password: "y" } });
    readyRoute("smtp_send", { redactedIdentity: "info@acme.com" });
    readyRoute("outlook_send", { active: true });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "outlook_send" });

    await disconnectRoute(TENANT, "outlook_send", ACTOR, world.deps);

    expect(world.companyProviders.get(rowKey(TENANT, "smtp_outlook"))).toMatchObject({ enabled: false, credentials: {} });
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))).toMatchObject({ enabled: true, credentials: { password: "x" } });
    expect(row("smtp_send")).toMatchObject({ health: "ready", redactedIdentity: "info@acme.com" });
    expect(row("outlook_send")).toMatchObject({ health: "not_configured", active: false });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("");
  });

  it("disconnecting resend_receiving clears its credentials and cancels the pending request", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend_receiving"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_recv"], signingSecret: "whsec_recv" },
    });
    readyRoute("resend_receiving", { redactedIdentity: "1 key ending recv" });

    const result = await disconnectRoute(TENANT, "resend_receiving", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "disconnected", connection: { connectionKey: "resend_receiving", health: "not_configured" } });
    expect(world.companyProviders.get(rowKey(TENANT, "resend_receiving"))).toMatchObject({ enabled: false, credentials: {} });
    expect(world.pendingResendCancels).toEqual([TENANT]);
    expect(row("resend_receiving")).toMatchObject({ health: "not_configured", active: false, redactedIdentity: "" });
  });

  it("does not touch the active send key when a different route is disconnected", async () => {
    readyRoute("resend_send", { active: true });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "resend_send" });

    await disconnectRoute(TENANT, "smtp_send", ACTOR, world.deps);

    expect(world.settings.get(TENANT)?.activeSendKey).toBe("resend_send");
    expect(row("resend_send")).toMatchObject({ health: "ready", active: true });
  });

  it("removes an IMAP mailbox and clears its state, without touching the send key", async () => {
    world.mailboxes.set(rowKey(TENANT, "box7"), { host: "h", port: 993, username: "u", password: "p" });
    readyRoute("imap_mailbox:box7", { capabilities: ["mailbox_read"], active: true });
    world.settings.set(TENANT, { ...settingsRow(TENANT), activeSendKey: "resend_send" });

    await disconnectRoute(TENANT, "imap_mailbox:box7", ACTOR, world.deps);

    expect(world.mailboxes.has(rowKey(TENANT, "box7"))).toBe(false);
    expect(row("imap_mailbox:box7")).toMatchObject({ health: "not_configured", active: false });
    expect(world.settings.get(TENANT)?.activeSendKey).toBe("resend_send");
  });
});

describe("sendTestEmail", () => {
  beforeEach(() => {
    world.settings.set(TENANT, settingsRow(TENANT, "ops@acme.com"));
    readyRoute("resend_send", { active: true });
  });

  it("sends through the system lane with the send_test purpose", async () => {
    const result = await sendTestEmail(TENANT, "resend_send", " owner@acme.com ", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "sent", connectionKey: "resend_send" });
    expect(world.sent[0]).toMatchObject({ tenantId: TENANT, lane: "system", purpose: "send_test", to: "owner@acme.com", sentByUserId: "u1" });
  });

  it("returns route_mismatch when the tested connection is not the active route", async () => {
    readyRoute("smtp_send", { capabilities: ["send"] });
    const result = await sendTestEmail(TENANT, "smtp_send", "owner@acme.com", ACTOR, world.deps);
    expect(result).toMatchObject({ status: "route_mismatch", activeKey: "resend_send" });
    expect(world.sent).toHaveLength(0);
  });

  it("returns route_mismatch with no active key when nothing is active", async () => {
    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "ready", active: false }));
    expect(await sendTestEmail(TENANT, "resend_send", "owner@acme.com", ACTOR, world.deps)).toMatchObject({
      status: "route_mismatch",
      activeKey: null,
    });
  });

  it("returns route_mismatch when the gateway fell back to the platform route", async () => {
    world.setSendResult({
      ok: true,
      messageId: "m",
      providerMessageId: "p",
      rfcMessageId: "r",
      transport: "resend",
      connectionKey: "platform_resend_send",
      usedPlatformFallback: true,
    });
    expect(await sendTestEmail(TENANT, "resend_send", "owner@acme.com", ACTOR, world.deps)).toMatchObject({
      status: "route_mismatch",
      activeKey: "platform_resend_send",
    });
  });

  it("reports a gateway failure with its code", async () => {
    world.setSendResult({ ok: false, messageId: null, code: "EMAIL_PROVIDER_RATE_LIMITED", message: "busy", retryable: true });
    expect(await sendTestEmail(TENANT, "resend_send", "owner@acme.com", ACTOR, world.deps)).toMatchObject({
      status: "failed",
      code: "EMAIL_PROVIDER_RATE_LIMITED",
    });
  });

  it("refuses an invalid recipient and a route that is not ready", async () => {
    expect(await sendTestEmail(TENANT, "resend_send", "bad", ACTOR, world.deps)).toMatchObject({ status: "refused" });
    readyRoute("resend_send", { active: true, health: "degraded" });
    expect(await sendTestEmail(TENANT, "resend_send", "owner@acme.com", ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "ROUTE_NOT_READY",
    });
  });

  it("lets the platform tenant test its own route without company settings", async () => {
    world.settings.clear();
    world.states.set(rowKey("platform", "platform_resend_send"), stateRow({ tenantId: "platform", connectionKey: "platform_resend_send", health: "ready", active: true, lastVerifiedAt: new Date(T0).toISOString() }));
    world.setSendResult({
      ok: true,
      messageId: "m",
      providerMessageId: "p",
      rfcMessageId: "r",
      transport: "resend",
      connectionKey: "platform_resend_send",
      usedPlatformFallback: true,
    });
    expect(await sendTestEmail("platform", "platform_resend_send", "ops@acme.com", ACTOR, world.deps)).toMatchObject({
      status: "sent",
      connectionKey: "platform_resend_send",
    });
  });
});

describe("SMTP send mailboxes", () => {
  const BOX_A = "11111111-2222-4333-8444-555555555555";
  const BOX_B = "66666666-7777-4888-8999-aaaaaaaaaaaa";

  function draft(username: string, password: string) {
    return {
      smtp: { host: "smtp.hostinger.com", port: 465, username, password: { action: "replace" as const, value: password } },
      fromEmail: username,
      fromName: username,
      replyTo: username,
    };
  }

  it("keeps each SMTP mailbox's settings and credentials apart, even for the same provider", async () => {
    const first = await saveConnectionDraft(TENANT, `smtp_send:${BOX_A}`, draft("info@acme.test", "pw-a"), ACTOR, world.deps);
    const second = await saveConnectionDraft(TENANT, `smtp_send:${BOX_B}`, draft("moiz@acme.test", "pw-b"), ACTOR, world.deps);

    expect(first.status).toBe("saved");
    expect(second.status).toBe("saved");
    expect(world.smtpMailboxes.get(rowKey(TENANT, BOX_A))).toMatchObject({ username: "info@acme.test", password: "pw-a" });
    expect(world.smtpMailboxes.get(rowKey(TENANT, BOX_B))).toMatchObject({ username: "moiz@acme.test", password: "pw-b" });
    // The company SMTP provider row is untouched by mailboxes.
    expect(world.companyProviders.get(rowKey(TENANT, "smtp"))).toBeUndefined();
    expect(world.states.get(rowKey(TENANT, `smtp_send:${BOX_A}`))).toMatchObject({
      health: "needs_verification",
      outboundIdentityEmail: "info@acme.test",
      outboundIdentityName: "info@acme.test",
      replyToEmail: "info@acme.test",
    });
    expect(world.states.get(rowKey(TENANT, `smtp_send:${BOX_B}`))).toMatchObject({ outboundIdentityEmail: "moiz@acme.test" });
  });

  it("disconnecting one SMTP mailbox clears only that mailbox", async () => {
    await saveConnectionDraft(TENANT, `smtp_send:${BOX_A}`, draft("info@acme.test", "pw-a"), ACTOR, world.deps);
    await saveConnectionDraft(TENANT, `smtp_send:${BOX_B}`, draft("moiz@acme.test", "pw-b"), ACTOR, world.deps);

    const result = await disconnectRoute(TENANT, `smtp_send:${BOX_A}`, ACTOR, world.deps);

    expect(result.status).toBe("disconnected");
    expect(world.smtpMailboxes.has(rowKey(TENANT, BOX_A))).toBe(false);
    expect(world.smtpMailboxes.get(rowKey(TENANT, BOX_B))).toMatchObject({ username: "moiz@acme.test" });
    expect(world.states.get(rowKey(TENANT, `smtp_send:${BOX_A}`))).toMatchObject({ health: "not_configured", outboundIdentityName: "", replyToEmail: "" });
    expect(world.states.get(rowKey(TENANT, `smtp_send:${BOX_B}`))).toMatchObject({ health: "needs_verification", outboundIdentityEmail: "moiz@acme.test" });
  });
});
