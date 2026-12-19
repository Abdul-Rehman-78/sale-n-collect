import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EmailOauthConfigError,
  GMAIL_CALLBACK_PATH,
  GMAIL_OAUTH_SCOPES,
  getGoogleOAuthConfig,
  isEmailEncryptionConfigured,
} from "./config";

const VALID_KEY = Buffer.alloc(32, 7).toString("base64");

function captureError(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  return undefined;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Gmail OAuth scopes", () => {
  it("requests the full mail scope plus openid, email and profile", () => {
    expect([...GMAIL_OAUTH_SCOPES]).toEqual(["https://mail.google.com/", "openid", "email", "profile"]);
  });
});

describe("getGoogleOAuthConfig", () => {
  it("builds the redirect URI from NEXT_PUBLIC_APP_URL without a trailing slash", () => {
    const config = getGoogleOAuthConfig({
      GOOGLE_OAUTH_CLIENT_ID: " client-id ",
      GOOGLE_OAUTH_CLIENT_SECRET: "client-secret",
      NEXT_PUBLIC_APP_URL: "https://erp.example.com/",
    });
    expect(config).toEqual({
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: `https://erp.example.com${GMAIL_CALLBACK_PATH}`,
    });
    expect(config.redirectUri).toBe("https://erp.example.com/api/email-center/gmail/callback");
  });

  it("throws a typed error when the client id or secret is unset", () => {
    expect(() =>
      getGoogleOAuthConfig({ GOOGLE_OAUTH_CLIENT_SECRET: "s", NEXT_PUBLIC_APP_URL: "https://erp.example.com" }),
    ).toThrow(EmailOauthConfigError);
    const err = captureError(() =>
      getGoogleOAuthConfig({ GOOGLE_OAUTH_CLIENT_ID: "id", NEXT_PUBLIC_APP_URL: "https://erp.example.com" }),
    );
    expect(err).toBeInstanceOf(EmailOauthConfigError);
    expect((err as EmailOauthConfigError).code).toBe("config_missing");
  });

  it("throws when NEXT_PUBLIC_APP_URL is unset", () => {
    expect(() =>
      getGoogleOAuthConfig({ GOOGLE_OAUTH_CLIENT_ID: "id", GOOGLE_OAUTH_CLIENT_SECRET: "s" }),
    ).toThrow(EmailOauthConfigError);
  });
});

describe("isEmailEncryptionConfigured", () => {
  it("is false when LLM_SECRETS_ENCRYPTION_KEY is unset", () => {
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", "");
    expect(isEmailEncryptionConfigured()).toBe(false);
  });

  it("is false when the key does not decode to 32 bytes", () => {
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", "too-short");
    expect(isEmailEncryptionConfigured()).toBe(false);
  });

  it("is true for a valid 32-byte base64 key", () => {
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", VALID_KEY);
    expect(isEmailEncryptionConfigured()).toBe(true);
  });
});
