import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GMAIL_OAUTH_SCOPES, type GoogleOAuthConfig } from "./config";
import {
  buildAuthorizationUrl,
  exchangeCode,
  fetchAccountEmail,
  GoogleOAuthError,
  refreshAccessToken,
} from "./google";

const CONFIG: GoogleOAuthConfig = {
  clientId: "client-id",
  clientSecret: "client-secret",
  redirectUri: "https://erp.example.com/api/email-center/gmail/callback",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function bodyOf(call: number): URLSearchParams {
  const init = fetchMock.mock.calls[call]?.[1];
  return new URLSearchParams(String(init?.body ?? ""));
}

describe("buildAuthorizationUrl", () => {
  it("asks for offline access with forced consent and the PKCE challenge", () => {
    const url = new URL(
      buildAuthorizationUrl({ config: CONFIG, state: "state-1", codeChallenge: "challenge-1" }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("client-id");
    expect(url.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url.searchParams.get("state")).toBe("state-1");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-1");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe(GMAIL_OAUTH_SCOPES.join(" "));
  });
});

describe("exchangeCode", () => {
  it("sends the PKCE verifier with the authorization_code grant", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ access_token: "access-1", expires_in: 3599, refresh_token: "refresh-1", scope: "openid" }),
    );

    const tokens = await exchangeCode({ code: "auth-code", codeVerifier: "verifier-xyz", config: CONFIG });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://oauth2.googleapis.com/token");
    const body = bodyOf(0);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth-code");
    expect(body.get("code_verifier")).toBe("verifier-xyz");
    expect(body.get("redirect_uri")).toBe(CONFIG.redirectUri);
    expect(tokens).toMatchObject({ access_token: "access-1", refresh_token: "refresh-1", expires_in: 3599 });
  });

  it("surfaces Google's OAuth error code without carrying token material", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, 400));
    const err = await exchangeCode({ code: "bad", codeVerifier: "v", config: CONFIG }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GoogleOAuthError);
    expect(err).toMatchObject({ code: "invalid_grant", status: 400 });
  });

  it("reports an incomplete token response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ token_type: "Bearer" }));
    const err = await exchangeCode({ code: "c", codeVerifier: "v", config: CONFIG }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "invalid_response" });
  });

  it("gives up after the 10-second timeout", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        }),
    );
    const pending = exchangeCode({ code: "c", codeVerifier: "v", config: CONFIG }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(pending).resolves.toMatchObject({ code: "timeout" });
  });
});

describe("refreshAccessToken", () => {
  it("uses the refresh_token grant and returns a new access token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "access-2", expires_in: 3600 }));

    const tokens = await refreshAccessToken("refresh-1", CONFIG);

    const body = bodyOf(0);
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-1");
    expect(body.get("client_id")).toBe("client-id");
    expect(tokens.access_token).toBe("access-2");
    expect(tokens.refresh_token).toBeUndefined();
  });

  it("reports invalid_grant when the grant was revoked", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, 400));
    const err = await refreshAccessToken("revoked", CONFIG).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "invalid_grant" });
  });

  it("reports a network failure as a typed error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const err = await refreshAccessToken("refresh-1", CONFIG).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GoogleOAuthError);
    expect(err).toMatchObject({ code: "network" });
  });
});

describe("fetchAccountEmail", () => {
  it("reads the account address from userinfo with a bearer token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ email: "Owner@Acme.Test" }));
    await expect(fetchAccountEmail("access-1")).resolves.toBe("owner@acme.test");
    const init = fetchMock.mock.calls[0]?.[1];
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://openidconnect.googleapis.com/v1/userinfo");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer access-1");
  });

  it("fails when userinfo rejects the token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "invalid_token" }, 401));
    await expect(fetchAccountEmail("expired")).rejects.toMatchObject({ code: "userinfo_failed" });
  });
});
