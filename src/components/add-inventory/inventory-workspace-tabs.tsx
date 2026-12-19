"use client";

import { ArrowDownToLine, Boxes, PackagePlus } from "lucide-react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { AppLink } from "@/components/loading/app-link";
import { EnglishOnlyContent } from "@/components/language-provider";
import { buttonVariants } from "@/components/ui/button";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export type InventoryTab = "view" | "add";

function TabStrip({
  activeTab,
  onChange,
  mobile = false,
}: {
  activeTab: InventoryTab;
  onChange: (tab: InventoryTab) => void;
  mobile?: boolean;
}) {
  const tabs = [
    { id: "view" as const, label: "Inventory", icon: Boxes },
    { id: "add" as const, label: "Add inventory", icon: PackagePlus },
  ];
  return (
    <Tabs value={activeTab} onValueChange={(value) => onChange(value as InventoryTab)} className={cn("min-w-0", mobile && "flex-1")}>
      <SlidingTabsList
        value={activeTab}
        aria-label="Inventory workspace"
        indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
        className="h-auto! w-full gap-1 rounded-2xl bg-card p-1 md:h-10! md:w-fit md:gap-0.5 md:rounded-xl md:p-0.5"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <SlidingTabsTrigger
            key={id}
            value={id}
            id={`inventory-tab-${id}`}
            aria-controls={`inventory-tab-panel-${id}`}
            className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-3 text-[13px] font-medium data-active:text-[var(--color-ink-solid)]! md:h-9! md:min-h-9 md:rounded-lg md:px-4 md:text-sm"
          >
            <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden />
            {label}
          </SlidingTabsTrigger>
        ))}
      </SlidingTabsList>
    </Tabs>
  );
}

/** Desktop: the tab pill lives in the main app header. Phones keep it inline above the content. */
export function InventoryWorkspaceTabs({
  activeTab,
  onChange,
  canCsvImport = false,
}: {
  activeTab: InventoryTab;
  onChange: (tab: InventoryTab) => void;
  canCsvImport?: boolean;
}) {
  return (
    <EnglishOnlyContent>
      <div className="flex items-center gap-2 md:hidden" dir="ltr" lang="en">
        <TabStrip activeTab={activeTab} onChange={onChange} mobile />
        {canCsvImport ? (
          <AppLink
            href="/maintain/import?tab=inventory"
            aria-label="Import CSV"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "size-11 shrink-0 rounded-xl px-0 shadow-none",
            )}
          >
            <ArrowDownToLine className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          </AppLink>
        ) : null}
      </div>
      <div className="hidden md:block">
        <AppHeaderSlot>
          <div className="hidden items-center gap-2 md:flex md:pe-3" dir="ltr" lang="en">
            <TabStrip activeTab={activeTab} onChange={onChange} />
            {canCsvImport ? (
              <AppLink
                href="/maintain/import?tab=inventory"
                aria-label="Import CSV"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-10 min-h-10 shrink-0 gap-2 rounded-xl px-4 shadow-none",
                )}
              >
                <ArrowDownToLine className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                Import
              </AppLink>
            ) : null}
          </div>
        </AppHeaderSlot>
      </div>
    </EnglishOnlyContent>
  );
}
