import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptEmailCredentials } from "@/lib/email-center/secrets";
import {
  createProviderStore,
  loadCompanyProviderViews,
  loadPlatformProviderViews,
  maskProviderView,
  savePlatformProviderCredentials,
  saveCompanyProviderCredentials,
} from "./provider-store";
import { createFakeSupabase, eqFilters, queriesFor, writeOptions, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

const API_KEY = "re_live_secret_value_123";
const SEND_SECRET = "whsec_send_secret_456";
const SMTP_PASSWORD = "smtp-pass-789";

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const writeOpts = { usePlatformDefaults: false, enabled: true, updatedBy: "admin-1" };

describe("provider store writes", () => {
  it("stores company credentials encrypted with a fingerprint and never plaintext", async () => {
    await saveCompanyProviderCredentials(
      "tenant-a",
      "resend",
      { apiKeys: [API_KEY], sendWebhookSecret: SEND_SECRET },
      writeOpts,
    );

    const [query] = queriesFor(fake, "CompanyEmailProvider");
    const payload = writePayload(query) ?? {};
    const serialized = JSON.stringify(payload);

    expect(writeOptions(query)).toEqual({ onConflict: "tenantId,provider" });
    expect(payload).toMatchObject({ tenantId: "tenant-a", provider: "resend", keyVersion: 1, enabled: true });
    expect(serialized).not.toContain(API_KEY);
    expect(serialized).not.toContain(SEND_SECRET);
    expect(String(payload.encryptedCredentials)).toMatch(/^v1:/);
    expect(String(payload.credentialFingerprint)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("stores platform credentials keyed by provider with no tenant column", async () => {
    await savePlatformProviderCredentials("smtp", { password: SMTP_PASSWORD }, { enabled: true, updatedBy: "sa-1" });

    const [query] = queriesFor(fake, "PlatformEmailProvider");
    const payload = writePayload(query) ?? {};

    expect(writeOptions(query)).toEqual({ onConflict: "provider" });
    expect(payload).not.toHaveProperty("tenantId");
    expect(JSON.stringify(payload)).not.toContain(SMTP_PASSWORD);
  });

  it("rejects an unknown provider name before writing", async () => {
    await expect(
      saveCompanyProviderCredentials("tenant-a", "gmail" as never, { apiKeys: [API_KEY] }, writeOpts),
    ).rejects.toThrow("Unknown email provider");
    expect(fake.queries).toHaveLength(0);
  });
});

describe("provider store reads", () => {
  it("decrypts the stored credentials back to the plaintext shape", async () => {
    await saveCompanyProviderCredentials(
      "tenant-a",
      "resend",
      { apiKeys: [API_KEY], sendWebhookSecret: SEND_SECRET },
      writeOpts,
    );
    const stored = writePayload(queriesFor(fake, "CompanyEmailProvider")[0]) ?? {};
    fake.enqueue({
      data: { usePlatformDefaults: false, enabled: true, encryptedCredentials: stored.encryptedCredentials },
    });

    const result = await createProviderStore().getCompanyProviderCredentials("tenant-a", "resend");

    expect(result).toEqual({
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: [API_KEY], sendWebhookSecret: SEND_SECRET },
    });
  });

  it("scopes the company read by tenantId and provider and returns null when absent", async () => {
    const store = createProviderStore();
    expect(await store.getCompanyProviderCredentials("tenant-a", "smtp")).toBeNull();

    const [query] = queriesFor(fake, "CompanyEmailProvider");
    expect(eqFilters(query)).toEqual(expect.arrayContaining([["tenantId", "tenant-a"], ["provider", "smtp"]]));
  });

  it("returns null credentials when the row has no ciphertext (platform defaults in use)", async () => {
    fake.enqueue({ data: { usePlatformDefaults: true, enabled: true, encryptedCredentials: "" } });
    const result = await createProviderStore().getCompanyProviderCredentials("tenant-a", "resend");
    expect(result).toEqual({ usePlatformDefaults: true, enabled: true, credentials: null });
  });

  it("reads platform providers by provider only", async () => {
    fake.enqueue({ data: { enabled: true, encryptedCredentials: encryptEmailCredentials({ apiKeys: [API_KEY] }) } });

    const result = await createProviderStore().getPlatformProviderCredentials("resend");

    const [query] = queriesFor(fake, "PlatformEmailProvider");
    expect(eqFilters(query)).toEqual([["provider", "resend"]]);
    expect(result).toEqual({ enabled: true, credentials: { apiKeys: [API_KEY] } });
  });

  it("refuses a blank tenant on company reads", async () => {
    await expect(createProviderStore().getCompanyProviderCredentials("", "resend")).rejects.toThrow(
      "tenantId is required",
    );
    expect(fake.queries).toHaveLength(0);
  });
});

describe("maskProviderView", () => {
  it("returns presence flags and the fingerprint, never plaintext or ciphertext", () => {
    const ciphertext = encryptEmailCredentials({ apiKeys: [API_KEY, "re_second_key"], sendWebhookSecret: SEND_SECRET });

    const view = maskProviderView({ encryptedCredentials: ciphertext, credentialFingerprint: "abcdef0123456789" });

    expect(view).toEqual({
      hasApiKeys: true,
      apiKeyCount: 2,
      hasSmtpPassword: false,
      hasWebhookSecret: false,
      hasSendWebhookSecret: true,
      fingerprint: "abcdef0123456789",
    });
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain(API_KEY);
    expect(serialized).not.toContain(SEND_SECRET);
    expect(serialized).not.toContain(ciphertext);
  });

  it("flags an SMTP password without exposing it", () => {
    const ciphertext = encryptEmailCredentials({ host: "smtp.acme.test", password: SMTP_PASSWORD });
    const view = maskProviderView({ encryptedCredentials: ciphertext, credentialFingerprint: "f" });
    expect(view.hasSmtpPassword).toBe(true);
    expect(JSON.stringify(view)).not.toContain(SMTP_PASSWORD);
  });

  it("reads an empty row as absent", () => {
    expect(maskProviderView({ encryptedCredentials: "", credentialFingerprint: "" })).toEqual({
      hasApiKeys: false,
      apiKeyCount: 0,
      hasSmtpPassword: false,
      hasWebhookSecret: false,
      hasSendWebhookSecret: false,
      fingerprint: "",
    });
  });

  it("reads an unreadable ciphertext as absent instead of throwing", () => {
    const ciphertext = encryptEmailCredentials({ apiKeys: [API_KEY] });
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));

    const view = maskProviderView({ encryptedCredentials: ciphertext, credentialFingerprint: "f" });

    expect(view.hasApiKeys).toBe(false);
    expect(JSON.stringify(view)).not.toContain(API_KEY);
  });
});

describe("provider views for the settings screens", () => {
  it("lists company provider rows for one tenant without credentials", async () => {
    fake.enqueue({
      data: [
        {
          provider: "resend",
          encryptedCredentials: encryptEmailCredentials({ apiKeys: [API_KEY] }),
          credentialFingerprint: "fp1",
          usePlatformDefaults: false,
          enabled: true,
          updatedBy: "admin-1",
          updatedAt: "2026-11-07T10:00:00+00:00",
        },
      ],
    });

    const views = await loadCompanyProviderViews("tenant-a");

    expect(eqFilters(queriesFor(fake, "CompanyEmailProvider")[0])).toContainEqual(["tenantId", "tenant-a"]);
    expect(views).toEqual([
      expect.objectContaining({
        provider: "resend",
        hasApiKeys: true,
        apiKeyCount: 1,
        usePlatformDefaults: false,
        updatedAt: "2026-11-07T10:00:00.000Z",
      }),
    ]);
    expect(JSON.stringify(views)).not.toContain(API_KEY);
    expect(JSON.stringify(views)).not.toContain("v1:");
  });

  it("lists platform provider rows without credentials", async () => {
    fake.enqueue({
      data: [
        {
          provider: "smtp",
          encryptedCredentials: encryptEmailCredentials({ password: SMTP_PASSWORD }),
          credentialFingerprint: "fp2",
          enabled: false,
          updatedBy: "sa-1",
          updatedAt: "2026-11-07T10:00:00+00:00",
        },
      ],
    });

    const views = await loadPlatformProviderViews();

    expect(views[0]).toEqual(expect.objectContaining({ provider: "smtp", hasSmtpPassword: true, enabled: false }));
    expect(JSON.stringify(views)).not.toContain(SMTP_PASSWORD);
  });
});
