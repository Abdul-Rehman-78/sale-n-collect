"use client";

import { LlmSettingsEditor } from "@/components/superadmin/llm/llm-settings-editor";
import type { AppLlmSettingsView } from "@/components/superadmin/llm/llm-settings-types";
import type { LlmTestHistory } from "@/lib/llm/config/llm-test-types";

export function PlatformLlmSettingsSection({
  initialView,
  initialHistory,
  initialNow,
}: {
  initialView?: AppLlmSettingsView;
  initialHistory?: LlmTestHistory;
  initialNow?: number;
} = {}) {
  return (
    <LlmSettingsEditor
      variant="platform"
      initialView={initialView}
      initialHistory={initialHistory}
      initialNow={initialNow}
    />
  );
}
