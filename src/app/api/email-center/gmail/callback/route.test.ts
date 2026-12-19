import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { savePendingOauthState } from "@/lib/email-center/oauth/state";
import { createFakeDb, type FakeDb } from "@/lib/email-center/oauth/test-db";

import { GET } from "./route";

const routeState = vi.hoisted(() => ({
  client: undefined as unknown,
  session: null as null | "unauthorized" | { keys: string[] },
  tenantId: "tenant-a" as string | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => routeState.client,
}));

vi.mock("@/lib/tenant-scope", () => ({
  currentTenantId: async () => routeState.tenantId,
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => {
    if (routeState.session === null || routeState.session === "unauthorized") {
      throw new Error("Unauthorized");
    }
    return {
      user: { id: "user-1", name: "Owner", email: "admin@acme.test", role: "admin", tenantId: "tenant-a" },
      permissions: {
        keys: new Set(routeState.session.keys),
        isSuperadminBypass: false,
      },
    };
  },
}));

const ALLOWED_KEYS = ["settings.email.settings"];
const KEY_BYTES = Buffer.alloc(32, 5).toString("base64");
const NOW = new Date("2026-11-07T10:00:00.000Z");
const STATE = "state-abc";
const VERIFIER = "verifier-123";
const CALLBACK = "https://erp.example.com/api/email-center/gmail/callback";

let db: FakeDb;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function seedPending(options: { state?: string; now?: Date } = {}): Promise<void> {
  await savePendingOauthState(
    {
      tenantId: "tenant-a",
      createdBy: "user-1",
      state: options.state ?? STATE,
      codeVerifier: VERIFIER,
      now: options.now ?? NOW,
    },
    db.client,
  );
}

function callback(query: Record<string, string>, cookie: string | null = STATE): NextRequest {
  const url = new URL(CALLBACK);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const headers: Record<string, string> = {};
  if (cookie !== null) headers.cookie = `email_gmail_oauth_state=${cookie}`;
  return new NextRequest(url, { headers });
}

function resultCode(location: string | null): string | null {
  return new URL(location ?? "https://x.invalid").searchParams.get("code");
}

beforeEach(() => {
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "client-id");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "client-secret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://erp.example.com");
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", KEY_BYTES);
  db = createFakeDb();
  routeState.client = db.client;
  routeState.tenantId = "tenant-a";
  routeState.session = { keys: ALLOWED_KEYS };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("GET /api/email-center/gmail/callback", () => {
  it("exchanges the code with the PKCE verifier, stores the grant, and redirects with connected", async () => {
    await seedPending();
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "access-1", expires_in: 3599, refresh_token: "refresh-1", scope: "openid email" }),
      )
      .mockResolvedValueOnce(jsonResponse({ email: "Owner@Acme.Test" }));

    const response = await GET(callback({ code: "auth-code", state: STATE }));

    expect(response.headers.get("location")).toBe(
      "https://erp.example.com/settings/email?email_oauth=connected&provider=gmail",
    );
    const tokenBody = new URLSearchParams(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(tokenBody.get("code_verifier")).toBe(VERIFIER);
    expect(tokenBody.get("code")).toBe("auth-code");

    expect(db.tables.EmailOauthConnection).toEqual([
      expect.objectContaining({ tenantId: "tenant-a", status: "active", accountEmail: "owner@acme.test" }),
    ]);
    expect(db.tables.EmailOauthPendingState).toHaveLength(0);
    expect(response.headers.get("set-cookie")).toContain("email_gmail_oauth_state=;");
  });

  it("rejects a state cookie that does not match the returned state", async () => {
    await seedPending();
    const response = await GET(callback({ code: "auth-code", state: STATE }, "other-state"));
    expect(resultCode(response.headers.get("location"))).toBe("state_invalid");
    expect(response.headers.get("location")).toContain("email_oauth=error");
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(db.tables.EmailOauthPendingState).toHaveLength(1);
  });

  it("rejects a state that was never stored", async () => {
    const response = await GET(callback({ code: "auth-code", state: "unknown" }, "unknown"));
    expect(resultCode(response.headers.get("location"))).toBe("state_invalid");
  });

  it("rejects an expired state", async () => {
    await seedPending({ now: new Date(NOW.getTime() - 11 * 60 * 1000) });
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("state_expired");
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("maps a Google error (for example a cancelled consent) to google_error", async () => {
    const response = await GET(callback({ error: "access_denied" }));
    expect(resultCode(response.headers.get("location"))).toBe("google_error");
  });

  it("maps a grant without a refresh token to no_refresh_token", async () => {
    await seedPending();
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ access_token: "access-1", expires_in: 3599 }));
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("no_refresh_token");
    expect(db.tables.EmailOauthConnection ?? []).toHaveLength(0);
  });

  it("maps a rejected code exchange to exchange_failed", async () => {
    await seedPending();
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, 400));
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("exchange_failed");
  });

  it("maps a missing Google client to config_missing", async () => {
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "");
    await seedPending();
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("config_missing");
  });

  it("maps a missing encryption key to encryption_missing", async () => {
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", "");
    await seedPending();
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("encryption_missing");
  });

  it("maps a failed save after Google approval to save_failed", async () => {
    await seedPending();
    db.failNext("EmailOauthConnection", "insert", "db down");
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ access_token: "access-1", expires_in: 3599, refresh_token: "refresh-1" }))
      .mockResolvedValueOnce(jsonResponse({ email: "owner@acme.test" }));
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("save_failed");
  });

  it("maps a session without settings.email.settings to not_permitted and keeps the pending state", async () => {
    await seedPending();
    routeState.session = { keys: [] };
    const response = await GET(callback({ code: "auth-code", state: STATE }));
    expect(resultCode(response.headers.get("location"))).toBe("not_permitted");
    expect(db.tables.EmailOauthPendingState).toHaveLength(1);
  });
});
