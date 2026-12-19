import { redirect } from "next/navigation";
import { Suspense } from "react";

import { loadEmailCenterView } from "@/actions/email-center/org";
import { EmailCenterWorkspace } from "@/components/email-center/org/email-center-workspace";
import { GmailOauthReturn } from "@/components/email-center/org/gmail-oauth-return";
import { EmailTemplatesSection } from "@/components/email-center/org/templates-section";
import { EmailTemplatesSkeleton } from "@/components/email-center/org/email-settings-skeletons";
import type { OrgEmailView } from "@/components/email-center/org/view-model";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

import { EmailLoadError } from "./load-error";

/**
 * Company email control center. Reads require settings.email.view (no access
 * redirects home). A failed read shows an in-page error with Retry.
 */
export default async function CompanyEmailSettingsPage() {
  const { permissions } = await requireSessionPermissions();
  if (!hasPermission("settings.email.view" as PermissionKey, permissions)) redirect("/");

  let view: OrgEmailView | null = null;
  try {
    view = await loadEmailCenterView();
  } catch {
    view = null;
  }
  if (!view) return <EmailLoadError />;
  return (
    <>
      <Suspense fallback={null}>
        <GmailOauthReturn />
      </Suspense>
      <EmailCenterWorkspace view={view} templates={
        <Suspense fallback={<EmailTemplatesSkeleton />}>
          <EmailTemplatesSection tenantId={view.tenantId} />
        </Suspense>
      } />
    </>
  );
}
