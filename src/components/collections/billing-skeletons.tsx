import { History, Layers, ListFilter, Mail } from "lucide-react";
import { PlatformMobileCardList, PlatformTableShell } from "@/components/platform/platform-table";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
} from "@/components/collections/collections-table-classes";
import { cn } from "@/lib/utils";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { CollectionsBone, CollectionsRouteSkeleton } from "./collections-route-skeleton";
import "./whatsapp-billing/billing-workspace.css";
import { KpiRowSkeleton, KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

type BillingChannel = "email" | "whatsapp";
type QueueSkeletonProps = {
  channel: BillingChannel;
  monthly?: boolean;
  canSelect?: boolean;
  canTest?: boolean;
};

const TABS = [
  { label: "To remind", short: "Remind", icon: ListFilter },
  { label: "Message templates", short: "Templates", icon: Layers },
  { label: "Delivery history", short: "History", icon: History },
] as const;

function BillingMetricsSkeleton() {
  return (
    <>
      <div className="grid gap-3 md:hidden">
        <KpiSkeleton tone="hero" />
        <div className="grid grid-cols-3 gap-2.5">
          <KpiSkeleton size="sm" />
          <KpiSkeleton tone="risk" size="sm" />
          <KpiSkeleton tone="warn" size="sm" />
        </div>
      </div>
      <KpiRowSkeleton className="max-md:hidden">
        <KpiSkeleton tone="hero" visual="trend" />
        <KpiSkeleton />
        <KpiSkeleton tone="risk" />
        <KpiSkeleton tone="warn" />
      </KpiRowSkeleton>
    </>
  );
}

function BillingToolbarSkeleton({ canSelect = true, canTest = false }: { canSelect?: boolean; canTest?: boolean }) {
  return <div className="rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 shadow-[0_1px_2px_rgba(19,19,19,0.03)] md:px-4 md:py-3">
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex h-11 min-w-0 basis-full items-center gap-3 rounded-[12px]! bg-[var(--color-field)] px-3 md:h-10 lg:min-w-52 lg:flex-1 lg:basis-0">
        <CollectionsBone className="size-4 shrink-0 rounded-full!" /><CollectionsBone className="h-3 w-40 max-w-[75%]" />
      </div>
      <CollectionsBone className="h-11 w-24 rounded-[12px]! md:h-10" />
      <CollectionsBone className="h-11 w-20 rounded-[12px]! md:h-10" />
      {canSelect ? <CollectionsBone className="h-11 w-36 rounded-[12px]! md:h-10" /> : null}
      <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[var(--color-border-subtle)] lg:block" />
      {canTest ? <CollectionsBone className="size-11 rounded-[12px]! md:size-10" /> : null}
      <CollectionsBone className="size-11 rounded-[12px]! md:size-10" />
      <CollectionsBone className="size-11 rounded-[12px]! md:size-10" />
    </div>
  </div>;
}

/** Shares the live Pending Cash List table shell and column spacing. */
export function BillingInvoiceRowsSkeleton({ channel, monthly = false, count = 6 }: { channel: BillingChannel; monthly?: boolean; count?: number }) {
  const daysColumn = channel === "whatsapp" && monthly;
  const rows = Array.from({ length: count }, (_, index) => index);
  return <div role="status" aria-busy="true" aria-label="Loading invoices">
    <span className="sr-only">Loading invoices</span>
    <div aria-hidden>
      <div className="hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block">
        <PlatformTableShell embedded minWidth={850} className="scrollbar-hide">
          <thead className={COLLECTIONS_TABLE_THEAD}><tr>
            <th className={COLLECTIONS_TABLE_CHECK_HEAD}><CollectionsBone className="size-4 rounded!" /></th>
            <th className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48")}>Party</th>
            <th className={COLLECTIONS_TABLE_HEAD}>Invoice</th>
            {daysColumn ? <th className={COLLECTIONS_TABLE_HEAD}>Days</th> : null}
            <th className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Outstanding</th>
            <th className={COLLECTIONS_TABLE_HEAD}>Due</th>
            <th className={COLLECTIONS_TABLE_HEAD}>{channel === "email" ? "Email" : "WhatsApp"}</th>
            <th className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
          </tr></thead>
          <tbody>{rows.map((index) => <tr key={index} className="border-t border-[var(--color-border-subtle)]">
            <td className={COLLECTIONS_TABLE_CHECK_CELL}><CollectionsBone className="size-4 rounded!" /></td>
            <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64")}><div className="flex min-w-0 items-center gap-3">
              <CollectionsBone className="size-9 shrink-0 rounded-full!" />
              <div className="min-w-0 flex-1 space-y-2">
                <CollectionsBone className={cn("h-3.5 max-w-full", index % 2 ? "w-32" : "w-40")} />
                <CollectionsBone className="h-2.5 w-36 max-w-full" />
              </div>
            </div></td>
            <td className={COLLECTIONS_TABLE_CELL}><CollectionsBone className="h-3.5 w-24 max-w-full" /><CollectionsBone className="mt-2 h-2.5 w-20 max-w-full" /></td>
            {daysColumn ? <td className={COLLECTIONS_TABLE_CELL}><CollectionsBone className="h-3.5 w-16 max-w-full" /></td> : null}
            <td className={COLLECTIONS_TABLE_CELL}><div className="flex flex-col items-end gap-2"><CollectionsBone className="h-3.5 w-20" /><CollectionsBone className="h-2.5 w-14" /></div></td>
            <td className={COLLECTIONS_TABLE_CELL}><CollectionsBone className="h-3.5 w-24" /><CollectionsBone className="mt-2 h-2.5 w-20" /></td>
            <td className={COLLECTIONS_TABLE_CELL}><CollectionsBone className="h-5 w-16 rounded-full!" /><CollectionsBone className="mt-2 h-2.5 w-24" /></td>
            <td className={COLLECTIONS_TABLE_CELL}><CollectionsBone className="ml-auto h-2 w-5 rounded-full!" /></td>
          </tr>)}</tbody>
        </PlatformTableShell>
      </div>
      <PlatformMobileCardList className="rounded-t-none border-t-0">{rows.map((index) => <article key={index} className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <div className="flex min-h-11 items-center"><CollectionsBone className="size-4 rounded!" /></div>
          <div className="flex min-w-0 flex-1 items-center gap-3"><CollectionsBone className="size-9 shrink-0 rounded-full!" /><div className="min-w-0 flex-1 space-y-2"><CollectionsBone className="h-3.5 w-32 max-w-full" /><CollectionsBone className="h-3 w-36 max-w-full" /></div></div>
          <CollectionsBone className="h-8 w-8 shrink-0 rounded-full!" />
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5"><CollectionsBone className="h-3 w-16" /><CollectionsBone className="h-5 w-24" /></div>
          <div className="space-y-1.5">{daysColumn ? <CollectionsBone className="ml-auto h-3.5 w-16" /> : null}<CollectionsBone className="ml-auto h-3 w-20" /><CollectionsBone className="ml-auto h-3 w-16" /></div>
        </div>
        <div className="flex h-5 items-center justify-between gap-2"><CollectionsBone className="h-5 w-16 rounded-full!" /><CollectionsBone className="h-3 w-24 max-w-[50%]" /></div>
      </article>)}</PlatformMobileCardList>
    </div>
  </div>;
}

function BillingQueueLayout({ channel, monthly = false, canSelect = true, canTest = channel === "whatsapp" }: QueueSkeletonProps) {
  return <div className="flex min-w-0 flex-col gap-4">
    <BillingMetricsSkeleton />
    <div className="min-w-0">
      <BillingToolbarSkeleton canSelect={canSelect} canTest={canTest} />
      <BillingInvoiceRowsSkeleton channel={channel} monthly={monthly} />
      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="grid flex-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center"><CollectionsBone className="mx-auto h-3 w-40 sm:mx-0" /><div className="flex justify-center gap-1">{[0, 1, 2, 3].map((index) => <CollectionsBone key={index} className="size-8 rounded-full! sm:size-9" />)}</div></div>
        <CollectionsBone className="h-11 w-28 self-center rounded-xl!" />
      </div>
    </div>
  </div>;
}

/** Initial client fetches use the same layout as the route's streaming fallback. */
export function BillingQueueSkeleton(props: QueueSkeletonProps) {
  return <CollectionsRouteSkeleton label="Loading billing invoices"><BillingQueueLayout {...props} /></CollectionsRouteSkeleton>;
}

export type BillingSkeletonTab = "pending" | "monthly" | "templates" | "logs" | "usage";

const TAB_INDEX: Record<BillingSkeletonTab, number> = { pending: 0, monthly: 1, templates: 2, logs: 3, usage: -1 };

/** Layout of the Delivery history tab: summary cards, template rows, then the message list. */
function BillingHistoryLayout() {
  return <div className="flex min-w-0 flex-col gap-5">
    <div className="flex flex-wrap items-stretch gap-5">
      <div className="min-w-0 flex-[1.6_1_560px] rounded-3xl bg-card p-5 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><CollectionsBone className="h-4 w-40" /><CollectionsBone className="mt-3 h-12 w-36 md:h-14" /></div>
          <div className="flex flex-col items-end gap-2"><CollectionsBone className="h-4 w-36" /><CollectionsBone className="h-9 w-24" /></div>
        </div>
        <CollectionsBone className="mt-6 h-4 w-full rounded-lg" />
        <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-3">
          {[0, 1, 2, 3, 4].map((index) => <div key={index} className="rounded-2xl bg-[var(--color-field)] px-3.5 pt-3.5 pb-3"><CollectionsBone className="h-3.5 w-16" /><CollectionsBone className="mt-3 h-6 w-10" /><CollectionsBone className="mt-2 h-3 w-20" /></div>)}
        </div>
      </div>
      <div className="min-w-0 flex-[1_1_360px] rounded-3xl bg-card p-5 md:p-7">
        <CollectionsBone className="h-4 w-28" />
        <div className="mt-4 flex gap-1.5">{[0, 1, 2, 3, 4, 5, 6].map((index) => <CollectionsBone key={index} className="h-44 flex-1 rounded-2xl!" />)}</div>
        <div className="mt-4 flex gap-2"><CollectionsBone className="h-10 w-28 rounded-[12px]!" /><CollectionsBone className="h-10 w-20 rounded-[12px]!" /><CollectionsBone className="h-10 flex-1 rounded-[12px]!" /></div>
      </div>
    </div>
    <div className="flex flex-wrap items-stretch gap-5">
      <div className="min-w-0 flex-[1.6_1_560px] rounded-3xl bg-card p-5 md:p-7">
        <CollectionsBone className="h-5 w-36" />
        <div className="mt-5 space-y-5">{[0, 1, 2].map((index) => <div key={index}><CollectionsBone className="h-4 w-40" /><CollectionsBone className="mt-3 h-2 w-full rounded" /></div>)}</div>
      </div>
      <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
        <div className="rounded-3xl bg-[var(--color-lime)] px-6 py-6 md:px-7"><CollectionsBone light className="h-4 w-32" /><CollectionsBone light className="mt-4 h-10 w-48" /></div>
        <div className="flex-1 rounded-3xl bg-card px-6 py-6 md:px-7"><CollectionsBone className="h-4 w-28" /><CollectionsBone className="mt-4 h-8 w-32" /></div>
      </div>
    </div>
    <div className="overflow-hidden rounded-3xl bg-card p-4 md:p-5">
      <CollectionsBone className="h-5 w-24" />
      <CollectionsBone className="mt-3.5 h-12 w-full rounded-[14px]!" />
      <div className="mt-3.5 flex gap-1.5">{[0, 1, 2, 3, 4, 5].map((index) => <CollectionsBone key={index} className="h-11 w-24 rounded-[14px]!" />)}</div>
      <div className="mt-4 space-y-4">{[0, 1, 2, 3].map((index) => <div key={index} className="flex items-center gap-3"><CollectionsBone className="size-10 rounded-full!" /><div className="flex-1"><CollectionsBone className="h-3.5 w-48 max-w-full" /><CollectionsBone className="mt-2 h-3 w-32 max-w-full" /></div><CollectionsBone className="h-7 w-16 rounded-full!" /></div>)}</div>
    </div>
  </div>;
}

/** Layout of the Message templates tab: the notice list beside the message preview. */
function BillingTemplatesLayout() {
  return <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
    <div className="min-w-0 self-start overflow-hidden rounded-3xl bg-card">
      <div className="border-b border-[var(--color-border-subtle)] px-5 py-4"><CollectionsBone className="h-4 w-32" /><CollectionsBone className="mt-2 h-3 w-64 max-w-full" /></div>
      <div className="space-y-2 p-3">{[0, 1, 2, 3].map((index) => <div key={index} className="flex items-start gap-3 rounded-2xl p-4"><CollectionsBone className="size-5 rounded-full!" /><div className="flex-1"><CollectionsBone className="h-4 w-36" /><CollectionsBone className="mt-2 h-3 w-64 max-w-full" /></div></div>)}</div>
    </div>
    <div className="min-w-0 rounded-3xl bg-card p-4 md:p-5"><CollectionsBone className="mb-4 h-4 w-32" /><CollectionsBone className="h-96 w-full rounded-2xl!" /></div>
  </div>;
}

/** Desktop header version of the section tabs, sized like the dashboard period pill (h-9, text-sm). */
function BillingHeaderTabsSkeleton({ active }: { active: number }) {
  return <div className="grid gap-1 rounded-2xl bg-card" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>{TABS.map(({ label, short }, index) => <div key={label} className={cn("flex h-9 items-center justify-center whitespace-nowrap rounded-xl border-2 border-transparent bg-clip-padding px-2 text-xs leading-none font-medium sm:px-4 md:text-sm", index === active ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "text-muted-foreground")}><span className="max-xl:hidden">{label}</span><span className="xl:hidden">{short}</span></div>)}</div>;
}

/** Desktop header version of the email allowance pill (h-9). */
function EmailAllowanceHeaderSkeleton() {
  return <div className="flex h-9 shrink-0 items-center gap-2 rounded-2xl bg-card px-3"><Mail className="size-4 text-muted-foreground" /><CollectionsBone className="h-3 w-28" /><CollectionsBone className="size-6 rounded-full!" /></div>;
}

export function BillingPageSkeleton({ channel, tab = "pending" }: { channel: BillingChannel; tab?: BillingSkeletonTab }) {
  const active = TAB_INDEX[tab];
  const email = channel === "email";
  return <CollectionsRouteSkeleton label={`Loading ${email ? "email" : "WhatsApp"} billing`} className="billing-workspace flex flex-col gap-5 pb-8">
    {/* Desktop: tabs (and the email allowance) render in the app header, matching the loaded page. */}
    <AppHeaderSlot>
      <div aria-hidden className="flex items-center gap-2">
        <BillingHeaderTabsSkeleton active={active} />
        {email ? <EmailAllowanceHeaderSkeleton /> : null}
      </div>
    </AppHeaderSlot>
    {/* Phone: tabs and allowance stay in the body. */}
    <div className="flex flex-col gap-2 md:hidden">
      <div className="billing-tabs h-auto gap-1 rounded-2xl bg-card p-1">{TABS.map(({ label, short, icon: Icon }, index) => <div key={label} className={cn("billing-tab flex h-11 min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-transparent text-[11px] font-medium md:text-sm", index === active ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "text-muted-foreground")}>
        <Icon className="billing-tab-icon size-4 shrink-0" aria-hidden /><span className="billing-tab-short">{short}</span><span className="billing-tab-full">{label}</span>
      </div>)}</div>
      {email ? <div className="flex h-11 shrink-0 items-center gap-3 self-end rounded-2xl bg-card px-4"><Mail className="size-4 text-muted-foreground" /><CollectionsBone className="h-3 w-28" /><CollectionsBone className="size-8 rounded-full!" /></div> : null}
    </div>
    {tab === "logs" ? <BillingHistoryLayout /> : tab === "templates" ? <BillingTemplatesLayout /> : <BillingQueueLayout channel={channel} monthly={tab === "monthly"} />}
  </CollectionsRouteSkeleton>;
}
