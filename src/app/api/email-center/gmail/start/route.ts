import { NextRequest, NextResponse } from "next/server";

import {
  isEmailEncryptionConfigured,
  getGoogleOAuthConfig,
  GMAIL_OAUTH_SCOPES,
  type GoogleOAuthConfig,
} from "@/lib/email-center/oauth/config";
import { codeChallengeS256, generateCodeVerifier } from "@/lib/email-center/oauth/pkce";
import { isGmailConnectionKey } from "@/lib/email-center/oauth/connection-store";
import { buildAuthorizationUrl } from "@/lib/email-center/oauth/google";
import { authorizeEmailOauth, refusalPage, setStateCookie } from "@/lib/email-center/oauth/http";
import { generateOauthState, savePendingOauthState } from "@/lib/email-center/oauth/state";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Starts the Gmail consent flow for the current company. Refusals render an HTML page with the
 * reason; success stores the PKCE verifier in a single-use pending state and redirects to Google.
 */
async function handleGET(request: NextRequest) {
  const connectionKey = request.nextUrl.searchParams.get("connectionKey")?.trim() ?? "";
  if (!isGmailConnectionKey(connectionKey)) return refusalPage("invalid_connection");

  const gate = await authorizeEmailOauth();
  if (!gate.ok) return refusalPage(gate.code);

  let config: GoogleOAuthConfig;
  try {
    config = getGoogleOAuthConfig();
  } catch {
    return refusalPage("config_missing");
  }
  if (!isEmailEncryptionConfigured()) return refusalPage("encryption_missing");

  const codeVerifier = generateCodeVerifier();
  const state = generateOauthState();
  try {
    await savePendingOauthState({
      tenantId: gate.tenantId,
      createdBy: gate.userId,
      state,
      codeVerifier,
    });
  } catch {
    return refusalPage("save_failed");
  }

  const response = NextResponse.redirect(
    buildAuthorizationUrl({
      config,
      state,
      codeChallenge: codeChallengeS256(codeVerifier),
      scopes: GMAIL_OAUTH_SCOPES,
    }),
  );
  setStateCookie(response, state);
  return response;
}

export const GET = meterRoute("api:email-center/gmail/start GET", handleGET);
