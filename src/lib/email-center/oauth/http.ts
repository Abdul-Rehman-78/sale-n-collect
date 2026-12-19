import "server-only";

import { NextResponse } from "next/server";

import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";
import { currentTenantId } from "@/lib/tenant-scope";

import { EMAIL_OAUTH_MESSAGES, type EmailOauthErrorCode } from "./messages";

export const EMAIL_SETTINGS_PATH = "/settings/email";

/** Connecting or disconnecting Gmail is an email-settings change. */
export const EMAIL_OAUTH_PERMISSION = "settings.email.settings" as PermissionKey;

/** Holds the OAuth state between start and callback. Scoped to the Gmail routes. */
export const GMAIL_STATE_COOKIE = "email_gmail_oauth_state";
export const GMAIL_STATE_COOKIE_PATH = "/api/email-center/gmail";
export const GMAIL_STATE_COOKIE_MAX_AGE_SECONDS = 600;

const REFUSAL_STATUS: Record<EmailOauthErrorCode, number> = {
  signed_out: 401,
  not_permitted: 403,
  gmail_disabled: 403,
  no_company: 400,
  invalid_connection: 400,
  config_missing: 503,
  encryption_missing: 503,
  google_error: 400,
  state_invalid: 400,
  state_expired: 400,
  no_refresh_token: 400,
  exchange_failed: 502,
  save_failed: 500,
  disconnect_failed: 500,
};

export type EmailOauthGate =
  | { ok: true; tenantId: string; userId: string; userEmail: string }
  | { ok: false; code: EmailOauthErrorCode };

/**
 * Session, permission and company checks shared by the three routes. Returns a code instead of
 * throwing, so every refusal can be rendered or redirected. Unexpected errors still throw.
 */
export async function authorizeEmailOauth(): Promise<EmailOauthGate> {
  let session: Awaited<ReturnType<typeof requireSessionPermissions>>;
  try {
    session = await requireSessionPermissions();
  } catch (err) {
    if (err instanceof Error && err.message === "Unauthorized") return { ok: false, code: "signed_out" };
    throw err;
  }
  if (!hasPermission(EMAIL_OAUTH_PERMISSION, session.permissions)) {
    return { ok: false, code: "not_permitted" };
  }
  const tenantId = await currentTenantId();
  if (!tenantId) return { ok: false, code: "no_company" };

  const settings = await createSettingsStore().getCompanySettings(tenantId);
  // A missing settings row means the column default applies, which allows Gmail.
  if (settings && !settings.allowGmailOAuth) return { ok: false, code: "gmail_disabled" };

  return { ok: true, tenantId, userId: session.user.id, userEmail: session.user.email };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Small HTML page for refusals that happen before any redirect. Never JSON. */
export function refusalPage(code: EmailOauthErrorCode): NextResponse {
  const message = escapeHtml(EMAIL_OAUTH_MESSAGES[code]);
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Gmail connection</title></head><body style="font-family:system-ui,sans-serif;padding:24px;line-height:1.5;max-width:560px;margin:0 auto"><h1 style="font-size:20px;margin:0 0 12px">Gmail connection</h1><p>${message}</p><p><a href="${EMAIL_SETTINGS_PATH}">Back to Email settings</a></p></body></html>`;
  return new NextResponse(html, {
    status: REFUSAL_STATUS[code],
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Redirect to /settings/email with query parameters. */
export function settingsRedirect(request: Request, params: Record<string, string>, status = 302): NextResponse {
  const query = new URLSearchParams(params).toString();
  return NextResponse.redirect(new URL(`${EMAIL_SETTINGS_PATH}?${query}`, request.url), status);
}

export function setStateCookie(response: NextResponse, state: string): void {
  response.cookies.set(GMAIL_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: GMAIL_STATE_COOKIE_PATH,
    maxAge: GMAIL_STATE_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearStateCookie(response: NextResponse): void {
  response.cookies.set(GMAIL_STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: GMAIL_STATE_COOKIE_PATH,
    maxAge: 0,
  });
}
