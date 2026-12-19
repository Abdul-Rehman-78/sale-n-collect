/**
 * Outcome codes for the Gmail connect and disconnect routes, with plain-English copy.
 *
 * Every outcome redirects to /settings/email with a machine code (?code=...) or a success flag
 * (?email_oauth=connected|disconnected). The settings page shows the copy for the code, so no
 * outcome is silent. Refusals that happen before any redirect render the same copy on an HTML page.
 */

export const EMAIL_OAUTH_ERROR_CODES = [
  "signed_out",
  "not_permitted",
  "no_company",
  "gmail_disabled",
  "invalid_connection",
  "config_missing",
  "encryption_missing",
  "google_error",
  "state_invalid",
  "state_expired",
  "no_refresh_token",
  "exchange_failed",
  "save_failed",
  "disconnect_failed",
] as const;

export type EmailOauthErrorCode = (typeof EMAIL_OAUTH_ERROR_CODES)[number];

export const EMAIL_OAUTH_SUCCESS_KINDS = ["connected", "disconnected"] as const;
export type EmailOauthSuccessKind = (typeof EMAIL_OAUTH_SUCCESS_KINDS)[number];

/** Type guard for the code query parameter read back by the settings page. */
export function isEmailOauthErrorCode(value: string): value is EmailOauthErrorCode {
  return (EMAIL_OAUTH_ERROR_CODES as readonly string[]).includes(value);
}

export const EMAIL_OAUTH_MESSAGES: Record<EmailOauthErrorCode, string> = {
  signed_out: "Sign in to connect Gmail.",
  not_permitted: "You do not have permission to change email settings.",
  no_company: "Choose a company before connecting Gmail.",
  gmail_disabled: "Gmail connection is turned off for this company. Ask the platform administrator to enable it.",
  invalid_connection: "Unknown Gmail connection. Start again from Email settings.",
  config_missing:
    "Google sign-in is not configured on this server. Ask the administrator to set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET and NEXT_PUBLIC_APP_URL.",
  encryption_missing:
    "Token encryption is not configured on this server. Ask the administrator to set LLM_SECRETS_ENCRYPTION_KEY.",
  google_error: "Google did not finish the connection. It may have been cancelled. Try again.",
  state_invalid: "This sign-in request does not match. Start again from Email settings.",
  state_expired: "This sign-in request expired after 10 minutes. Start again from Email settings.",
  no_refresh_token:
    "Google did not return offline access. Connect again and approve every permission when Google asks for consent.",
  exchange_failed: "Could not complete sign-in with Google. Try again.",
  save_failed: "Could not save the Gmail connection. Try again.",
  disconnect_failed: "Could not disconnect Gmail. Try again.",
};

export const EMAIL_OAUTH_SUCCESS_MESSAGES: Record<EmailOauthSuccessKind, string> = {
  connected: "Gmail connected.",
  disconnected: "Gmail disconnected.",
};

/** Copy for any code from a query string, with a generic fallback for unknown values. */
export function emailOauthMessage(code: string): string {
  if (isEmailOauthErrorCode(code)) return EMAIL_OAUTH_MESSAGES[code];
  return "Something went wrong with the Gmail connection. Try again.";
}
