import type { Messages } from "@/lib/i18n/types";

/** Email control center copy for the Gmail OAuth workstream. Keys mirror the -en module. */
export const EMAIL_CENTER_OAUTH_EN: Messages = {
  "email.oauth.error.signed_out": "Sign in to connect Gmail.",
  "email.oauth.error.not_permitted": "You do not have permission to change email settings.",
  "email.oauth.error.no_company": "Choose a company before connecting Gmail.",
  "email.oauth.error.gmail_disabled":
    "Gmail connection is turned off for this company. Ask the platform administrator to enable it.",
  "email.oauth.error.invalid_connection": "Unknown Gmail connection. Start again from Email settings.",
  "email.oauth.error.config_missing":
    "Google sign-in is not configured on this server. Ask the administrator to set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET and NEXT_PUBLIC_APP_URL.",
  "email.oauth.error.encryption_missing":
    "Token encryption is not configured on this server. Ask the administrator to set LLM_SECRETS_ENCRYPTION_KEY.",
  "email.oauth.error.google_error": "Google did not finish the connection. It may have been cancelled. Try again.",
  "email.oauth.error.state_invalid": "This sign-in request does not match. Start again from Email settings.",
  "email.oauth.error.state_expired": "This sign-in request expired after 10 minutes. Start again from Email settings.",
  "email.oauth.error.no_refresh_token":
    "Google did not return offline access. Connect again and approve every permission when Google asks for consent.",
  "email.oauth.error.exchange_failed": "Could not complete sign-in with Google. Try again.",
  "email.oauth.error.save_failed": "Could not save the Gmail connection. Try again.",
  "email.oauth.error.disconnect_failed": "Could not disconnect Gmail. Try again.",
  "email.oauth.success.connected": "Gmail connected.",
  "email.oauth.success.disconnected": "Gmail disconnected.",
  "email.oauth.backToSettings": "Back to Email settings",
};
