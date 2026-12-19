"use client";

import { useCallback, useEffect, useState } from "react";
import { AddInventoryWorkspace } from "@/components/add-inventory/add-inventory-workspace";
import { InventoryListWorkspace } from "@/components/add-inventory/inventory-list-workspace";
import { InventoryWorkspaceTabs, type InventoryTab } from "@/components/add-inventory/inventory-workspace-tabs";
import type { InventoryListRow } from "@/lib/inventory-list";
import type { Location, Uom } from "@/types/database";

export function InventoryManagerWorkspace({
  initialRows,
  initialError,
  units,
  locations,
  canSave,
  canEdit,
  canCsvImport,
  initialTab,
}: {
  initialRows: InventoryListRow[] | null;
  initialError?: string;
  units: Uom[];
  locations: Location[];
  canSave: boolean;
  canEdit: boolean;
  canCsvImport: boolean;
  initialTab: InventoryTab;
}) {
  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);
  const [actionsTarget, setActionsTarget] = useState<HTMLDivElement | null>(null);

  const syncTabFromHistory = useCallback(() => {
    const url = new URL(window.location.href);
    const tab = url.searchParams.get("tab");
    const next: InventoryTab =
      tab === "add" ? "add" : tab === "view" ? "view" : url.pathname === "/add-inventory/add" ? "add" : initialTab;
    setActiveTab(next);
  }, [initialTab]);

  useEffect(() => {
    window.addEventListener("popstate", syncTabFromHistory);
    return () => window.removeEventListener("popstate", syncTabFromHistory);
  }, [syncTabFromHistory]);

  const selectTab = useCallback((tab: InventoryTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === "view") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    window.history.pushState({ inventoryTab: tab }, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-col gap-3 md:hidden">
        <InventoryWorkspaceTabs activeTab={activeTab} onChange={selectTab} canCsvImport={canCsvImport} />
        <div ref={setActionsTarget} className="flex w-full md:w-auto md:justify-end" />
      </div>
      <div hidden={activeTab !== "view"} className="inventory-tab-panel" role="tabpanel" id="inventory-tab-panel-view" aria-labelledby="inventory-tab-view" tabIndex={activeTab === "view" ? 0 : -1}>
        <InventoryListWorkspace initialRows={initialRows} initialError={initialError} units={units} locations={locations} canEdit={canEdit} active={activeTab === "view"} />
      </div>
      <div hidden={activeTab !== "add"} className="inventory-tab-panel" role="tabpanel" id="inventory-tab-panel-add" aria-labelledby="inventory-tab-add" tabIndex={activeTab === "add" ? 0 : -1}>
        <AddInventoryWorkspace canSave={canSave} headerActive={activeTab === "add"} actionsTarget={actionsTarget} />
      </div>
    </div>
  );
}
