"use client";

import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { useI18n } from "@/components/language-provider";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";

type DirtyReporter = (id: string, dirty: boolean) => void;
const DirtyContext = createContext<DirtyReporter>(() => {});
const SwitcherContext = createContext<{ node: ReactNode; active: string } | null>(null);
const PanelContext = createContext<string>("");

/** True when this editor is the visible tab (or there is only one editor). */
export function useIsActivePrintPanel() {
  const switcher = useContext(SwitcherContext);
  const panelId = useContext(PanelContext);
  return !switcher || switcher.active === panelId;
}

/** The invoice-type tab strip, rendered inside the active editor's action row. */
export function InvoiceTypeSwitcherSlot() {
  const switcher = useContext(SwitcherContext);
  const panelId = useContext(PanelContext);
  if (!switcher || switcher.active !== panelId) return null;
  return <div className="max-w-full">{switcher.node}</div>;
}

/** Editors call this so their tab shows an unsaved-changes dot. */
export function useReportPrintDirty(id: string, dirty: boolean) {
  const report = useContext(DirtyContext);
  useEffect(() => {
    report(id, dirty);
    return () => report(id, false);
  }, [report, id, dirty]);
}

export type InvoiceTypeTab = { id: string; label: string };

/**
 * Chooses which sales invoice type the page edits. Uses the same sliding pill tabs as the WhatsApp
 * Billing sections. Each type keeps its own panel mounted so unsaved edits in one panel survive
 * switching to another.
 */
export function InvoiceTypeTabs({
  tabs,
  panels,
}: {
  tabs: InvoiceTypeTab[];
  panels: Record<string, ReactNode>;
}) {
  const { t } = useI18n();
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const idBase = useId();
  const [dirtyIds, setDirtyIds] = useState<Record<string, boolean>>({});
  const report = useCallback<DirtyReporter>((id, dirty) => {
    setDirtyIds((current) => (Boolean(current[id]) === dirty ? current : { ...current, [id]: dirty }));
  }, []);

  if (tabs.length < 2) {
    return <DirtyContext.Provider value={report}>{panels[tabs[0]?.id ?? ""] ?? null}</DirtyContext.Provider>;
  }

  const switcher = (
    <SlidingTabsList
      value={active}
      aria-label={t("invoice.templateLabel")}
      indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
      className="h-auto! max-w-full gap-1 overflow-x-auto rounded-2xl bg-black/[0.04] p-1 dark:bg-white/5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => (
        <SlidingTabsTrigger
          key={tab.id}
          id={`${idBase}-tab-${tab.id}`}
          value={tab.id}
          aria-controls={`${idBase}-panel-${tab.id}`}
          className="min-h-10 whitespace-nowrap rounded-xl px-3 text-[13px] font-medium data-active:text-[var(--color-ink-solid)]!"
        >
          {tab.label}
          {dirtyIds[tab.id] ? <span className="ml-2 h-2 w-2 rounded-full bg-amber-600" title="Unsaved changes" aria-label="Unsaved changes" /> : null}
        </SlidingTabsTrigger>
      ))}
    </SlidingTabsList>
  );

  return (
    <DirtyContext.Provider value={report}>
      <SwitcherContext.Provider value={{ node: switcher, active }}>
        <Tabs value={active} onValueChange={(value) => setActive(String(value))} className="flex flex-col gap-6">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              id={`${idBase}-panel-${tab.id}`}
              role="tabpanel"
              aria-labelledby={`${idBase}-tab-${tab.id}`}
              hidden={tab.id !== active}
            >
              <PanelContext.Provider value={tab.id}>{panels[tab.id] ?? null}</PanelContext.Provider>
            </div>
          ))}
        </Tabs>
      </SwitcherContext.Provider>
    </DirtyContext.Provider>
  );
}
