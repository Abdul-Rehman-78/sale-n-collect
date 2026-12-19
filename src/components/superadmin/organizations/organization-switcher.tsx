"use client";

import { useI18n } from "@/components/language-provider";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { useEmailTabNavigation } from "@/components/superadmin/email-center/email-tab-transition";
import type { OrganizationListRow } from "@/components/superadmin/email-center/view-types";

/**
 * Compact organization select in the Email app header, beside the primary tabs. Choosing one opens
 * that organization's email detail. 44px tall on phones, 36px from md.
 */
export function OrganizationSwitcher({
  organizations,
  tenantId,
}: {
  organizations: OrganizationListRow[];
  tenantId: string;
}) {
  const { t } = useI18n();
  const { navigate } = useEmailTabNavigation();
  return (
    <ErpDropdown
      id="organization-switcher"
      aria-label={t("emailSuper.org.switch_label")}
      value={tenantId}
      options={organizations.map((org) => ({
        value: org.tenantId,
        label: org.companyName || org.tenantId,
      }))}
      onChange={(value) => navigate({ tab: "organizations", org: value })}
      size="md"
      className="h-11 w-full bg-card"
    />
  );
}
