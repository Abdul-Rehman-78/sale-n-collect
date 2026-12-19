import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import type { TenantEmailSettings } from "@/lib/document-email/types";
import {
  mapLegacySmtpCredentials,
  mapLegacyTenantEmailSettings,
  parseLegacyTenantEmailSettings,
  splitLegacyAddressList,
} from "./backfill";

const TEST_KEY_BASE64 = Buffer.alloc(32, 7).toString("base64");

function legacy(overrides: Partial<TenantEmailSettings> = {}): TenantEmailSettings {
  return {
    senderName: "Acme Traders",
    senderEmail: "billing@acme.test",
    smtpHost: "",
    smtpPort: 587,
    smtpSecure: false,
    smtpUsername: "",
    replyTo: "ap@acme.test",
    defaultCc: "cc1@acme.test; cc2@acme.test, cc1@acme.test",
    defaultBcc: "",
    signature: "Regards, Acme",
    bankDetails: "",
    useResendApi: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", TEST_KEY_BASE64);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("mapLegacyTenantEmailSettings", () => {
  it("maps sender identity, recipients and signature with the backfill defaults", () => {
    const now = new Date("2026-11-07T10:00:00.000Z");
    const row = mapLegacyTenantEmailSettings(legacy(), "tenant-a", now);

    expect(row).toEqual({
      tenantId: "tenant-a",
      managementMode: "admin_managed",
      allowGmailOAuth: true,
      allowReadyRouteSelection: true,
      senderName: "Acme Traders",
      senderEmail: "billing@acme.test",
      replyTo: "ap@acme.test",
      defaultCc: ["cc1@acme.test", "cc2@acme.test"],
      defaultBcc: [],
      signature: "Regards, Acme",
      bankDetails: "",
      syncLookbackMinutes: 10080,
      syncKeywords: [],
      activeSendKey: "",
      updatedBy: "email-backfill",
      updatedAt: "2026-11-07T10:00:00.000Z",
    });
  });

  it("never copies the SMTP password ciphertext into the settings row", () => {
    const ciphertext = encryptLlmSecret("super-secret-smtp");
    const row = mapLegacyTenantEmailSettings(legacy({ smtpPasswordEnc: ciphertext }), "tenant-a");
    expect(JSON.stringify(row)).not.toContain(ciphertext);
    expect(JSON.stringify(row)).not.toContain("super-secret-smtp");
  });
});

describe("splitLegacyAddressList", () => {
  it("splits on commas, semicolons and spaces, drops non-addresses and duplicates", () => {
    expect(splitLegacyAddressList("a@x.test, b@x.test;c@x.test  not-an-address A@x.test")).toEqual([
      "a@x.test",
      "b@x.test",
      "c@x.test",
    ]);
    expect(splitLegacyAddressList("")).toEqual([]);
    expect(splitLegacyAddressList(undefined)).toEqual([]);
  });
});

describe("mapLegacySmtpCredentials", () => {
  it("decrypts the legacy SMTP password with a real encryptLlmSecret round trip", () => {
    const ciphertext = encryptLlmSecret("p@ss-word-123");
    const creds = mapLegacySmtpCredentials(
      legacy({
        smtpHost: "smtp.acme.test",
        smtpPort: 465,
        smtpSecure: true,
        smtpUsername: "  billing@acme.test ",
        smtpPasswordEnc: ciphertext,
      }),
    );

    expect(creds).toEqual({
      host: "smtp.acme.test",
      port: 465,
      secure: true,
      username: "billing@acme.test",
      password: "p@ss-word-123",
    });
  });

  it("falls back to port 587 when the stored port is not a valid port", () => {
    const creds = mapLegacySmtpCredentials(
      legacy({ smtpHost: "smtp.acme.test", smtpPort: 0, smtpPasswordEnc: encryptLlmSecret("pw") }),
    );
    expect(creds?.port).toBe(587);
  });

  it("returns null when the host is missing", () => {
    expect(mapLegacySmtpCredentials(legacy({ smtpHost: "", smtpPasswordEnc: encryptLlmSecret("pw") }))).toBeNull();
  });

  it("returns null when the password ciphertext is missing", () => {
    expect(mapLegacySmtpCredentials(legacy({ smtpHost: "smtp.acme.test" }))).toBeNull();
    expect(mapLegacySmtpCredentials(legacy({ smtpHost: "smtp.acme.test", smtpPasswordEnc: "" }))).toBeNull();
  });

  it("throws when the ciphertext cannot be decrypted, without echoing it", () => {
    const bad = "v1:aaaa:bbbb:cccc";
    let caught: unknown;
    try {
      mapLegacySmtpCredentials(legacy({ smtpHost: "smtp.acme.test", smtpPasswordEnc: bad }));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(String((caught as Error).message)).not.toContain(bad);
  });
});

describe("parseLegacyTenantEmailSettings", () => {
  it("returns null for empty or malformed values", () => {
    expect(parseLegacyTenantEmailSettings("")).toBeNull();
    expect(parseLegacyTenantEmailSettings("not json")).toBeNull();
    expect(parseLegacyTenantEmailSettings("[1,2]")).toBeNull();
  });

  it("parses a legacy JSON object", () => {
    expect(parseLegacyTenantEmailSettings(JSON.stringify({ senderName: "A" }))).toEqual({ senderName: "A" });
  });
});
