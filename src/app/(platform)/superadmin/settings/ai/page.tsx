import { requireSuperadmin } from "@/lib/auth/session";
import { getAppLlmSettingsView as loadAppView } from "@/lib/llm/admin/app-llm-settings";
import { listLlmTestHistory } from "@/lib/llm/admin/llm-test-history";
import type { LlmTestHistory } from "@/lib/llm/config/llm-test-types";
import { runUnscoped } from "@/lib/tenant-scope";
import { extractSettingsView } from "@/components/superadmin/llm/llm-settings-utils";
import type { AppLlmSettingsView } from "@/components/superadmin/llm/llm-settings-types";
import { PlatformLlmSettingsSection } from "@/components/superadmin/llm/platform-llm-settings-section";

// The staged provider test runs inside server actions on this route and can take a few seconds.
export const maxDuration = 60;

async function loadInitialPlatformLlmState(): Promise<{
  initialView?: AppLlmSettingsView;
  initialHistory?: LlmTestHistory;
  initialNow?: number;
}> {
  try {
    const [rawView, history] = await runUnscoped(() =>
      Promise.all([loadAppView(), listLlmTestHistory("platform")]),
    );
    return {
      initialView: extractSettingsView(rawView),
      initialHistory: history,
      initialNow: Date.now(),
    };
  } catch {
    // Fall back to client reload + retry UI if server preload fails.
    return {};
  }
}

export default async function SuperadminAiProvidersPage() {
  await requireSuperadmin();
  const initial = await loadInitialPlatformLlmState();

  return (
    <PlatformLlmSettingsSection
      initialView={initial.initialView}
      initialHistory={initial.initialHistory}
      initialNow={initial.initialNow}
    />
  );
}
