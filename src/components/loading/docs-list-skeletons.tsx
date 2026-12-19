"use client";

import { useEffect } from "react";
import { Send } from "lucide-react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { SkeletonPage } from "@/components/loading/erp-skeletons";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_DIVIDER,
} from "@/components/collections/collections-table-classes";
import { cn } from "@/lib/utils";
import { KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

/** Quotations list: header New button, one search row, 7-column table, footer. No KPI row. */
export function SkeletonQuotationList() {
  return (
    <SkeletonPage label="Loading quotations" className="space-y-4 pb-8">
      <AppHeaderSlot>
        <div className="h-11 w-44 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)]/85 px-5 py-3">
          <Bone className="erp-ld-bone-light h-full w-full" />
        </div>
      </AppHeaderSlot>

      <section className="min-w-0">
        <div className="rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 shadow-[0_1px_2px_rgba(19,19,19,0.03)] md:px-4 md:py-3">
          <div className="flex h-11 min-w-0 items-center gap-2.5 rounded-[12px] bg-[var(--color-field)] px-3 md:h-10">
            <Bone className="size-4 shrink-0 rounded-full!" />
            <Bone className="h-3 w-44 max-w-[60%]" />
          </div>
        </div>

        <div className="hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block">
          <table className="w-full min-w-[720px] border-collapse">
            <thead className={COLLECTIONS_TABLE_THEAD}>
              <tr>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[9rem] px-4")}><Bone className="h-3 w-8" /></th>
                <th className={COLLECTIONS_TABLE_HEAD}><Bone className="h-3 w-20" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[9rem]")}><Bone className="h-3 w-24" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[7.5rem]")}><Bone className="h-3 w-20" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[8rem] text-right")}><Bone className="ml-auto h-3 w-10" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[7rem]")}><Bone className="h-3 w-12" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[9rem] text-right")}><Bone className="ml-auto h-3 w-14" /></th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }, (_, index) => (
                <tr key={index} className="border-t border-[var(--color-border-subtle)]">
                  <td className={cn(COLLECTIONS_TABLE_CELL, "px-4")}><Bone className="h-3.5 w-24" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <div className="flex items-center gap-2.5">
                      <Bone className="size-8 shrink-0 rounded-full!" />
                      <Bone className={cn("h-3.5 max-w-full", index % 2 ? "w-36" : "w-44")} />
                    </div>
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="h-3.5 w-20" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="h-3.5 w-16" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="ml-auto h-3.5 w-20" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="h-5 w-16 rounded-full!" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <div className="flex items-center justify-end gap-1">
                      <Bone className="h-8 w-14 rounded-[10px]!" />
                      <Bone className="h-8 w-12 rounded-[10px]!" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:hidden">
          {Array.from({ length: 5 }, (_, index) => (
            <li key={index} className="space-y-3 border-t border-[var(--color-border-subtle)] p-4 first:border-t-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-2">
                  <Bone className="h-3.5 w-28" />
                  <div className="flex items-center gap-1.5">
                    <Bone className="size-5 shrink-0 rounded-full!" />
                    <Bone className="h-3 w-40 max-w-full" />
                  </div>
                  <Bone className="h-3 w-48 max-w-full" />
                </div>
                <Bone className="h-5 w-16 shrink-0 rounded-full!" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Bone className="h-3 w-10" />
                <Bone className="h-4 w-20" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Bone className="h-10 w-20 rounded-[12px]!" />
                <Bone className="h-10 w-20 rounded-[12px]!" />
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex flex-1 items-center gap-2">
            <Bone className="h-3 w-40" />
            <Bone className="size-11 rounded-xl!" />
            <Bone className="size-11 rounded-xl!" />
          </div>
          <div className="flex items-center justify-center md:justify-end">
            <Bone className="h-11 w-28 rounded-xl!" />
          </div>
        </div>
      </section>
    </SkeletonPage>
  );
}

function SkeletonSegments({ count, tones }: { count: number; tones: string[] }) {
  return (
    <div className="grid h-[141px] gap-1.5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-2" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
      {tones.map((tint, i) => (
        <div key={i} className={cn("flex flex-col justify-between rounded-[calc(var(--radius-card)-8px)] px-3 py-3", tint)}>
          <Bone className="h-3 w-12" />
          <Bone className="h-6 w-10" />
        </div>
      ))}
    </div>
  );
}

/** md+ overview row: hero total with trend, status group, FBR group, New card (mirrors DocListOverview). */
function SkeletonOverview() {
  return (
    <div className="grid grid-cols-2 gap-3 max-md:hidden xl:[grid-template-columns:minmax(0,3.4fr)_minmax(0,3fr)_minmax(0,2fr)_minmax(0,15rem)]">
      <KpiSkeleton tone="hero" visual="trend" />
      <div className="order-3 xl:order-2">
        <SkeletonSegments count={3} tones={["bg-[var(--color-violet-soft)]", "bg-[var(--color-lime)]", "bg-[var(--color-warning-tint)]"]} />
      </div>
      <div className="order-4 xl:order-3">
        <SkeletonSegments count={2} tones={["bg-[var(--color-success-tint)]", "bg-[var(--color-danger-tint)]"]} />
      </div>
      <KpiSkeleton tone="action" className="order-2 xl:order-4" />
    </div>
  );
}

/** Placeholder for the sale invoice "Fiscalize invoices" button (desktop header and mobile header). */
function FiscalizeButtonSkeleton({ mobile = false }: { mobile?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "inline-flex h-10 w-fit items-center gap-2 bg-[var(--color-ink-solid)] px-4",
        mobile ? "min-h-11 rounded-[14px]" : "rounded-full"
      )}
    >
      <Send className="size-4 shrink-0 text-white/40" />
      <Bone className="erp-ld-bone-light h-2.5 w-[7.5rem]" />
    </div>
  );
}

