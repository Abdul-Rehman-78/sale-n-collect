import { loadFbrSettings } from "@/actions/fbr";
import { FbrSettingsForm } from "@/components/fbr-settings-form";
export default async function FbrSettingsPage() {
  const { config, assignedScenarios, sandboxTokenConfigured, productionTokenConfigured } =
    await loadFbrSettings();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <FbrSettingsForm
        config={config}
        assignedScenarios={assignedScenarios}
        refDataSyncedAt={config.refDataSyncedAt}
        sandboxTokenConfigured={sandboxTokenConfigured}
        productionTokenConfigured={productionTokenConfigured}
        staffProductionOnly
      />
    </div>
  );
}
