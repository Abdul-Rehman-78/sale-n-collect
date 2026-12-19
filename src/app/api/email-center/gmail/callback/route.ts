import { NextRequest, NextResponse } from "next/server";

import {
  GMAIL_OAUTH_SCOPES,
  getGoogleOAuthConfig,
  isEmailEncryptionConfigured,
  type GoogleOAuthConfig,
} from "@/lib/email-center/oauth/config";
import { saveGmailConnection } from "@/lib/email-center/oauth/connection-store";
import { exchangeCode, fetchAccountEmail, type GoogleTokenResponse } from "@/lib/email-center/oauth/google";
import {
  authorizeEmailOauth,
  clearStateCookie,
  GMAIL_STATE_COOKIE,
  settingsRedirect,
} from "@/lib/email-center/oauth/http";
import type { EmailOauthErrorCode } from "@/lib/email-center/oauth/messages";
import { consumePendingOauthState, OauthStateError } from "@/lib/email-center/oauth/state";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Redirects to Email settings with an error code, and clears the state cookie. */
function failure(request: NextRequest, code: EmailOauthErrorCode): NextResponse {
  const response = settingsRedirect(request, { email_oauth: "error", provider: "gmail", code });
  clearStateCookie(response);
  return response;
}

/**
 * Google redirects here after consent. Every path ends in a redirect with a visible result:
 * success (?email_oauth=connected) or an error code (?email_oauth=error&code=...).
 */
async function handleGET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return failure(request, "google_error");

  const gate = await authorizeEmailOauth();
  if (!gate.ok) return failure(request, gate.code);

  const state = params.get("state") ?? "";
  const cookieState = request.cookies.get(GMAIL_STATE_COOKIE)?.value ?? "";
  if (!state || !cookieState || state !== cookieState) return failure(request, "state_invalid");

  const code = params.get("code")?.trim() ?? "";
  if (!code) return failure(request, "exchange_failed");

  let config: GoogleOAuthConfig;
  try {
    config = getGoogleOAuthConfig();
  } catch {
    return failure(request, "config_missing");
  }
  if (!isEmailEncryptionConfigured()) return failure(request, "encryption_missing");

  let pending: Awaited<ReturnType<typeof consumePendingOauthState>>;
  try {
    pending = await consumePendingOauthState({ state, tenantId: gate.tenantId });
  } catch (err) {
    if (err instanceof OauthStateError) return failure(request, err.code);
    return failure(request, "save_failed");
  }
  // The state must have been started by the same signed-in user.
  if (pending.createdBy && pending.createdBy !== gate.userId) return failure(request, "state_invalid");

  let tokens: GoogleTokenResponse;
  try {
    tokens = await exchangeCode({ code, codeVerifier: pending.codeVerifier, config });
  } catch {
    return failure(request, "exchange_failed");
  }
  if (!tokens.refresh_token) return failure(request, "no_refresh_token");

  let accountEmail: string;
  try {
    accountEmail = await fetchAccountEmail(tokens.access_token);
  } catch {
    return failure(request, "exchange_failed");
  }

  const scopes = tokens.scope ? tokens.scope.split(" ").filter(Boolean) : [...GMAIL_OAUTH_SCOPES];
  try {
    await saveGmailConnection(
      gate.tenantId,
      {
        refreshToken: tokens.refresh_token,
        accessToken: tokens.access_token,
        accessTokenExpiresAt: Date.now() + tokens.expires_in * 1000,
      },
      accountEmail,
      scopes,
      { userId: gate.userId, email: gate.userEmail },
    );
  } catch {
    return failure(request, "save_failed");
  }

  const response = settingsRedirect(request, { email_oauth: "connected", provider: "gmail" });
  clearStateCookie(response);
  return response;
}

export const GET = meterRoute("api:email-center/gmail/callback GET", handleGET);
