"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { History, Layers, ListFilter } from "lucide-react";
import { loadWhatsAppBilling, loadWhatsAppBillingApprovedTemplate, loadWhatsAppBillingDocumentPdfTemplate, loadWhatsAppBillingFirstNoticeTemplate, loadWhatsAppBillingMessageGrants, loadWhatsAppBillingTemplates, prepareWhatsAppBillingRemind } from "@/actions/whatsapp-billing";
import { EnglishOnlyContent } from "@/components/language-provider";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { SlidingTabsList, SlidingTabsTrigger, Tabs, TabsContent } from "@/components/ui/tabs";
import { billingNoticeType, isBillingFirstNotice } from "@/lib/collections/whatsapp-billing/render";
import { billingLocationParams, readBillingLocation, type BillingLocation, type BillingTab } from "@/lib/collections/whatsapp-billing/billing-url-state";
import { defaultBillingFilters, sanitizeBillingFilters, type BillingFilters, type BillingLogFilters } from "@/lib/collections/whatsapp-billing/filters";
import type { BillingListResult } from "@/lib/collections/whatsapp-billing/types";
import { audienceFilterKey, mergeSelection } from "@/lib/collections/whatsapp-billing/workspace";
import type { BillingRow, BillingSelectionRow } from "@/lib/collections/whatsapp-billing/types";
import { errorText } from "./whatsapp-billing/billing-ui";
import { TestMessageDialog } from "./whatsapp-billing/contact-dialogs";
import { HistoryPanel } from "./whatsapp-billing/history-panel";
import { PendingQueue } from "./whatsapp-billing/pending-queue";
import { ReminderComposer } from "./whatsapp-billing/reminder-composer";
import { TemplatesPanel } from "./whatsapp-billing/templates-panel";
import { useBillingResource } from "./whatsapp-billing/use-billing-resource";
import "./whatsapp-billing/billing-workspace.css";

const TABS = [
  { id: "pending", label: "To remind", short: "Remind", icon: ListFilter },
  { id: "templates", label: "Message templates", short: "Templates", icon: Layers },
  { id: "logs", label: "Delivery history", short: "History", icon: History },
] as const;

const loadTemplateList = async () => (await loadWhatsAppBillingTemplates()).filter((template) => billingNoticeType(template.name));

function readLocation(params: URLSearchParams): BillingLocation {
  return readBillingLocation(params);
}

function locationParams(location: BillingLocation) {
  return billingLocationParams(location);
}

export function WhatsAppBillingWorkspace({
  companyName,
  canSend,
  canAutomate,
  initialPending = null,
}: {
  companyName: string;
  canSend: boolean;
  canAutomate: boolean;
  initialPending?: { filters: BillingFilters; result: BillingListResult } | null;
}) {
  return (
    <EnglishOnlyContent>
      <BillingWorkspace
        companyName={companyName}
        canSend={canSend}
        canAutomate={canAutomate}
        initialPending={initialPending}
      />
    </EnglishOnlyContent>
  );
}

function sameBillingFilters(left: BillingFilters, right: BillingFilters) {
  return (Object.keys(left) as (keyof BillingFilters)[]).every((key) => left[key] === right[key]);
}

