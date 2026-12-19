"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, Package, Truck, Users, type LucideIcon } from "lucide-react";
import { CsvImportWizardDialog } from "@/components/import/csv-import-wizard-dialog";
import type { CsvImportWizardMode } from "@/components/import/csv-import-wizard-types";
import { ImportHeaderTabs } from "@/components/import/import-header-tabs";
import { EnglishOnlyContent } from "@/components/language-provider";

export type MaintainImportTab = "clients" | "vendors" | "items" | "inventory";

export type MaintainImportTabMeta = {
  id: MaintainImportTab;
  label: string;
  icon: LucideIcon;
  config: CsvImportWizardMode;
  title: string;
  maintainHref: string;
};

export const MAINTAIN_IMPORT_TABS: readonly MaintainImportTabMeta[] = [
  {
    id: "clients",
    label: "Import clients",
    icon: Users,
    config: { mode: "party", kind: "customer" },
    title: "Import clients",
    maintainHref: "/maintain/clients",
  },
  {
    id: "vendors",
    label: "Import vendors",
    icon: Truck,
    config: { mode: "party", kind: "vendor" },
    title: "Import vendors",
    maintainHref: "/maintain/vendors",
  },
  {
    id: "items",
    label: "Import items/products",
    icon: Package,
    config: { mode: "item" },
    title: "Import items/products",
    maintainHref: "/maintain/items",
  },
  {
    id: "inventory",
    label: "Import inventory",
    icon: Boxes,
    config: { mode: "item", source: "inventory" },
    title: "Import inventory",
    maintainHref: "/add-inventory",
  },
];

export function MaintainImportWorkspace({
  allowedTabs,
  initialTab,
  rentalBillEnabled = false,
}: {
  allowedTabs: readonly MaintainImportTab[];
  initialTab: MaintainImportTab;
  rentalBillEnabled?: boolean;
}) {
  const tabs = useMemo(
    () =>
      MAINTAIN_IMPORT_TABS.filter((tab) => allowedTabs.includes(tab.id)).map((tab) =>
        tab.id === "clients" && tab.config.mode === "party"
          ? { ...tab, config: { ...tab.config, includeRental: rentalBillEnabled } }
          : tab,
      ),
    [allowedTabs, rentalBillEnabled],
  );
  const resolveTab = useCallback(
    (candidate: string | null | undefined): MaintainImportTab => {
      if (candidate && tabs.some((tab) => tab.id === candidate)) {
        return candidate as MaintainImportTab;
      }
      return tabs[0]?.id ?? "clients";
    },
    [tabs],
  );

  const [activeTab, setActiveTab] = useState<MaintainImportTab>(() => resolveTab(initialTab));

  useEffect(() => {
    setActiveTab(resolveTab(initialTab));
  }, [initialTab, resolveTab]);

  useEffect(() => {
    const syncFromHistory = () => {
      const url = new URL(window.location.href);
      setActiveTab(resolveTab(url.searchParams.get("tab")));
    };
    window.addEventListener("popstate", syncFromHistory);
    return () => window.removeEventListener("popstate", syncFromHistory);
  }, [resolveTab]);

  const selectTab = useCallback(
    (next: MaintainImportTab) => {
      const resolved = resolveTab(next);
      setActiveTab(resolved);
      const url = new URL(window.location.href);
      url.searchParams.set("tab", resolved);
      window.history.pushState({ maintainImportTab: resolved }, "", `${url.pathname}${url.search}${url.hash}`);
    },
    [resolveTab],
  );

  const activeMeta = useMemo(
    () => tabs.find((tab) => tab.id === activeTab) ?? tabs[0],
    [tabs, activeTab],
  );

  if (!activeMeta) return null;

  return (
    <EnglishOnlyContent>
      <div className="erp-english-only-pane w-full space-y-5 md:space-y-6" dir="ltr" lang="en">
        <ImportHeaderTabs
          tabs={tabs}
          activeTab={activeMeta.id}
          onChange={selectTab}
          ariaLabel="Maintain import"
          idPrefix="maintain-import"
        />

        <div
          role="tabpanel"
          id={`maintain-import-panel-${activeMeta.id}`}
          aria-labelledby={`maintain-import-tab-${activeMeta.id}`}
        >
          <CsvImportWizardDialog
            key={activeMeta.id}
            embedded
            englishOnly
            open
            onOpenChange={() => {
              /* Embedded workspace stays mounted; Done resets inside the wizard. */
            }}
            config={activeMeta.config}
            title={activeMeta.title}
            maintainHref={activeMeta.maintainHref}
          />
        </div>
      </div>
    </EnglishOnlyContent>
  );
}
