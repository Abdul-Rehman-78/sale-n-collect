import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { codeChallengeS256 } from "@/lib/email-center/oauth/pkce";
import { createFakeDb } from "@/lib/email-center/oauth/test-db";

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

function request(query = "connectionKey=gmail_send"): NextRequest {
  return new NextRequest(`https://erp.example.com/api/email-center/gmail/start?${query}`);
}

beforeEach(() => {
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "client-id");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "client-secret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://erp.example.com");
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", KEY_BYTES);
  routeState.client = createFakeDb().client;
  routeState.tenantId = "tenant-a";
  routeState.session = { keys: ALLOWED_KEYS };
});

describe("GET /api/email-center/gmail/start", () => {
  it("renders an HTML refusal, not JSON, when the user lacks settings.email.settings", async () => {
    routeState.session = { keys: [] };
    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("You do not have permission to change email settings.");
    expect(html).toContain('href="/settings/email"');
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("renders an HTML refusal when signed out", async () => {
    routeState.session = "unauthorized";
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(await response.text()).toContain("Sign in to connect Gmail.");
  });

  it("refuses an unknown connection key", async () => {
    const response = await GET(request("connectionKey=resend_send"));
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("text/html");
  });

  it("refuses when the company has Gmail sign-in switched off", async () => {
    const db = createFakeDb({ CompanyEmailSettings: [{ tenantId: "tenant-a", allowGmailOAuth: false }] });
    routeState.client = db.client;
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(await response.text()).toContain("turned off for this company");
  });

  it("stores a pending state and redirects to Google with a state cookie on success", async () => {
    const db = createFakeDb();
    routeState.client = db.client;

    const response = await GET(request());

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://erp.example.com/api/email-center/gmail/callback",
    );
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");

    const state = location.searchParams.get("state") ?? "";
    expect(state.length).toBeGreaterThan(20);

    const pending = db.tables.EmailOauthPendingState[0] ?? {};
    expect(pending).toMatchObject({ state, tenantId: "tenant-a", provider: "gmail", createdBy: "user-1" });
    expect(location.searchParams.get("code_challenge")).toBe(codeChallengeS256(String(pending.codeVerifier)));

    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`email_gmail_oauth_state=${state}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toContain("Max-Age=600");
    expect(cookie).toContain("Path=/api/email-center/gmail");
  });

  it("renders an HTML page when Google client settings are missing", async () => {
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "");
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.text()).toContain("Google sign-in is not configured");
  });

  it("renders an HTML page when the token encryption key is missing", async () => {
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", "");
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.text()).toContain("LLM_SECRETS_ENCRYPTION_KEY");
  });
});
