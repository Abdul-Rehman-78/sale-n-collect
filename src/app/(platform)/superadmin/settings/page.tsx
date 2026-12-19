import { getPlatformSettingsForConsole } from "@/actions/platform";
import { requireSuperadmin } from "@/lib/auth/session";
import { listPlatformAccounts } from "@/lib/superadmin/company-list";
import { PlatformSettingsForm } from "@/components/superadmin/platform-settings-form";

export default async function SuperadminSettingsPage() {
  await requireSuperadmin();
  const [settings, platformAccounts] = await Promise.all([
    getPlatformSettingsForConsole(),
    listPlatformAccounts(),
  ]);

  return (
    <>
      <h1 className="sr-only">Settings</h1>
      <PlatformSettingsForm settings={settings} platformAccounts={platformAccounts} />
    </>
  );
}
