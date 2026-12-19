import "server-only";

import { encryptEmailCredentials } from "@/lib/email-center/secrets";

/** Provider value stored on EmailOauthConnection and EmailOauthPendingState rows. */
export const GMAIL_OAUTH_PROVIDER = "gmail" as const;

/** Path of the Gmail OAuth callback, appended to NEXT_PUBLIC_APP_URL. */
export const GMAIL_CALLBACK_PATH = "/api/email-center/gmail/callback";

/**
 * Scopes requested for the Gmail connection.
 *
 * https://mail.google.com/ grants IMAP and SMTP access (XOAUTH2). Google classifies it as a
 * restricted scope: production use needs Google's app verification. Development runs against a
 * test-mode OAuth app, where only listed test users can connect and refresh tokens expire after
 * seven days.
 */
export const GMAIL_OAUTH_SCOPES = ["https://mail.google.com/", "openid", "email", "profile"] as const;

export type GoogleOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

/** Thrown when the server is missing the Google OAuth client settings. */
export class EmailOauthConfigError extends Error {
  readonly code = "config_missing";

  constructor(message: string) {
    super(message);
    this.name = "EmailOauthConfigError";
  }
}

type EnvBag = Record<string, string | undefined>;

/** Reads the Google client and builds the redirect URI. Throws EmailOauthConfigError when unset. */
export function getGoogleOAuthConfig(env: EnvBag = process.env): GoogleOAuthConfig {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) {
    throw new EmailOauthConfigError("GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET are required.");
  }
  const origin = env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";
  if (!origin) {
    throw new EmailOauthConfigError("NEXT_PUBLIC_APP_URL is required to build the Gmail redirect URI.");
  }
  return { clientId, clientSecret, redirectUri: `${origin}${GMAIL_CALLBACK_PATH}` };
}

/**
 * True when tokens can be encrypted. LLM_SECRETS_ENCRYPTION_KEY is unset or malformed when false.
 * Probes the real encryption path so a bad key is reported the same way as a missing one.
 */
export function isEmailEncryptionConfigured(): boolean {
  try {
    encryptEmailCredentials("probe");
    return true;
  } catch {
    return false;
  }
}
