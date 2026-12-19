import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));

import {
  APP_LLM_PROVIDER_SETTINGS_ID,
  serializeLlmProviderCredentials,
  type AppLlmProviderSettingsRow,
  type CompanyLlmProviderSettingsRow,
  type LlmRuntimeProviderEntry,
} from "@/lib/llm/config/llm-provider-fields";

function runtimeApiKey(entry: LlmRuntimeProviderEntry | undefined): string | undefined {
  const cred = entry?.credentials;
  if (!cred || cred.provider === "cloudflare_workers_ai") return undefined;
  return cred.apiKey;
}
import { LlmSettingsError } from "@/lib/llm/config/llm-settings-errors";
import { resolveLlmRuntimeConfigFromSettings } from "@/lib/llm/config/llm-provider-support-matrix";

const TENANT_ID = "tenant-demo";

function encryptFixture(plaintext: string): string {
  return `enc:${plaintext}`;
}

function appSettings(overrides: Partial<AppLlmProviderSettingsRow> = {}): AppLlmProviderSettingsRow {
  return {
    id: APP_LLM_PROVIDER_SETTINGS_ID,
    capabilityPriorities: {},
    providerSecrets: {},
    providerModels: {},
    ...overrides,
  };
}

function companySettings(
  overrides: Partial<CompanyLlmProviderSettingsRow> = {}
): CompanyLlmProviderSettingsRow {
  return {
    tenantId: TENANT_ID,
    useAppDefaults: true,
    capabilityPriorities: {},
    providerSecrets: {},
    providerModels: {},
    ...overrides,
  };
}

describe("resolveLlmRuntimeConfigFromSettings (purchase import)", () => {
  const originalFirecrawl = process.env.FIRECRAWL_API_KEY;
  const originalGemini = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.FIRECRAWL_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalFirecrawl === undefined) {
      delete process.env.FIRECRAWL_API_KEY;
    } else {
      process.env.FIRECRAWL_API_KEY = originalFirecrawl;
    }
    if (originalGemini === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGemini;
    }
  });

  it("resolves text chain with default priority order", () => {
    const firecrawlSecret = encryptFixture(
      serializeLlmProviderCredentials({ provider: "firecrawl", apiKey: "fc-key" })
    );

    const result = resolveLlmRuntimeConfigFromSettings({
      capability: "purchase_import_text",
      appSettings: appSettings({
        providerSecrets: { firecrawl: firecrawlSecret },
      }),
      companySettings: null,
      decryptSecret: (ciphertext) => ciphertext.replace(/^enc:/, ""),
    });

    expect(result.scope).toBe("app");
    expect(result.providers.map((entry) => entry.provider)).toEqual(["firecrawl"]);
    expect(result.providers[0]?.model).toBeNull();
    expect(result.providers[0]?.envBacked).toBe(false);
  });

  it("uses env bootstrap when no stored ciphertext", () => {
    process.env.FIRECRAWL_API_KEY = "env-fc-key";

    const result = resolveLlmRuntimeConfigFromSettings({
      capability: "purchase_import_text",
      appSettings: appSettings(),
      companySettings: null,
      decryptSecret: (ciphertext) => ciphertext.replace(/^enc:/, ""),
    });

    expect(result.providers[0]?.provider).toBe("firecrawl");
    expect(result.providers[0]?.envBacked).toBe(true);
    expect(runtimeApiKey(result.providers[0])).toBe("env-fc-key");
  });

  it("does not fall back to env when stored secret fails to decrypt", () => {
    process.env.GEMINI_API_KEY = "env-gemini";

    expect(() =>
      resolveLlmRuntimeConfigFromSettings({
        capability: "purchase_import_vision",
        appSettings: appSettings({
          providerSecrets: { gemini: "bad-ciphertext" },
        }),
        companySettings: null,
        decryptSecret: () => {
          throw new Error("decrypt failed");
        },
      })
    ).toThrow(LlmSettingsError);
  });

  it("ignores company override secrets while useAppDefaults is true", () => {
    const appSecret = encryptFixture(
      serializeLlmProviderCredentials({ provider: "firecrawl", apiKey: "app-fc" })
    );
    const companySecret = encryptFixture(
      serializeLlmProviderCredentials({ provider: "firecrawl", apiKey: "company-fc" })
    );

    const result = resolveLlmRuntimeConfigFromSettings({
      capability: "purchase_import_text",
      tenantId: TENANT_ID,
      appSettings: appSettings({
        providerSecrets: { firecrawl: appSecret },
      }),
      companySettings: companySettings({
        useAppDefaults: true,
        providerSecrets: { firecrawl: companySecret },
      }),
      decryptSecret: (ciphertext) => ciphertext.replace(/^enc:/, ""),
    });

    expect(result.scope).toBe("app");
    expect(runtimeApiKey(result.providers[0])).toBe("app-fc");
  });

  it("uses company scope when useAppDefaults is false", () => {
    const companySecret = encryptFixture(
      serializeLlmProviderCredentials({ provider: "firecrawl", apiKey: "company-fc" })
    );

    const result = resolveLlmRuntimeConfigFromSettings({
      capability: "purchase_import_text",
      tenantId: TENANT_ID,
      appSettings: appSettings(),
      companySettings: companySettings({
        useAppDefaults: false,
        providerSecrets: { firecrawl: companySecret },
      }),
      decryptSecret: (ciphertext) => ciphertext.replace(/^enc:/, ""),
    });

    expect(result.scope).toBe("company");
    expect(runtimeApiKey(result.providers[0])).toBe("company-fc");
  });

  it("throws provider key missing when no credentials are available", () => {
    expect(() =>
      resolveLlmRuntimeConfigFromSettings({
        capability: "purchase_import_text",
        appSettings: appSettings(),
        companySettings: null,
        decryptSecret: (ciphertext) => ciphertext,
      })
    ).toThrow(LlmSettingsError);
  });
});
