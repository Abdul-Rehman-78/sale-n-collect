import type { Messages } from "@/lib/i18n/types";

/** Email control center copy for the Gmail OAuth workstream (Roman Urdu). Keys mirror the -en module. */
export const EMAIL_CENTER_OAUTH_UR: Messages = {
  "email.oauth.error.signed_out": "Gmail jorne ke liye sign in karein.",
  "email.oauth.error.not_permitted": "Email settings tabdeel karne ki ijazat nahi hai.",
  "email.oauth.error.no_company": "Gmail jorne se pehle company muntakhib karein.",
  "email.oauth.error.gmail_disabled":
    "Is company ke liye Gmail connection band hai. Platform administrator se enable karwayen.",
  "email.oauth.error.invalid_connection": "Gmail connection ka naam ghalat hai. Email settings se dobara shuru karein.",
  "email.oauth.error.config_missing":
    "Is server par Google sign-in configure nahi hai. Administrator se GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET aur NEXT_PUBLIC_APP_URL set karwayen.",
  "email.oauth.error.encryption_missing":
    "Is server par token encryption configure nahi hai. Administrator se LLM_SECRETS_ENCRYPTION_KEY set karwayen.",
  "email.oauth.error.google_error":
    "Google ne connection mukammal nahi kiya. Shayad aap ne cancel kar diya. Dobara koshish karein.",
  "email.oauth.error.state_invalid": "Yeh sign-in request mail nahi khati. Email settings se dobara shuru karein.",
  "email.oauth.error.state_expired":
    "Yeh sign-in request 10 minute baad expire ho gayi. Email settings se dobara shuru karein.",
  "email.oauth.error.no_refresh_token":
    "Google ne offline access nahi diya. Dobara connect karein aur consent screen par tamam ijazat dein.",
  "email.oauth.error.exchange_failed": "Google ke saath sign-in mukammal nahi ho saka. Dobara koshish karein.",
  "email.oauth.error.save_failed": "Gmail connection save nahi ho saka. Dobara koshish karein.",
  "email.oauth.error.disconnect_failed": "Gmail disconnect nahi ho saka. Dobara koshish karein.",
  "email.oauth.success.connected": "Gmail connect ho gaya.",
  "email.oauth.success.disconnected": "Gmail disconnect ho gaya.",
  "email.oauth.backToSettings": "Email settings par wapas jayein",
};
