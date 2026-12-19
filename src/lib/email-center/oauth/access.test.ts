import { beforeEach, describe, expect, it, vi } from "vitest";

import { encryptEmailCredentials } from "@/lib/email-center/secrets";

import { createFakeDb, type FakeDb } from "./test-db";
import { getGmailAccess } from "./access";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

const NOW = Date.parse("2026-11-07T10:00:00.000Z");
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
let db: FakeDb;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function seedGrant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "conn-1",
    tenantId: "tenant-a",
    provider: "gmail",
    status: "active",
    refreshTokenEncrypted: encryptEmailCredentials("refresh-plain"),
    accessTokenEncrypted: encryptEmailCredentials("access-stored"),
    accessTokenExpiresAt: new Date(NOW + 60 * 60 * 1000).toISOString(),
    accountEmail: "owner@acme.test",
    scopes: ["https://mail.google.com/"],
    ...overrides,
  };
}

function gmailState(key: string): Record<string, unknown> | undefined {
  return (db.tables.EmailConnectionState ?? []).find((row) => row.connectionKey === key);
}

beforeEach(() => {
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "client-id");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "client-secret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://erp.example.com");
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  db = createFakeDb({
    EmailOauthConnection: [seedGrant()],
    EmailConnectionState: [
      { tenantId: "tenant-a", connectionKey: "gmail_send", health: "ready", active: true, failureCode: "" },
    ],
  });
  state.client = db.client;
});

describe("getGmailAccess", () => {
  it("reuses a stored access token that is still valid, without calling Google", async () => {
    await expect(getGmailAccess("tenant-a", "gmail_send")).resolves.toEqual({
      accountEmail: "owner@acme.test",
      accessToken: "access-stored",
      scopes: ["https://mail.google.com/"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes an access token inside the five-minute margin and stores the new one", async () => {
    db.tables.EmailOauthConnection[0] = seedGrant({
      accessTokenExpiresAt: new Date(NOW + 2 * 60 * 1000).toISOString(),
    });
    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "access-new", expires_in: 3600 }));

    const access = await getGmailAccess("tenant-a", "gmail_send");

    expect(access).toEqual({ accountEmail: "owner@acme.test", accessToken: "access-new", scopes: ["https://mail.google.com/"] });
    const body = new URLSearchParams(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-plain");

    const row = db.tables.EmailOauthConnection[0] ?? {};
    expect(row.accessTokenExpiresAt).toBe(new Date(NOW + 3600 * 1000).toISOString());
    expect(row.accessTokenEncrypted).not.toBe(seedGrant().accessTokenEncrypted);
    expect(JSON.stringify(row)).not.toContain("access-new");
  });

  it("blocks both Gmail readiness rows and returns null when Google reports invalid_grant", async () => {
    db.tables.EmailOauthConnection[0] = seedGrant({ accessTokenExpiresAt: null });
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, 400));

    await expect(getGmailAccess("tenant-a", "gmail_send")).resolves.toBeNull();

    expect(db.tables.EmailOauthConnection[0]).toMatchObject({ status: "revoked", refreshTokenEncrypted: "" });
    expect(gmailState("gmail_send")).toMatchObject({ health: "blocked", failureCode: "AUTH_EXPIRED" });
    expect(gmailState("gmail_mailbox")).toMatchObject({ health: "blocked", failureCode: "AUTH_EXPIRED" });
  });

  it("returns null without touching readiness on a transient network failure", async () => {
    db.tables.EmailOauthConnection[0] = seedGrant({ accessTokenExpiresAt: null });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(getGmailAccess("tenant-a", "gmail_send")).resolves.toBeNull();

    expect(db.tables.EmailOauthConnection[0]).toMatchObject({ status: "active" });
    expect(gmailState("gmail_send")).toMatchObject({ health: "ready", failureCode: "" });
  });

  it("returns null when allowGmailOAuth is off for the company", async () => {
    db.tables.CompanyEmailSettings = [{ tenantId: "tenant-a", allowGmailOAuth: false }];

    await expect(getGmailAccess("tenant-a", "gmail_send")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when the company has no active Gmail connection", async () => {
    db.tables.EmailOauthConnection = [];

    await expect(getGmailAccess("tenant-a", "gmail_send")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null for a connection key that is not a Gmail route", async () => {
    await expect(getGmailAccess("tenant-a", "resend_send")).resolves.toBeNull();
  });
});
