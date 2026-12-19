import "server-only";

import { GMAIL_OAUTH_SCOPES, getGoogleOAuthConfig, type GoogleOAuthConfig } from "./config";

export const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
export const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Failure talking to Google. `code` is Google's OAuth error (for example invalid_grant) or one of
 * timeout, network, invalid_response, userinfo_failed. Never carries token material.
 */
export class GoogleOAuthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "GoogleOAuthError";
    this.code = code;
    this.status = status;
  }
}

export type GoogleTokenResponse = {
  access_token: string;
  /** Lifetime of access_token in seconds. */
  expires_in: number;
  /** Present on the authorization_code grant when consent was granted offline. */
  refresh_token?: string;
  scope?: string;
  token_type?: string;
};

export type BuildAuthorizationUrlInput = {
  config: GoogleOAuthConfig;
  state: string;
  codeChallenge: string;
  scopes?: readonly string[];
};

/** Google consent URL. Offline access and forced consent make a refresh token come back. */
export function buildAuthorizationUrl(input: BuildAuthorizationUrlInput): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  const scopes = input.scopes ?? GMAIL_OAUTH_SCOPES;
  url.searchParams.set("client_id", input.config.clientId);
  url.searchParams.set("redirect_uri", input.config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("state", input.state);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

type JsonResult = { ok: boolean; status: number; payload: Record<string, unknown> };

/** One request with a timeout covering the response body. Non-JSON bodies parse to {}. */
async function requestJson(url: string, init: RequestInit): Promise<JsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GOOGLE_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    const text = await response.text();
    let payload: Record<string, unknown> = {};
    try {
      const parsed: unknown = text ? JSON.parse(text) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = {};
    }
    return { ok: response.ok, status: response.status, payload };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    throw new GoogleOAuthError(aborted ? "timeout" : "network", 0, "Google did not respond.");
  } finally {
    clearTimeout(timer);
  }
}

function tokenEndpointError(result: JsonResult): GoogleOAuthError {
  const code = typeof result.payload.error === "string" && result.payload.error ? result.payload.error : "http_error";
  return new GoogleOAuthError(code, result.status, `Google token request failed (${code}).`);
}

function parseTokenResponse(result: JsonResult): GoogleTokenResponse {
  if (!result.ok) throw tokenEndpointError(result);
  const { access_token: accessToken, expires_in: expiresIn } = result.payload;
  if (typeof accessToken !== "string" || !accessToken || typeof expiresIn !== "number" || !Number.isFinite(expiresIn)) {
    throw new GoogleOAuthError("invalid_response", result.status, "Google token response was incomplete.");
  }
  const refreshToken = typeof result.payload.refresh_token === "string" ? result.payload.refresh_token : undefined;
  const scope = typeof result.payload.scope === "string" ? result.payload.scope : undefined;
  const tokenType = typeof result.payload.token_type === "string" ? result.payload.token_type : undefined;
  return {
    access_token: accessToken,
    expires_in: expiresIn,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
    ...(scope ? { scope } : {}),
    ...(tokenType ? { token_type: tokenType } : {}),
  };
}

/** Exchanges the authorization code for tokens, proving possession of the PKCE verifier. */
export async function exchangeCode(input: {
  code: string;
  codeVerifier: string;
  config?: GoogleOAuthConfig;
}): Promise<GoogleTokenResponse> {
  const config = input.config ?? getGoogleOAuthConfig();
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    code_verifier: input.codeVerifier,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
  });
  const result = await requestJson(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: body.toString(),
  });
  return parseTokenResponse(result);
}

/** Mints a new access token from a stored refresh token. invalid_grant means the grant is gone. */
export async function refreshAccessToken(
  refreshToken: string,
  config: GoogleOAuthConfig = getGoogleOAuthConfig(),
): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  const result = await requestJson(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: body.toString(),
  });
  return parseTokenResponse(result);
}

/**
 * Asks Google to revoke a grant (the refresh token revokes the whole grant). Best-effort:
 * resolves false on any failure, never throws, and never puts the token into a message.
 */
export async function revokeGoogleGrant(token: string): Promise<boolean> {
  try {
    const result = await requestJson(GOOGLE_REVOKE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ token }).toString(),
    });
    return result.ok;
  } catch {
    return false;
  }
}

/** Account address behind an access token (OpenID userinfo). Returned lowercased. */
export async function fetchAccountEmail(accessToken: string): Promise<string> {
  const result = await requestJson(GOOGLE_USERINFO_ENDPOINT, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  if (!result.ok) {
    throw new GoogleOAuthError("userinfo_failed", result.status, "Google did not return the account profile.");
  }
  const raw = typeof result.payload.email === "string" ? result.payload.email.trim().toLowerCase() : "";
  if (!raw || !raw.includes("@")) {
    throw new GoogleOAuthError("userinfo_failed", result.status, "Google did not return an account email.");
  }
  return raw;
}
