"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CompanyDetailHero } from "@/components/superadmin/company-detail-hero";
import { CompanyDetailTabSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";
import { withLoadingFeedback } from "@/lib/loading/loading-store";
import { companyTabHref, parseCompanyTab, type CompanyTabId } from "@/lib/superadmin-nav";

export function resolveCompanyTabView(urlTab: CompanyTabId, optimisticTab: CompanyTabId) {
  const pendingTab = optimisticTab !== urlTab ? optimisticTab : null;
  return {
    displayedTab: pendingTab ?? urlTab,
    pendingTab,
  };
}

export function CompanyDetailShell({
  tenantId,
  companyName,
  active,
  ntn,
  province,
  children,
}: {
  tenantId: string;
  companyName: string;
  active: boolean;
  ntn: string;
  province: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const urlTab = parseCompanyTab(useSearchParams().get("tab"));
  const [, startTabTransition] = useTransition();
  const [optimisticTab, setOptimisticTab] = useOptimistic(urlTab);
  const { displayedTab, pendingTab } = resolveCompanyTabView(urlTab, optimisticTab);

  function selectTab(nextTab: CompanyTabId) {
    if (nextTab === displayedTab) return;
    startTabTransition(() => {
      setOptimisticTab(nextTab);
      withLoadingFeedback("local", () => {
        router.push(companyTabHref(tenantId, nextTab), { scroll: false });
      });
    });
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <CompanyDetailHero
        tenantId={tenantId}
        companyName={companyName}
        active={active}
        ntn={ntn}
        province={province}
        activeTab={displayedTab}
        onSelectTab={selectTab}
      />
      {pendingTab ? <CompanyDetailTabSkeleton tab={pendingTab} /> : children}
    </div>
  );
}