function BillingWorkspace({
  companyName,
  canSend,
  canAutomate,
  initialPending,
}: {
  companyName: string;
  canSend: boolean;
  canAutomate: boolean;
  initialPending: { filters: BillingFilters; result: BillingListResult } | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const [location, setLocation] = useState(() => readLocation(new URLSearchParams(searchParamsKey)));
  const locationRef = useRef(location);
  useLayoutEffect(() => {
    locationRef.current = location;
  }, [location]);
  useEffect(() => {
    const next = readLocation(new URLSearchParams(searchParamsKey));
    if (locationParams(next).toString() === locationParams(locationRef.current).toString()) return;
    setLocation(next);
  }, [searchParamsKey]);
  const { tab, filters, log } = location;
  const [visited, setVisited] = useState<ReadonlySet<BillingTab>>(() => new Set([tab]));
  const [selected, setSelected] = useState<Map<string, BillingSelectionRow>>(new Map());
  const [templateId, setTemplateId] = useState("");
  const [composing, setComposing] = useState(false);
  const [sendRoute, setSendRoute] = useState<{ destination: "parent" | "member"; expectedParentId: string | null }>({ destination: "member", expectedParentId: null });
  const [testing, setTesting] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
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
    return loadWhatsAppBilling(serverPaginated ? parsed : { ...defaultBillingFilters(), ...parsed });
  }, [loaderKey, serverPaginated]);
  // Composer now loads its own templates & approved bodies in one batched call (`loadWhatsAppBillingComposerBoot`).
  const needsTemplates = tab === "templates" || testing !== null;
  const needsApprovedBody = needsTemplates;
  const seededPending =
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
      : sameBillingFilters(initialPending.filters, filters))
      ? initialPending.result
      : null;
  const queue = useBillingResource(loader, tab === "pending", seededPending);
  useEffect(() => {
    if (!queue.data || queue.loading) return;
    if (!queue.data.allRows && !serverPaginated) {
      setServerPaginated(true);
    } else if (queue.data.allRows && serverPaginated) {
      setServerPaginated(false);
    }
  }, [queue.data, queue.loading, serverPaginated]);
  const templateList = useBillingResource(loadTemplateList, needsTemplates);
  const approved = useBillingResource(loadWhatsAppBillingApprovedTemplate, needsApprovedBody);
  const firstNotice = useBillingResource(loadWhatsAppBillingFirstNoticeTemplate, needsApprovedBody);
  const documentPdf = useBillingResource(loadWhatsAppBillingDocumentPdfTemplate, needsApprovedBody);
  const messageGrants = useBillingResource(loadWhatsAppBillingMessageGrants, needsTemplates || composing);
  const templates = templateList.data ?? queue.data?.templates.filter((item) => billingNoticeType(item.name)) ?? [];
  // Send dialogs offer only the notices granted to this company. The Message templates tab filters the same list.
  const sendTemplates = templates.filter((item) => messageGrants.data?.[billingNoticeType(item.name) ?? ""] === true);
  const firstNoticeTemplateId = sendTemplates.find((item) => isBillingFirstNotice(item.name))?.id ?? sendTemplates[0]?.id ?? "";
  const chosenTemplateId = sendTemplates.some((item) => item.id === templateId) ? templateId : firstNoticeTemplateId;
  const audienceKey = audienceFilterKey(filters);
  const lastAudience = useRef(audienceKey);
  useEffect(() => { setVisited((current) => current.has(tab) ? current : new Set(current).add(tab)); }, [tab]);
  const remindHandled = useRef<string | null>(null);
  const legacyTabRewritten = useRef(false);
  useLayoutEffect(() => {
    if (legacyTabRewritten.current) return;
    legacyTabRewritten.current = true;
    const requested = searchParams.get("tab");
    if (requested !== "automations" && requested !== "usage") return;
    const query = locationParams(locationRef.current).toString();
    const url = query ? `${pathname}?${query}` : pathname;
    window.history.replaceState(window.history.state, "", url);
  }, [pathname, searchParams]);
  useEffect(() => {
    if (lastAudience.current !== audienceKey) { lastAudience.current = audienceKey; setSelected(new Map()); }
  }, [audienceKey]);
  useEffect(() => {
    if (!queue.data || queue.loading) return;
    setSelected((current) => {
      const next = new Map(current);
      for (const row of queue.data!.rows) if (next.has(row.id)) { if (!row.selectable) next.delete(row.id); else next.set(row.id, row); }
      return next;
    });
  }, [queue.data, queue.loading]);

  const commit = useCallback((next: BillingLocation) => {
    setLocation(next);
    const query = locationParams(next).toString();
    const url = query ? `${pathname}?${query}` : pathname;
    window.history.replaceState(window.history.state, "", url);
  }, [pathname]);
  const onFilters = useCallback((patch: Partial<BillingFilters>) => {
    const current = locationRef.current;
    const onlyPage = Object.keys(patch).every((key) => key === "page");
    const next = sanitizeBillingFilters({ ...current.filters, ...patch, page: onlyPage ? patch.page ?? 1 : 1 });
    commit({ ...current, filters: next });
  }, [commit]);
  const onLog = useCallback((patch: Partial<BillingLogFilters>) => {
    const current = locationRef.current;
    commit({ ...current, log: { ...current.log, ...patch } });
  }, [commit]);
  const onRefreshed = useCallback((rows: BillingSelectionRow[]) => {
    setSelected(new Map(rows.map((row) => [row.id, row])));
  }, [setSelected]);
  const clearSelection = useCallback(() => setSelected(new Map()), []);
  function add(rows: BillingSelectionRow[]) {
    // Check synchronously so a limit error is reported before scheduling a state update.
    try { const next = mergeSelection(selected, rows); setSelected(next); } catch (err) { toast.error(errorText(err)); }
  }
  function removeIds(ids: string[]) { setSelected((current) => { const next = new Map(current); ids.forEach((id) => next.delete(id)); return next; }); }
  function toggle(row: BillingRow) {
    setSelected((current) => {
      if (current.has(row.id)) { const next = new Map(current); next.delete(row.id); return next; }
      try { return mergeSelection(current, [row]); } catch { return current; }
    });
    if (!selected.has(row.id) && selected.size >= 1000) toast.error("Select up to 1,000 invoices at a time.");
  }
  useEffect(() => {
    const id = searchParams.get("remind");
    if (!id || remindHandled.current === id) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!canSend) {
          if (cancelled) return;
          remindHandled.current = id;
          commit({ ...locationRef.current, tab: locationRef.current.tab });
          toast.error("You can't send WhatsApp reminders.");
          return;
        }
        // `remind` may hold several receivable ids (a client line with several bills).
        const ids = id.split(",").filter(Boolean);
        const results = await Promise.all(ids.map((one) => prepareWhatsAppBillingRemind(one)));
        if (cancelled) return;
        remindHandled.current = id;
        commit({ ...locationRef.current, tab: "pending" });
        const ready = results.flatMap((result) => (result.ok ? [result.row] : []));
        if (!ready.length) {
          const first = results[0];
          toast.error(first && !first.ok ? first.reason : "Nothing to remind.");
          return;
        }
        if (ready.length < results.length) toast.message(`${results.length - ready.length} bill(s) can't be reminded and were skipped.`);
        setSelected(new Map(ready.map((row) => [row.id, row])));
        setTemplateId("");
        setComposing(true);
      } catch (err) {
        if (!cancelled) toast.error(errorText(err));
      }
    })();
    return () => { cancelled = true; };
  }, [searchParams, canSend, commit]);
  function showTab(next: BillingTab) {
    if (sending) return;
    commit({ ...locationRef.current, tab: next });
  }
  function useNotice(id: string) { setTemplateId(id); showTab("pending"); if (selected.size && canSend) setComposing(true); else toast.message("Notice selected. Choose invoices in the queue to continue."); }
  return <div className="billing-workspace erp-english-only-pane flex min-h-0 min-w-0 flex-1 flex-col gap-5 pb-8" dir="ltr" lang="en">
    <Tabs value={tab} onValueChange={(value) => showTab(value as BillingTab)} className="flex min-h-0 min-w-0 flex-1 flex-col gap-5">
      {/* Desktop: section tabs sit in the app header beside the breadcrumb, sized like the dashboard period pill. */}
      <AppHeaderSlot>
        {/* Same segmented pill as the dashboard period toggle: equal columns, h-9 buttons, violet active segment. */}
        <SlidingTabsList value={tab} aria-label="WhatsApp billing sections" indicatorClassName="hidden" className="grid h-auto! w-auto gap-1 rounded-2xl bg-card" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
          {TABS.map(({ id, label, short }) => <SlidingTabsTrigger key={id} value={id} disabled={sending} className="h-9! min-h-9! min-w-0 cursor-pointer rounded-xl border-2 border-transparent bg-clip-padding px-2 text-xs leading-none font-medium hover:bg-muted sm:px-4 md:text-sm data-active:bg-[var(--color-violet-soft)] data-active:text-[var(--color-ink-solid)]!"><span className="max-xl:hidden">{label}</span><span className="xl:hidden">{short}</span></SlidingTabsTrigger>)}
        </SlidingTabsList>
      </AppHeaderSlot>
      {/* Phone: the tabs stay in the page body. */}
      <div className="md:hidden">
        <SlidingTabsList value={tab} aria-label="WhatsApp billing sections" indicatorClassName="bg-[var(--color-violet-soft)] shadow-none" className="billing-tabs h-auto! gap-1 rounded-2xl bg-card p-1">
          {TABS.map(({ id, label, short, icon: Icon }) => <SlidingTabsTrigger key={id} value={id} disabled={sending} className="billing-tab h-11! min-h-11 min-w-0 gap-2 rounded-xl text-[11px] font-medium  data-active:text-[var(--color-ink-solid)]!"><Icon className="billing-tab-icon size-4 shrink-0" aria-hidden /><span className="billing-tab-short">{short}</span><span className="billing-tab-full">{label}</span></SlidingTabsTrigger>)}
        </SlidingTabsList>
      </div>
      <TabsContent value="pending" keepMounted={visited.has("pending")} className="min-w-0"><PendingQueue data={queue.data} loading={queue.loading} error={queue.error} filters={filters} selected={selected} canSend={canSend} canAutomate={false} onFilters={onFilters} onAdd={add} onToggle={toggle} onRemove={removeIds} onClear={clearSelection} onCompose={(route) => { setTemplateId(firstNoticeTemplateId); setSendRoute(route); setComposing(true); }} onAutomate={() => undefined} onTest={() => setTesting(chosenTemplateId)} refresh={() => void queue.refresh()} /></TabsContent>
      <TabsContent value="templates" keepMounted={visited.has("templates")} className="min-w-0"><TemplatesPanel templates={templates} body={approved.data?.body ?? ""} templateName={approved.data?.templateName ?? "erp_party_document"} firstNoticeBody={firstNotice.data?.body ?? ""} firstNoticeTemplateName={firstNotice.data?.templateName ?? "erp_party_document_first_notice"} documentPdfBody={documentPdf.data?.body ?? ""} documentPdfTemplateName={documentPdf.data?.templateName ?? "erp_document_pdf"} companyName={companyName} canSend={canSend} canUse={canSend || canAutomate} grants={messageGrants.data} loading={(templateList.loading && !templates.length) || (approved.loading && !approved.data) || (firstNotice.loading && !firstNotice.data) || (messageGrants.loading && !messageGrants.data)} error={templateList.error || approved.error || firstNotice.error || messageGrants.error} onRetry={() => { void templateList.refresh(); void approved.refresh(); void firstNotice.refresh(); void documentPdf.refresh(); void messageGrants.refresh(); }} onUse={useNotice} onTest={setTesting} /></TabsContent>
      <TabsContent value="logs" keepMounted={visited.has("logs")} className="min-w-0"><HistoryPanel canSend={canSend} log={log} onLog={onLog} templates={templates} /></TabsContent>
    </Tabs>
    {composing && canSend ? <ReminderComposer selected={[...selected.values()]} sendRoute={sendRoute} templates={sendTemplates} templateId={chosenTemplateId} companyName={companyName} approvedBody={approved.data?.body ?? ""} firstNoticeBody={firstNotice.data?.body ?? ""} onClose={() => setComposing(false)} onRefreshed={onRefreshed} onBusy={setSending} onSent={() => { clearSelection(); void queue.refresh(); }} onHistory={(failed) => { setComposing(false); const current = locationRef.current; commit({ ...current, tab: "logs", log: { ...current.log, status: failed ? "failed" : "", page: 1 } }); }} onTest={() => setTesting(chosenTemplateId)} /> : null}
    {testing !== null && canSend ? <TestMessageDialog templates={sendTemplates} initialTemplateId={testing} approvedBody={approved.data?.body ?? ""} firstNoticeBody={firstNotice.data?.body ?? ""} companyName={companyName} onClose={() => setTesting(null)} /> : null}
  </div>;
}
