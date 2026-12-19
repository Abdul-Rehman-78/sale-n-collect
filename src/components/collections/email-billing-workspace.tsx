"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { History, Layers, ListFilter } from "lucide-react";
import {
  loadEmailBillingUsage,
  loadEmailBilling,
  loadEmailBillingTemplates,
  loadSalesBillEmailTemplates,
} from "@/actions/email-billing";
import { EnglishOnlyContent } from "@/components/language-provider";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { SlidingTabsList, SlidingTabsTrigger, Tabs, TabsContent } from "@/components/ui/tabs";
import { defaultBillingFilters, sanitizeBillingFilters, type BillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import { BILLING_SELECTION_LIMIT } from "@/lib/collections/whatsapp-billing/workspace";
import { type EmailBillingListResult, type EmailBillingRow, type EmailSelectionRow } from "@/lib/collections/email-billing/types";
import { errorText } from "./whatsapp-billing/billing-ui";
import { useBillingResource } from "./whatsapp-billing/use-billing-resource";
import { EmailAllowanceCounter } from "./email-billing/allowance-counter";
import { EmailComposer } from "./email-billing/email-composer";
import { EmailHistoryPanel } from "./email-billing/email-history-panel";
import { EmailQueue } from "./email-billing/email-queue";
import { EmailTemplatesPanel } from "./email-billing/email-templates-panel";
import "./whatsapp-billing/billing-workspace.css";

const TABS = [
  { id: "pending", label: "To remind", short: "Remind", icon: ListFilter },
  { id: "templates", label: "Message templates", short: "Templates", icon: Layers },
  { id: "logs", label: "Delivery history", short: "History", icon: History },
] as const;
type TabId = (typeof TABS)[number]["id"];

function readTab(value: string | null): TabId {
  return TABS.some((tab) => tab.id === value) ? (value as TabId) : "pending";
}

function merge(current: ReadonlyMap<string, EmailSelectionRow>, rows: readonly EmailSelectionRow[]) {
  const next = new Map(current);
  for (const row of rows) next.set(row.id, row);
  if (next.size > BILLING_SELECTION_LIMIT) throw new Error("Select up to 1,000 invoices at a time.");
  return next;
}

function audienceKey(filters: BillingFilters) {
  return JSON.stringify({ ...filters, page: 0, pageSize: 0, sort: "", dir: "" });
}

export function EmailBillingWorkspace(props: {
  canSend: boolean;
  canAutomate: boolean;
  initialPending: { filters: BillingFilters; result: EmailBillingListResult } | null;
}) {
  return <EnglishOnlyContent><Workspace {...props} /></EnglishOnlyContent>;
}

function Workspace({ canSend, canAutomate, initialPending }: {
  canSend: boolean;
  canAutomate: boolean;
  initialPending: { filters: BillingFilters; result: EmailBillingListResult } | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [tab, setTab] = useState<TabId>(() => readTab(tabParam));
  useEffect(() => {
    const next = readTab(tabParam);
    setTab((current) => (current === next ? current : next));
  }, [tabParam]);
  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set([readTab(tabParam)]));
  const [filters, setFilters] = useState<BillingFilters>(() => initialPending?.filters ?? defaultBillingFilters());
  const [selected, setSelected] = useState<Map<string, EmailSelectionRow>>(new Map());
  const [composing, setComposing] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [historyKey, setHistoryKey] = useState(0);

  const [serverPaginated, setServerPaginated] = useState(
    () => Boolean(initialPending && !initialPending.result.allRows),
  );
  const baseFiltersKey = useMemo(
    () =>
      JSON.stringify({
        period: filters.period,
        dateField: filters.dateField,
        from: filters.from,
        to: filters.to,
        partyType: filters.partyType,
        partyName: filters.partyName,
        employeeName: filters.employeeName,
        status: filters.status,
        overdueOnly: filters.overdueOnly,
      }),
    [
      filters.period,
      filters.dateField,
      filters.from,
      filters.to,
      filters.partyType,
      filters.partyName,
      filters.employeeName,
      filters.status,
      filters.overdueOnly,
    ],
  );
  const fullFiltersKey = useMemo(() => JSON.stringify(filters), [filters]);
  const loaderKey = serverPaginated ? fullFiltersKey : baseFiltersKey;
  const loader = useCallback(() => {
    const parsed = JSON.parse(loaderKey) as Partial<BillingFilters>;
    return loadEmailBilling(serverPaginated ? parsed : { ...defaultBillingFilters(), ...parsed });
  }, [loaderKey, serverPaginated]);
  const needsTemplates = composing || tab === "templates";
  const seeded =
    initialPending &&
    (initialPending.result.allRows
      ? baseFiltersKey ===
        JSON.stringify({
          period: initialPending.filters.period,
          dateField: initialPending.filters.dateField,
          from: initialPending.filters.from,
          to: initialPending.filters.to,
          partyType: initialPending.filters.partyType,
          partyName: initialPending.filters.partyName,
          employeeName: initialPending.filters.employeeName,
          status: initialPending.filters.status,
          overdueOnly: initialPending.filters.overdueOnly,
        })
      : audienceKey(initialPending.filters) === audienceKey(filters) &&
        initialPending.filters.page === filters.page &&
        initialPending.filters.pageSize === filters.pageSize &&
        initialPending.filters.sort === filters.sort &&
        initialPending.filters.dir === filters.dir)
      ? initialPending.result
      : null;
  const queue = useBillingResource(loader, tab === "pending", seeded);
  useEffect(() => {
    if (!queue.data || queue.loading) return;
    if (!queue.data.allRows && !serverPaginated) {
      setServerPaginated(true);
    } else if (queue.data.allRows && serverPaginated) {
      setServerPaginated(false);
    }
  }, [queue.data, queue.loading, serverPaginated]);
  const templateList = useBillingResource(loadEmailBillingTemplates, needsTemplates);
  const salesTemplateList = useBillingResource(loadSalesBillEmailTemplates, tab === "templates");
  const usage = useBillingResource(loadEmailBillingUsage, true);
  const templates = templateList.data ?? [];

  useEffect(() => { setVisited((current) => current.has(tab) ? current : new Set(current).add(tab)); }, [tab]);
  const lastAudience = useRef(audienceKey(filters));
  useEffect(() => { const key = audienceKey(filters); if (lastAudience.current !== key) { lastAudience.current = key; setSelected(new Map()); } }, [filters]);

  function showTab(next: TabId) {
    setTab(next);
    const url = next === "pending" ? pathname : `${pathname}?tab=${next}`;
    window.history.replaceState(window.history.state, "", url);
  }
  const onFilters = useCallback((patch: Partial<BillingFilters>) => {
    setFilters((current) => sanitizeBillingFilters({ ...current, ...patch, page: Object.keys(patch).every((k) => k === "page") ? patch.page ?? 1 : 1 }));
  }, []);

  type SetSelection = typeof setSelected;
  const adder = (set: SetSelection) => (rows: EmailSelectionRow[]) => {
    set((current) => { try { return merge(current, rows); } catch (err) { toast.error(errorText(err)); return current; } });
  };
  const toggler = (set: SetSelection) => (row: EmailBillingRow) => {
    set((current) => {
      if (current.has(row.id)) { const next = new Map(current); next.delete(row.id); return next; }
      try { return merge(current, [{ id: row.id, invoiceNo: row.invoiceNo, partyName: row.partyName, email: row.email, balance: row.balance, dueDate: row.dueDate, hasCollectionInvoice: row.hasCollectionInvoice }]); }
      catch (err) { toast.error(errorText(err)); return current; }
    });
  };
  const remover = (set: SetSelection) => (ids: string[]) => {
    set((current) => { const next = new Map(current); ids.forEach((id) => next.delete(id)); return next; });
  };

  function compose() {
    if (!canSend) return;
    // Templates load lazily (only on the Templates tab), so opening the composer
    // must not check for templates here: the effect below loads them and decides.
    // Clearing the choice lets the composer preselect First notice again.
    setTemplateId("");
    setComposing(true);
  }
  // The composer needs templates; load them as soon as it is requested, then close it if none exist.
  useEffect(() => {
    if (!composing) return;
    if (templateList.error) { toast.error(templateList.error); setComposing(false); return; }
    if (!templateList.data && !templateList.loading) { void templateList.refresh(); return; }
    if (templateList.data && !templateList.data.length) {
      toast.error("Create an email template first.");
      setComposing(false);
    }
  }, [composing, templateList]);

  function useTemplate(id: string) {
    setTemplateId(id);
    showTab("pending");
    if (selected.size && canSend) setComposing(true);
    else toast.message("Template selected. Choose invoices in the queue to continue.");
  }
  function afterSend() {
    setSelected(new Map());
    setHistoryKey((key) => key + 1);
    void Promise.all([queue.refresh(), usage.refresh()]);
  }

  return <div className="billing-workspace erp-english-only-pane flex min-h-0 min-w-0 flex-1 flex-col gap-5 pb-8" dir="ltr" lang="en">
    <Tabs value={tab} onValueChange={(value) => showTab(value as TabId)} className="flex min-h-0 min-w-0 flex-1 flex-col gap-5">
      {/* Desktop: section tabs and today's allowance sit in the app header beside the breadcrumb, sized like the dashboard period pill. */}
      <AppHeaderSlot>
        {/* Same segmented pill as the dashboard period toggle: equal columns, h-9 buttons, violet active segment. */}
        <SlidingTabsList value={tab} aria-label="Email billing sections" indicatorClassName="hidden" className="grid h-auto! w-auto gap-1 rounded-2xl bg-card" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
          {TABS.map(({ id, label, short }) => <SlidingTabsTrigger key={id} value={id} className="h-9! min-h-9! min-w-0 cursor-pointer rounded-xl border-2 border-transparent bg-clip-padding px-2 text-xs leading-none font-medium hover:bg-muted sm:px-4 md:text-sm data-active:bg-[var(--color-violet-soft)] data-active:text-[var(--color-ink-solid)]!"><span className="max-xl:hidden">{label}</span><span className="xl:hidden">{short}</span></SlidingTabsTrigger>)}
        </SlidingTabsList>
        <EmailAllowanceCounter usage={usage.data} className="md:h-9 md:px-3 md:self-auto md:gap-2 md:rounded-2xl md:text-sm" />
      </AppHeaderSlot>
      {/* Phone: the tabs and allowance stay in the page body. */}
      <div className="flex flex-col gap-2 md:hidden">
        <SlidingTabsList value={tab} aria-label="Email billing sections" indicatorClassName="bg-[var(--color-violet-soft)] shadow-none" className="billing-tabs h-auto! gap-1 rounded-2xl bg-card p-1">
          {TABS.map(({ id, label, short, icon: Icon }) => <SlidingTabsTrigger key={id} value={id} className="billing-tab h-11! min-h-11 min-w-0 gap-2 rounded-xl text-[11px] font-medium data-active:text-[var(--color-ink-solid)] md:text-sm">
            <Icon className="billing-tab-icon size-4 shrink-0" aria-hidden /><span className="billing-tab-short">{short}</span><span className="billing-tab-full">{label}</span>
          </SlidingTabsTrigger>)}
        </SlidingTabsList>
        <EmailAllowanceCounter usage={usage.data} />
      </div>
      <TabsContent value="pending" keepMounted={visited.has("pending")} className="min-w-0">
        <EmailQueue data={queue.data} loading={queue.loading} error={queue.error} filters={filters} selected={selected} canSend={canSend} 
          onFilters={onFilters} onAdd={adder(setSelected)} onToggle={toggler(setSelected)} onRemove={remover(setSelected)} onClear={() => setSelected(new Map())}
          onCompose={compose} refresh={() => void queue.refresh()} />
      </TabsContent>
      <TabsContent value="templates" keepMounted={visited.has("templates")} className="min-w-0">
        <EmailTemplatesPanel templates={templates} salesTemplates={salesTemplateList.data ?? []} loading={templateList.loading} error={templateList.error} canManage={canAutomate} canSend={canSend} onChanged={() => void templateList.refresh()} onUse={useTemplate} />
      </TabsContent>
      <TabsContent value="logs" keepMounted={visited.has("logs")} className="min-w-0">
        <EmailHistoryPanel canSend={canSend} refreshKey={historyKey} />
      </TabsContent>
    </Tabs>
    {composing && canSend && !templateList.data && !templateList.error ? <JadeedXLoader variant="overlay" messageKey="loading.preparingEmail" /> : null}
    {composing && canSend && templates.length ? <EmailComposer key={[...selected.keys()].join(",")} selected={[...selected.values()]} templates={templates} templateId={templateId} onTemplate={setTemplateId} onClose={() => setComposing(false)} onSent={afterSend} /> : null}
  </div>;
}
