import { z } from "zod";
import {
  LLM_CAPABILITY_KEYS,
  LLM_PROVIDER_KEYS,
  LLM_PROVIDER_MAX_CREDENTIALS,
} from "./llm-provider-fields";

const openAiStyleCredentialSchema = z.object({
  apiKey: z.string().min(1),
});

const cloudflareCredentialSchema = z.object({
  accountId: z.string().min(1),
  apiToken: z.string().min(1),
});

const keepExistingCredentialSchema = z.object({
  keepExisting: z.literal(true),
});

export const llmProviderCredentialSlotPatchSchema = z.union([
  openAiStyleCredentialSchema,
  cloudflareCredentialSchema,
  keepExistingCredentialSchema,
]);

export const llmProviderSecretPatchSchema = z.union([
  z.object({
    credentials: z
      .array(llmProviderCredentialSlotPatchSchema)
      .min(1)
      .max(LLM_PROVIDER_MAX_CREDENTIALS),
  }),
  openAiStyleCredentialSchema,
  cloudflareCredentialSchema,
  z.null(),
]);

export const companyLlmSettingsPatchSchema = z.object({
  useAppDefaults: z.boolean().optional(),
  capabilityPriorities: z
    .record(z.enum(LLM_CAPABILITY_KEYS), z.array(z.enum(LLM_PROVIDER_KEYS)))
    .optional(),
  providerModels: z
    .record(
      z.enum(LLM_PROVIDER_KEYS),
      z.record(z.enum(LLM_CAPABILITY_KEYS), z.string().min(1))
    )
    .optional(),
  providerSecrets: z.record(z.enum(LLM_PROVIDER_KEYS), llmProviderSecretPatchSchema).optional(),
});

export const appLlmSettingsPatchSchema = companyLlmSettingsPatchSchema.omit({ useAppDefaults: true });
