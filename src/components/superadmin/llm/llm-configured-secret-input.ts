/** Displayed in password inputs when a secret is stored but the user is not editing. */
export const CONFIGURED_LLM_SECRET_MASK = "••••••••••••••••••••••";

export type LlmSecretField = "apiKey" | "apiToken";

export function llmSecretFieldKey(
  provider: string,
  field: LlmSecretField,
  slotIndex = 0,
): string {
  return `${provider}:${slotIndex}:${field}`;
}

export function resolveConfiguredSecretDisplayValue(
  configured: boolean,
  isEditing: boolean,
  draftValue: string,
): string {
  if (configured && !isEditing && !draftValue.trim()) {
    return CONFIGURED_LLM_SECRET_MASK;
  }
  return draftValue;
}

export function createEmptySecretFieldEditingState(): Record<string, boolean> {
  return {};
}
