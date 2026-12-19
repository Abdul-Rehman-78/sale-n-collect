import { beforeEach, describe, expect, it } from "vitest";

import { DIAGNOSTIC_CHALLENGE_HEADER, MAILBOX_SYNC_CHALLENGE_SUBJECT, detectChallenge } from "@/lib/email-center/inbound/challenge";
import type { ConnectionStateRow } from "@/lib/email-center/contracts";

import { runStage, type StageContext } from "./stage-runners";
import { buildMailboxSelfCheckMessage, createGmailMailboxSelfCheckSender } from "./self-check";
import { createFakeWorld, stateRow, T0, type FakeWorld } from "./test-fakes";

const TENANT = "acme-tenant";
const GMAIL_MAIL_SCOPES = ["https://mail.google.com/", "openid", "email"];

let world: FakeWorld;

beforeEach(() => {
  world = createFakeWorld();
});

function gmailMailboxRow(overrides: Partial<ConnectionStateRow> = {}): ConnectionStateRow {
  return stateRow({
    tenantId: TENANT,
    connectionKey: "gmail_mailbox",
    health: "needs_verification",
    capabilities: ["mailbox_read"],
    ...overrides,
  });
}

function useMailGrant(scopes: string[] = GMAIL_MAIL_SCOPES) {
  world.deps.gmailAccess = async () => ({ accountEmail: "owner@acme.com", accessToken: "ya29.secret-token", scopes });
}


function stageContext(connectionKey: string, row: ConnectionStateRow): StageContext {
  return { tenantId: TENANT, connectionKey, row, deps: world.deps, nowMs: T0 };
}

describe("self-check message", () => {
  it("carries the mailbox sync subject and the diagnostic header the challenge sink matches", () => {
    const message = buildMailboxSelfCheckMessage({ address: " Owner@Acme.com ", token: "tok-9" });

    expect(message.subject).toBe(MAILBOX_SYNC_CHALLENGE_SUBJECT);
    expect(message.headers[DIAGNOSTIC_CHALLENGE_HEADER]).toBe("tok-9");
    expect(message.from).toBe("owner@acme.com");
    expect(message.to).toEqual(["owner@acme.com"]);
    expect(detectChallenge({ subject: message.subject, headers: message.headers })).toEqual({
      kind: "resend_receiving",
      token: "tok-9",
    });
  });
});

describe("Gmail scope gate", () => {
  it("fails gmail_mailbox when the grant has only the send scope", async () => {
    useMailGrant(["https://www.googleapis.com/auth/gmail.send"]);
    const result = await runStage("gmail_scope", stageContext("gmail_mailbox", gmailMailboxRow()));
    expect(result).toMatchObject({ status: "failed", failureCode: "SCOPE_MISSING" });
  });

  it("passes gmail_mailbox with the full mail scope", async () => {
    useMailGrant(GMAIL_MAIL_SCOPES);
    const result = await runStage("gmail_scope", stageContext("gmail_mailbox", gmailMailboxRow()));
    expect(result.status).toBe("passed");
  });

  it("passes gmail_send with the send scope and fails it without one", async () => {
    const sendRow = gmailMailboxRow({ connectionKey: "gmail_send", capabilities: ["send"] });
    useMailGrant(["https://www.googleapis.com/auth/gmail.send"]);
    expect((await runStage("gmail_scope", stageContext("gmail_send", sendRow))).status).toBe("passed");

    useMailGrant(["openid", "email"]);
    expect(await runStage("gmail_scope", stageContext("gmail_send", sendRow))).toMatchObject({
      status: "failed",
      failureCode: "SCOPE_MISSING",
    });
  });

  it("fails closed when the grant reports no scopes at all", async () => {
    world.deps.gmailAccess = async () => ({ accountEmail: "owner@acme.com", accessToken: "ya29.secret-token" });
    const result = await runStage("gmail_scope", stageContext("gmail_mailbox", gmailMailboxRow()));
    expect(result).toMatchObject({ status: "failed", failureCode: "SCOPE_MISSING" });
  });
});

describe("sender", () => {
  it("sends from the connected account to itself through the injected transport", async () => {
    const seen: Array<{ credentials: unknown; to: string[]; token: string | undefined }> = [];
    const sender = createGmailMailboxSelfCheckSender(async (credentials, message) => {
      seen.push({ credentials, to: message.to, token: message.headers[DIAGNOSTIC_CHALLENGE_HEADER] });
      return {};
    });
    const result = await sender(TENANT, "tok-3", async () => ({
      accountEmail: "owner@acme.com",
      accessToken: "ya29.secret-token",
      scopes: GMAIL_MAIL_SCOPES,
    }));
    expect(result).toEqual({ ok: true });
    expect(seen).toEqual([
      { credentials: { accountEmail: "owner@acme.com", accessToken: "ya29.secret-token" }, to: ["owner@acme.com"], token: "tok-3" },
    ]);
  });

  it("maps an authentication refusal to AUTH_REJECTED without echoing the token", async () => {
    const sender = createGmailMailboxSelfCheckSender(async () => {
      throw Object.assign(new Error("Invalid credentials for ya29.secret-token"), { code: "EAUTH" });
    });
    const result = await sender(TENANT, "tok-3", async () => ({
      accountEmail: "owner@acme.com",
      accessToken: "ya29.secret-token",
      scopes: GMAIL_MAIL_SCOPES,
    }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failureCode).toBe("AUTH_REJECTED");
      expect(result.detail).not.toContain("ya29.secret-token");
    }
  });

  it("reports a missing Gmail access loader as a configuration failure", async () => {
    const result = await createGmailMailboxSelfCheckSender(async () => ({}))(TENANT, "tok-3", null);
    expect(result).toMatchObject({ ok: false, failureCode: "EMAIL_CONFIGURATION_REQUIRED" });
  });
});

