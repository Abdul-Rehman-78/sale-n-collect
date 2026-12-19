"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, HardDrive } from "lucide-react";
import type {
  SuperadminDailyActivityResult,
  SuperadminStorageOverview,
} from "@/actions/superadmin-analytics";
import { ActivityAnalyticsTab } from "@/components/superadmin/analytics/activity-analytics-tab";
import { StorageOverviewTab } from "@/components/superadmin/analytics/storage-overview-tab";
import { cn } from "@/lib/utils";

export type AnalyticsTabId = "storage" | "activity";

export function SuperadminAnalyticsWorkspace({
  initialTab,
  storageOverview,
  initialActivity,
}: {
  initialTab: AnalyticsTabId;
  storageOverview: SuperadminStorageOverview;
  initialActivity: SuperadminDailyActivityResult;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AnalyticsTabId>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const companyOptions = storageOverview.companies.map((c) => ({
    tenantId: c.tenantId,
    companyName: c.companyName,
  }));

  function switchTab(next: AnalyticsTabId) {
    setTab(next);
    router.replace(next === "storage" ? "/superadmin/analytics" : `/superadmin/analytics?tab=${next}`, {
      scroll: false,
    });
  }

  const switcher = (
    <nav
      aria-label="Platform analytics sections"
      className="flex w-full gap-1 rounded-2xl bg-card p-1 md:inline-flex md:w-fit md:rounded-full"
    >
      {(
        [
          { id: "storage", label: "Storage & quotas", short: "Storage", Icon: HardDrive },
          { id: "activity", label: "Active time", short: "Active time", Icon: Clock },
        ] as const
      ).map(({ id, label, short, Icon }) => {
        const active = tab === id;
        return (
          <button
            key={id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => switchTab(id)}
            className={cn(
              "inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-[18px] text-sm transition-colors md:h-10 md:flex-none md:rounded-full",
              active
                ? "bg-[var(--color-ink-solid)] font-semibold text-[var(--color-on-ink)]"
                : "font-medium text-muted-foreground hover:bg-[var(--color-field)]",
            )}
          >
            <Icon className="size-4" aria-hidden />
            <span className="md:hidden">{short}</span>
            <span className="hidden md:inline">{label}</span>
          </button>
        );
      })}
    </nav>
  );

  return tab === "storage" ? (
    <StorageOverviewTab overview={storageOverview} switcher={switcher} />
  ) : (
    <ActivityAnalyticsTab initialData={initialActivity} companyOptions={companyOptions} switcher={switcher} />
  );
}
