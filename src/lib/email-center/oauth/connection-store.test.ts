import { beforeEach, describe, expect, it, vi } from "vitest";

import { decryptEmailCredentials } from "@/lib/email-center/secrets";

const revoke = vi.hoisted(() => vi.fn<(token: string) => Promise<boolean>>(async () => true));

vi.mock("./google", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./google")>()),
  revokeGoogleGrant: revoke,
}));

import {
  disconnectGmail,
  loadGmailTokens,
  markGmailAuthExpired,
  saveGmailConnection,
  type EmailOauthActor,
} from "./connection-store";
import { createFakeDb, type FakeDb } from "./test-db";

const ACTOR: EmailOauthActor = { userId: "user-1", email: "admin@acme.test" };
const TOKENS = {
  refreshToken: "refresh-plain-123",
  accessToken: "access-plain-456",
  accessTokenExpiresAt: Date.parse("2026-11-07T11:00:00.000Z"),
};

let db: FakeDb;

beforeEach(() => {
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
  db = createFakeDb();
});

function connectionRows(): Array<Record<string, unknown>> {
  return db.tables.EmailOauthConnection ?? [];
}

function stateFor(key: string): Record<string, unknown> | undefined {
  return (db.tables.EmailConnectionState ?? []).find((row) => row.connectionKey === key);
}

describe("saveGmailConnection", () => {
  it("encrypts both tokens, keeps one active row, and marks both readiness rows as needing verification", async () => {
    db = createFakeDb({
      EmailOauthConnection: [
        {
          id: "old-1",
          tenantId: "tenant-a",
          provider: "gmail",
          status: "active",
          refreshTokenEncrypted: "old-cipher",
          accessTokenEncrypted: "old-cipher",
          accountEmail: "old@acme.test",
          scopes: [],
        },
      ],
    });

    await saveGmailConnection("tenant-a", TOKENS, "Owner@Acme.Test", ["https://mail.google.com/"], ACTOR, db.client);

    const previous = connectionRows().find((row) => row.id === "old-1");
    expect(previous).toMatchObject({ status: "revoked", refreshTokenEncrypted: "", accessTokenEncrypted: "" });

    const active = connectionRows().filter((row) => row.status === "active");
    expect(active).toHaveLength(1);
    const row = active[0] ?? {};
    expect(row.accountEmail).toBe("owner@acme.test");
    expect(String(row.refreshTokenEncrypted)).not.toContain("refresh-plain-123");
    expect(String(row.accessTokenEncrypted)).not.toContain("access-plain-456");
    expect(decryptEmailCredentials<string>(String(row.refreshTokenEncrypted))).toBe("refresh-plain-123");

    expect(stateFor("gmail_send")).toMatchObject({
      health: "ready",
      redactedIdentity: "owner@acme.test",
      outboundIdentityEmail: "owner@acme.test",
      capabilities: ["send"],
      failureCode: "",
    });
    expect(stateFor("gmail_mailbox")).toMatchObject({
      health: "ready",
      redactedIdentity: "owner@acme.test",
      capabilities: ["mailbox_read"],
    });
  });

  it("round-trips the stored tokens through loadGmailTokens", async () => {
    await saveGmailConnection("tenant-a", TOKENS, "owner@acme.test", ["openid"], ACTOR, db.client);

    const stored = await loadGmailTokens("tenant-a", db.client);
    expect(stored).toMatchObject({
      accountEmail: "owner@acme.test",
      scopes: ["openid"],
      refreshToken: "refresh-plain-123",
      accessToken: "access-plain-456",
      accessTokenExpiresAt: TOKENS.accessTokenExpiresAt,
    });
  });

  it("returns null from loadGmailTokens for a tenant without a grant", async () => {
    await expect(loadGmailTokens("tenant-none", db.client)).resolves.toBeNull();
  });
});

describe("disconnectGmail", () => {
  it("clears tokens, revokes the grant, and resets both readiness rows", async () => {
    await saveGmailConnection("tenant-a", TOKENS, "owner@acme.test", ["openid"], ACTOR, db.client);

    const hadActive = await disconnectGmail("tenant-a", ACTOR, db.client);

    expect(hadActive).toBe(true);
    expect(connectionRows()).toEqual([
      expect.objectContaining({
        status: "revoked",
        refreshTokenEncrypted: "",
        accessTokenEncrypted: "",
        accessTokenExpiresAt: null,
      }),
    ]);
    await expect(loadGmailTokens("tenant-a", db.client)).resolves.toBeNull();

    for (const key of ["gmail_send", "gmail_mailbox"]) {
      expect(stateFor(key)).toMatchObject({
        health: "not_configured",
        active: false,
        redactedIdentity: "",
        credentialFingerprint: "",
        failureCode: "",
      });
    }
  });

  it("reports false when there was no active grant", async () => {
    await expect(disconnectGmail("tenant-a", ACTOR, db.client)).resolves.toBe(false);
  });

  it("asks Google to revoke the grant with its refresh token", async () => {
    await saveGmailConnection("tenant-a", TOKENS, "owner@acme.test", ["openid"], ACTOR, db.client);
    revoke.mockClear();

    await disconnectGmail("tenant-a", ACTOR, db.client);

    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("refresh-plain-123");
  });

  it("still clears the local grant when Google does not confirm the revoke", async () => {
    await saveGmailConnection("tenant-a", TOKENS, "owner@acme.test", ["openid"], ACTOR, db.client);
    revoke.mockResolvedValueOnce(false);

    await expect(disconnectGmail("tenant-a", ACTOR, db.client)).resolves.toBe(true);

    await expect(loadGmailTokens("tenant-a", db.client)).resolves.toBeNull();
    expect(stateFor("gmail_send")).toMatchObject({ health: "not_configured" });
  });
});

describe("markGmailAuthExpired", () => {
  it("revokes the grant and blocks both readiness rows with AUTH_EXPIRED", async () => {
    await saveGmailConnection("tenant-a", TOKENS, "owner@acme.test", ["openid"], ACTOR, db.client);

    await markGmailAuthExpired("tenant-a", db.client);

    expect(connectionRows()[0]).toMatchObject({ status: "revoked", refreshTokenEncrypted: "" });
    for (const key of ["gmail_send", "gmail_mailbox"]) {
      expect(stateFor(key)).toMatchObject({ health: "blocked", failureCode: "AUTH_EXPIRED" });
      expect(String(stateFor(key)?.failureMessage)).toMatch(/Reconnect/);
    }
  });
});
