"use client";

import { useMemo, useState, useTransition } from "react";
import { saveCompanyAccessPolicyAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { OrgConfigAccessCard } from "@/components/superadmin/org-config-access/org-config-access-card";
import type { CompanyAccessPolicy } from "@/components/superadmin/email-center/access-rules";
import { toastResult } from "@/components/superadmin/email-center/ui";

/**
 * Admin configuration access for one organization. Loads the stored mode and writes it
 * back through saveCompanyAccessPolicyAction. The stored values are the ones shown after a save.
 */
export function OrganizationsAccessPanel({
  tenantId,
  access,
  storedAt,
  storedBy,
}: {
  tenantId: string;
  access: CompanyAccessPolicy;
  storedAt: string | null;
  storedBy: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState<CompanyAccessPolicy>(access);
  const [draft, setDraft] = useState<CompanyAccessPolicy>(access);

  const dirty = useMemo(
    () =>
      draft.managementMode !== saved.managementMode ||
      draft.allowGmailOAuth !== saved.allowGmailOAuth ||
      draft.allowReadyRouteSelection !== saved.allowReadyRouteSelection,
    [draft, saved],
  );

  function save() {
    startTransition(async () => {
      const result = await saveCompanyAccessPolicyAction(tenantId, {
        managementMode: draft.managementMode,
        allowGmailOAuth: draft.allowGmailOAuth,
        allowReadyRouteSelection: draft.allowReadyRouteSelection,
      });
      if (result.ok) {
        // The stored values are what the server now holds. Admin-managed clears the exceptions.
        const next: CompanyAccessPolicy =
          draft.managementMode === "admin_managed"
            ? { managementMode: "admin_managed", allowGmailOAuth: false, allowReadyRouteSelection: false }
            : draft;
        setSaved(next);
        setDraft(next);
      }
      toastResult(t, result, "emailSuper.access.saved");
      router.refresh();
    });
  }

  return (
    <OrgConfigAccessCard
      value={draft}
      saved={saved}
      dirty={dirty}
      pending={pending}
      storedAt={storedAt}
      storedBy={storedBy}
      onChange={setDraft}
      onSave={save}
    />
  );
}
