import { describe, expect, it } from "vitest";

import {
  canAddCredentialSlot,
  createEmptyCredentialSlot,
} from "@/components/superadmin/llm/llm-credential-slots";
import { CONFIGURED_LLM_SECRET_MASK, resolveConfiguredSecretDisplayValue } from "@/components/superadmin/llm/llm-configured-secret-input";
import { LLM_PROVIDER_MAX_CREDENTIALS } from "@/components/superadmin/llm/llm-ui-config";

describe("llm credential slot helpers", () => {
  it("masks configured secrets until focus", () => {
    expect(resolveConfiguredSecretDisplayValue(true, false, "")).toBe(CONFIGURED_LLM_SECRET_MASK);
    expect(resolveConfiguredSecretDisplayValue(true, true, "")).toBe("");
    expect(resolveConfiguredSecretDisplayValue(true, false, "draft")).toBe("draft");
  });

  it("allows up to ten credential slots", () => {
    const slots = Array.from({ length: LLM_PROVIDER_MAX_CREDENTIALS }, () =>
      createEmptyCredentialSlot(),
    );
    expect(canAddCredentialSlot(slots)).toBe(false);
    expect(canAddCredentialSlot(slots.slice(0, -1))).toBe(true);
  });
});
