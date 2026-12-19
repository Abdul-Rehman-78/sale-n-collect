import { describe, expect, it, beforeEach } from "vitest";

import { serializeLlmProviderCredentials } from "@/lib/llm/config/llm-provider-fields";
import {
  assertViewHasNoSecrets,
  buildEffectivePriorities,
  redactProviderSecretsForView,
} from "@/lib/llm/admin/llm-settings-view";
import { encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";

describe("llm settings view redaction", () => {
  beforeEach(() => {
    process.env.LLM_SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  });

  it("never includes secret fields in the redacted view", () => {
    const plaintext = serializeLlmProviderCredentials({
      provider: "openai",
      apiKey: "sk-super-secret",
    });

    const view = {
      priorities: buildEffectivePriorities({}),
      models: {},
      providers: redactProviderSecretsForView({
        openai: encryptLlmSecret(plaintext),
      }),
      updatedAt: null,
      updatedBy: null,
      effectiveScope: "app" as const,
    };

    expect(view.providers.openai.configured).toBe(true);
    expect(view.providers.openai.credentialCount).toBeGreaterThan(0);
    assertViewHasNoSecrets(view);
    expect(JSON.stringify(view)).not.toContain("sk-super-secret");
  });

  it("marks env-backed providers without exposing keys", () => {
    process.env.FIRECRAWL_API_KEY = "fc-env-key";
    const providers = redactProviderSecretsForView({});
    expect(providers.firecrawl.configured).toBe(true);
    expect(providers.firecrawl.envBacked).toBe(true);
    assertViewHasNoSecrets({ providers });
    delete process.env.FIRECRAWL_API_KEY;
  });
});
