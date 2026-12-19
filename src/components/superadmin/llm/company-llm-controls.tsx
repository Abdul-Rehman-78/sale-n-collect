"use client";

import { LlmSettingsEditor } from "@/components/superadmin/llm/llm-settings-editor";

export function CompanyLlmControls({
  tenantId,
  defaultsSlot = null,
}: {
  tenantId: string;
  defaultsSlot?: HTMLElement | null;
}) {
  return <LlmSettingsEditor variant="company" tenantId={tenantId} defaultsSlot={defaultsSlot} />;
}
