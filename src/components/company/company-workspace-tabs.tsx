"use client";

import type { LucideIcon } from "lucide-react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";

export type CompanyWorkspaceTabItem = { id: string; label: string; Icon: LucideIcon };

function TabStrip({
  tabs,
  activeTab,
  onChange,
}: {
  tabs: CompanyWorkspaceTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
}) {
  return (
    <Tabs value={activeTab} onValueChange={(value) => onChange(String(value))} className="min-w-0 max-w-full">
      <SlidingTabsList
        value={activeTab}
        aria-label="Company settings"
        indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
        className="h-auto! w-full max-w-full justify-start gap-1 overflow-x-auto rounded-2xl bg-card p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:h-10! md:w-fit md:justify-center md:gap-0.5 md:overflow-visible md:rounded-xl md:p-0.5"
      >
        {tabs.map(({ id, label, Icon }) => (
          <SlidingTabsTrigger
            key={id}
            value={id}
            id={`company-tab-${id}`}
            aria-controls={`company-panel-${id}`}
            className="h-11! min-h-11 shrink-0 flex-none! gap-2 rounded-xl px-3 text-[13px] font-medium data-active:text-[var(--color-ink-solid)]! md:h-9! md:min-h-9 md:rounded-lg md:px-4 md:text-sm"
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
export function CompanyWorkspaceTabs({
  tabs,
  activeTab,
  onChange,
}: {
  tabs: CompanyWorkspaceTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
}) {
  return (
    <>
      <div className="md:hidden">
        <TabStrip tabs={tabs} activeTab={activeTab} onChange={onChange} />
      </div>
      <AppHeaderSlot>
        <div className="hidden md:block md:pe-3">
          <TabStrip tabs={tabs} activeTab={activeTab} onChange={onChange} />
        </div>
      </AppHeaderSlot>
    </>
  );
}
