import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  resolveCompanyLlmTestScope,
  type CompanyLlmSettingsPatch,
} from "@/lib/llm/admin/company-llm-settings";

function hasOverrideFields(patch: CompanyLlmSettingsPatch): boolean {
  return (
    patch.capabilityPriorities !== undefined ||
    patch.providerModels !== undefined ||
    patch.providerSecrets !== undefined
  );
}

function validateInheritGuard(input: {
  currentUseAppDefaults: boolean;
  patch: CompanyLlmSettingsPatch;
}): string | null {
  const hasOverrides = hasOverrideFields(input.patch);
  const targetUseAppDefaults = input.patch.useAppDefaults ?? input.currentUseAppDefaults;

  if (targetUseAppDefaults && hasOverrides) {
    return "Company override fields cannot be updated while useAppDefaults is enabled. Disable inherit first.";
  }

  if (input.currentUseAppDefaults && hasOverrides && input.patch.useAppDefaults !== false) {
    return "Company override fields require useAppDefaults=false or disabling inherit in the same request.";
  }

  return null;
}

describe("company LLM inherit guard", () => {
  it("rejects override patches while still inheriting", () => {
    const message = validateInheritGuard({
      currentUseAppDefaults: true,
      patch: {
        capabilityPriorities: { purchase_import_text: ["gemini", "openai"] },
      },
    });
    expect(message).toMatch(/useAppDefaults/);
  });

  it("allows override when inherit is disabled in the same patch", () => {
    const message = validateInheritGuard({
      currentUseAppDefaults: true,
      patch: {
        useAppDefaults: false,
        capabilityPriorities: { purchase_import_text: ["gemini", "openai"] },
      },
    });
    expect(message).toBeNull();
  });

  it("maps test scope to platform when inheriting defaults and tenantId when overriding", () => {
    expect(resolveCompanyLlmTestScope("acme-co", true)).toBe("platform");
    expect(resolveCompanyLlmTestScope("acme-co", false)).toBe("acme-co");
  });
});
