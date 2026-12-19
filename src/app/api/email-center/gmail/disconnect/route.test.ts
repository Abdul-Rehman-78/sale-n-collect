import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { saveGmailConnection } from "@/lib/email-center/oauth/connection-store";
import { createFakeDb, type FakeDb } from "@/lib/email-center/oauth/test-db";

import { POST } from "./route";

const routeState = vi.hoisted(() => ({
  client: undefined as unknown,
  session: null as null | "unauthorized" | { keys: string[] },
  tenantId: "tenant-a" as string | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => routeState.client,
}));

// Google's revoke endpoint is never called from tests.
vi.mock("@/lib/email-center/oauth/google", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email-center/oauth/google")>()),
  revokeGoogleGrant: async () => true,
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
const ACTOR = { userId: "user-1", email: "admin@acme.test" };

let db: FakeDb;

function disconnectRequest(): NextRequest {
  return new NextRequest("https://erp.example.com/api/email-center/gmail/disconnect", { method: "POST" });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  // Disconnect asks Google to revoke the grant. Keep the route test off the network.
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", KEY_BYTES);
  db = createFakeDb();
  routeState.client = db.client;
  routeState.tenantId = "tenant-a";
  routeState.session = { keys: ALLOWED_KEYS };
  await saveGmailConnection(
    "tenant-a",
    { refreshToken: "refresh-1", accessToken: "access-1", accessTokenExpiresAt: Date.now() + 3_600_000 },
    "owner@acme.test",
    ["openid"],
    ACTOR,
    db.client,
  );
});

describe("POST /api/email-center/gmail/disconnect", () => {
  it("clears tokens and both readiness rows, then redirects with disconnected", async () => {
    const response = await POST(disconnectRequest());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://erp.example.com/settings/email?email_oauth=disconnected&provider=gmail",
    );
    expect(db.tables.EmailOauthConnection.every((row) => row.status !== "active")).toBe(true);
    expect(db.tables.EmailOauthConnection.every((row) => row.refreshTokenEncrypted === "")).toBe(true);
    for (const row of db.tables.EmailConnectionState) {
      expect(row).toMatchObject({ health: "not_configured", active: false, redactedIdentity: "" });
    }
  });

  it("renders an HTML refusal without permission and leaves the grant in place", async () => {
    routeState.session = { keys: [] };
    const response = await POST(disconnectRequest());

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(db.tables.EmailOauthConnection[0]).toMatchObject({ status: "active" });
  });
});
