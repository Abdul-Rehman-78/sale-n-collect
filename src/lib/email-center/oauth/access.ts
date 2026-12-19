import "server-only";

import type { GmailAccess } from "@/lib/email-center/engine/resolve-route";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";

import {
  isGmailConnectionKey,
  loadGmailTokens,
  markGmailAuthExpired,
  saveRefreshedGmailTokens,
} from "./connection-store";
import { GoogleOAuthError, refreshAccessToken, type GoogleTokenResponse } from "./google";

/** A stored access token is reused only while it has at least this long left. */
export const ACCESS_TOKEN_SAFETY_MARGIN_MS = 5 * 60 * 1000;

/**
 * Gmail access for the send gateway (SendGatewayDeps.gmailAccess).
 *
 * Returns null when the company has no active Gmail grant, when allowGmailOAuth is off, or when
 * a token cannot be produced. A rejected grant (invalid_grant) marks both Gmail readiness rows
 * blocked with AUTH_EXPIRED. Transient failures (timeouts, 5xx) return null and change nothing,
 * so a later send can succeed without a reconnect.
 */
export async function getGmailAccess(tenantId: string, connectionKey: string): Promise<GmailAccess | null> {
  const tenant = tenantId.trim();
  if (!tenant || !isGmailConnectionKey(connectionKey)) return null;

  try {
    const settings = await createSettingsStore().getCompanySettings(tenant);
    if (settings && !settings.allowGmailOAuth) return null;

    const stored = await loadGmailTokens(tenant);
    if (!stored || !stored.accountEmail) return null;

    const now = Date.now();
    if (
      stored.accessToken &&
      stored.accessTokenExpiresAt !== null &&
      stored.accessTokenExpiresAt - ACCESS_TOKEN_SAFETY_MARGIN_MS > now
    ) {
      return { accountEmail: stored.accountEmail, accessToken: stored.accessToken, scopes: stored.scopes };
    }

    let refreshed: GoogleTokenResponse;
    try {
      refreshed = await refreshAccessToken(stored.refreshToken);
    } catch (err) {
      if (err instanceof GoogleOAuthError && err.code === "invalid_grant") {
        await markGmailAuthExpired(tenant);
        return null;
      }
      console.warn(
        `[email-center/oauth] Gmail token refresh skipped: ${err instanceof GoogleOAuthError ? err.code : "error"}`,
      );
      return null;
    }

    await saveRefreshedGmailTokens({
      tenantId: tenant,
      connectionId: stored.connectionId,
      accessToken: refreshed.access_token,
      accessTokenExpiresAt: now + refreshed.expires_in * 1000,
      ...(refreshed.refresh_token ? { refreshToken: refreshed.refresh_token } : {}),
    });
    return { accountEmail: stored.accountEmail, accessToken: refreshed.access_token, scopes: stored.scopes };
  } catch (err) {
    console.warn(`[email-center/oauth] Gmail access unavailable: ${err instanceof Error ? err.name : "error"}`);
    return null;
  }
}