/** Mounts the Fiscalize placeholder into the desktop header slot and the mobile header actions. */
function FiscalizeHeaderSkeleton() {
  const setMobileHeaderActions = useSetMobileHeaderActions();
  useEffect(() => {
    if (!setMobileHeaderActions) return;
    setMobileHeaderActions(<FiscalizeButtonSkeleton mobile />);
    return () => setMobileHeaderActions(null);
  }, [setMobileHeaderActions]);
  return (
    <AppHeaderSlot>
      <FiscalizeButtonSkeleton />
    </AppHeaderSlot>
  );
}

/** Sale invoices pass `fiscalize` so the header shows the same Fiscalize button as the live list. */
export function SkeletonDocumentList({ fiscalize = false }: { fiscalize?: boolean }) {
  return (
    <SkeletonPage label="Loading documents" className="flex flex-col gap-4 sm:gap-6">
      {fiscalize ? <FiscalizeHeaderSkeleton /> : null}
      <div className="grid gap-3 md:hidden">
        <KpiSkeleton tone="hero" />
        <div className="grid grid-cols-3 gap-2.5">
          <KpiSkeleton tone="info" size="sm" />
          <KpiSkeleton tone="hero" size="sm" />
          <KpiSkeleton tone="warn" size="sm" />
        </div>
      </div>
      <SkeletonOverview />

      <section className="min-w-0">
        <div className="rounded-t-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 shadow-[0_1px_2px_rgba(19,19,19,0.03)] md:px-4 md:py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-11 min-w-0 basis-full items-center gap-2.5 rounded-[12px] bg-[var(--color-field)] px-3 md:h-10 lg:min-w-52 lg:flex-1 lg:basis-0">
              <Bone className="size-4 shrink-0 rounded-full!" />
              <Bone className="h-3 w-44 max-w-[75%]" />
            </div>
            <Bone className="h-11 w-28 shrink-0 rounded-[12px]! md:hidden" />
            <Bone className="h-11 w-28 shrink-0 rounded-[12px]! md:h-10" />
            <Bone className="h-11 w-28 shrink-0 rounded-[12px]! md:h-10" />
            <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
            <Bone className="h-11 w-24 shrink-0 rounded-[12px]! md:h-10" />
          </div>
        </div>

        <div className="hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block">
          <table className="w-full min-w-[720px] border-collapse">
            <thead className={COLLECTIONS_TABLE_THEAD}>
              <tr>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[7.25rem] px-4")}><Bone className="h-3 w-14" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[34%]")}><Bone className="h-3 w-20" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[6.75rem]")}><Bone className="h-3 w-12" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[8.5rem]")}><Bone className="h-3 w-14" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-[7.5rem] text-right")}><Bone className="ml-auto h-3 w-14" /></th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "w-20 text-right")}><Bone className="ml-auto h-3 w-12" /></th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }, (_, index) => (
                <tr key={index} className="border-t border-[var(--color-border-subtle)]">
                  <td className={cn(COLLECTIONS_TABLE_CELL, "px-4")}><Bone className="h-3.5 w-20" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><div className="flex items-center gap-2.5"><Bone className="size-8 shrink-0 rounded-full!" /><Bone className={cn("h-3.5 max-w-full", index % 2 ? "w-36" : "w-48")} /></div></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="h-3.5 w-20" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="h-5 w-16 rounded-full!" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="ml-auto h-3.5 w-20" /></td>
                  <td className={COLLECTIONS_TABLE_CELL}><Bone className="ml-auto h-2 w-5 rounded-full!" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:hidden">
          {Array.from({ length: 5 }, (_, index) => (
            <li key={index} className="flex items-start justify-between gap-3 border-t border-[var(--color-border-subtle)] p-4 first:border-t-0">
              <div className="min-w-0 flex-1 space-y-2">
                <Bone className="h-3.5 w-28" />
                <div className="flex items-center gap-1.5"><Bone className="size-5 shrink-0 rounded-full!" /><Bone className="h-3 w-40 max-w-full" /></div>
                <div className="flex items-center gap-2">
                  <Bone className="h-3 w-16" />
                  <Bone className="h-5 w-16 rounded-full!" />
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <Bone className="h-4 w-20" />
                <Bone className="size-8 rounded-lg!" />
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex-1"><Bone className="h-10 w-64 rounded-xl!" /></div>
          <Bone className="h-11 w-28 self-center rounded-xl!" />
        </div>
      </section>
    </SkeletonPage>
  );
}
