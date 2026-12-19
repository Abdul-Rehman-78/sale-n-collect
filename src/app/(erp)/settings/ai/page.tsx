import { redirect } from "next/navigation";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { CompanyAiSettingsWorkspace } from "@/components/whatsapp/ai/company-ai-settings-workspace";
import { canChangeCompanyAi } from "@/lib/company-admin-config-access";
import { loadCompanyAdminAiAccess } from "@/lib/company-admin-config-access-store";
import { requireTenantId } from "@/lib/tenant-scope";

export default async function CompanyAiSettingsPage() {
  const { user, permissions } = await requireSessionPermissions();
  if (!hasPermission("settings.ai.view" as PermissionKey, permissions)) redirect("/");
  const tenantId = await requireTenantId("company AI settings");
  const access = await loadCompanyAdminAiAccess(tenantId);
  const locked = !canChangeCompanyAi(user.role, access);

  if (!locked) return <CompanyAiSettingsWorkspace />;
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-4 py-3 text-sm text-muted-foreground">
        AI settings are managed by the platform for this company. You can view them here.
      </p>
      <CompanyAiSettingsWorkspace readOnly />
    </div>
  );
}
