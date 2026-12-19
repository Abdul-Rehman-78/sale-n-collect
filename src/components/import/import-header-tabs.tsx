"use client";

import type { LucideIcon } from "lucide-react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export type ImportHeaderTabItem<T extends string = string> = {
  id: T;
  label: string;
  icon: LucideIcon;
};

function TabStrip<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
  idPrefix,
  disabled = false,
  mobile = false,
}: {
  tabs: readonly ImportHeaderTabItem<T>[];
  activeTab: T;
  onChange: (tab: T) => void;
  ariaLabel: string;
  idPrefix: string;
  disabled?: boolean;
  mobile?: boolean;
}) {
  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        if (!disabled) onChange(value as T);
      }}
      className="min-w-0"
    >
      <SlidingTabsList
        value={activeTab}
        aria-label={ariaLabel}
        indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
        className={cn(
          mobile
            ? "h-auto! w-max min-w-full gap-1 rounded-2xl bg-card p-1"
            : "h-10! w-fit gap-0.5 rounded-xl bg-card p-0.5",
        )}
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <SlidingTabsTrigger
            key={id}
            value={id}
            id={`${idPrefix}-tab-${id}`}
            aria-controls={`${idPrefix}-panel-${id}`}
            disabled={disabled && id !== activeTab}
            className={cn(
              "shrink-0 whitespace-nowrap font-medium data-active:text-[var(--color-ink-solid)]!",
              mobile
                ? "h-11! min-h-11 flex-none! gap-2 rounded-xl px-3.5 text-[13px]"
                : "h-9! min-h-9 flex-none! gap-2 rounded-lg px-3 text-[13px] xl:px-3.5 xl:text-sm",
            )}
          >
            <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden />
            {label}
          </SlidingTabsTrigger>
        ))}
      </SlidingTabsList>
    </Tabs>
  );
}

export function ImportHeaderTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
  idPrefix,
  disabled = false,
}: {
  tabs: readonly ImportHeaderTabItem<T>[];
  activeTab: T;
  onChange: (tab: T) => void;
  ariaLabel: string;
  idPrefix: string;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="overflow-x-auto scrollbar-hide md:hidden">
        <TabStrip
          tabs={tabs}
          activeTab={activeTab}
          onChange={onChange}
          ariaLabel={ariaLabel}
          idPrefix={idPrefix}
          disabled={disabled}
          mobile
        />
      </div>
      <div className="hidden md:block">
        <AppHeaderSlot>
          <div className="hidden md:block md:pe-3" dir="ltr" lang="en">
            <TabStrip
              tabs={tabs}
              activeTab={activeTab}
              onChange={onChange}
              ariaLabel={ariaLabel}
              idPrefix={idPrefix}
              disabled={disabled}
            />
          </div>
        </AppHeaderSlot>
      </div>
    </>
  );
}
