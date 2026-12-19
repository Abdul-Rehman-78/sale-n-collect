import type { CSSProperties, ReactNode } from "react";
import { AppHeaderSlot, AppHeaderTitleSlot } from "@/components/app-header-slot";
import { cn } from "@/lib/utils";
import "@/components/sale-invoice/invoice-workspace.css";
import "@/components/sale-invoice/invoice-editor-redesign.css";
import { KpiRowSkeleton, KpiSkeleton } from "@/components/ui/kpi/kpi-skeleton";

/**
 * Shared skeleton building blocks for ERP route loaders and in-page loading states.
 * Server-safe (no hooks) so `loading.tsx` files can render them directly.
 * Shapes mirror the real layouts: phone stacks, desktop keeps the same structure from `md`.
 */

const CARD = "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";
const BONE = "erp-ld-bone";
const rise = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

export function SkeletonPage({ label = "Loading", children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("erp-main-safe-bottom space-y-4", className)} role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden className="space-y-4">{children}</div>
    </div>
  );
}

export function SkeletonHeader({ actions = 1, back = false, titleWidth = "w-28" }: { actions?: number; back?: boolean; titleWidth?: string }) {
  return (
    <div className="erp-dash-rise flex flex-wrap items-center justify-between gap-3" style={rise(0)}>
      <div className="flex min-w-0 items-center gap-3">
        {back ? <div className={cn("size-11 shrink-0 rounded-full border border-[var(--color-border-subtle)] bg-card max-md:size-10", BONE)} /> : null}
        <div className="min-w-0 space-y-2">
          <div className={cn(BONE, "h-2.5 w-40 md:w-56")} />
          <div className={cn(BONE, "h-4", titleWidth)} />
        </div>
      </div>
      {actions > 0 ? (
        <div className="flex shrink-0 items-center gap-2">
          {Array.from({ length: actions }, (_, index) => <div key={index} className={cn(BONE, "h-10 w-24 rounded-full max-md:w-20")} />)}
        </div>
      ) : null}
    </div>
  );
}

/** Stat cards in one row (2 columns on phones, 3 or 4 from `md`). */
export function SkeletonKpiRow({ count = 4, delay = 120, lead = false }: { count?: number; delay?: number; lead?: boolean }) {
  const cols = count >= 4 ? "md:grid-cols-4" : count === 3 ? "md:grid-cols-3" : "md:grid-cols-2";
  return (
    <section className={cn("grid grid-cols-2 gap-2 md:gap-4", cols)}>
      {Array.from({ length: count }, (_, index) => {
        const isLead = lead && index === 0;
        return (
          <div
            key={index}
            className={cn(
              "erp-dash-rise flex h-28 flex-col justify-between p-4 md:h-32",
              isLead ? "rounded-[var(--radius-card)] bg-[var(--color-lime)]" : CARD,
            )}
            style={rise(delay + index * 60)}
          >
            <div className={cn(BONE, isLead ? "erp-ld-bone-ink" : "", "h-2.5 w-20 md:w-24")} />
            <div className={cn(BONE, isLead ? "erp-ld-bone-ink" : "", "h-7 w-28")} />
          </div>
        );
      })}
    </section>
  );
}

/** Search on its own row; filter pills and an icon-only export square follow. */
export function SkeletonToolbar({ filters = 3, delay = 240 }: { filters?: number; delay?: number }) {
  return (
    <div className="erp-dash-rise flex flex-wrap items-center gap-2.5" style={rise(delay)}>
      <div className="flex h-11 w-full max-w-sm items-center rounded-[14px] bg-[var(--color-field)] px-3.5">
        <div className={cn(BONE, "h-2.5 w-32")} />
      </div>
      {Array.from({ length: filters }, (_, index) => (
        <div key={index} className={cn("flex h-10 items-center rounded-full px-4", CARD)}>
          <div className={cn(BONE, "h-2.5 w-16")} />
        </div>
      ))}
      <div className={cn("ml-auto size-11 rounded-[14px]", CARD)} />
    </div>
  );
}

const ROW_WIDTHS = [78, 64, 70, 56, 68, 52, 74, 60];

/** Desktop table from `md`; stacked card rows below, like the platform list kit. */
export function SkeletonTable({ rows = 8, columns = 5, delay = 300 }: { rows?: number; columns?: number; delay?: number }) {
  const template: CSSProperties = { gridTemplateColumns: `2fr repeat(${Math.max(columns - 1, 1)}, minmax(0, 1fr))` };
  return (
    <section className={cn("erp-dash-rise overflow-hidden", CARD)} style={rise(delay)}>
      <div className="hidden gap-4 border-b border-[var(--color-border-subtle)] px-6 py-3.5 md:grid" style={template}>
        <div className={cn(BONE, "h-2.5 w-[60%]")} />
        {Array.from({ length: columns - 1 }, (_, index) => <div key={index} className={cn(BONE, "h-2.5 w-[55%]")} />)}
      </div>
      <div className="hidden md:block">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="grid items-center gap-4 border-b border-[#f1f0ec] px-6 py-3.5 last:border-b-0" style={template}>
            <div className={cn(BONE, "h-3")} style={{ width: `${ROW_WIDTHS[row % ROW_WIDTHS.length]}%` }} />
            {Array.from({ length: columns - 1 }, (_, index) => (
              <div key={index} className={cn(BONE, "h-3")} style={{ width: `${ROW_WIDTHS[(row + index + 2) % ROW_WIDTHS.length] - 12}%` }} />
            ))}
          </div>
        ))}
      </div>
      <div className="divide-y divide-[#f1f0ec] md:hidden">
        {Array.from({ length: Math.min(rows, 6) }, (_, row) => (
          <div key={row} className="flex items-center gap-3 px-4 py-3.5">
            <div className={cn(BONE, "size-10 shrink-0 rounded-full")} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className={cn(BONE, "h-2.5")} style={{ width: `${ROW_WIDTHS[row % ROW_WIDTHS.length]}%` }} />
              <div className={cn(BONE, "h-2")} style={{ width: `${ROW_WIDTHS[(row + 3) % ROW_WIDTHS.length] - 20}%` }} />
            </div>
            <div className={cn(BONE, "h-3 w-14")} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Document or record list: header, KPI row, toolbar, table. Used for sales, purchases, and lists. */
export function SkeletonListPage({ label = "Loading list", kpis = 4, filters = 3, columns = 5 }: { label?: string; kpis?: number; filters?: number; columns?: number }) {
  return (
    <SkeletonPage label={label}>
      <SkeletonHeader actions={1} />
      {kpis > 0 ? <SkeletonKpiRow count={kpis} /> : null}
      <SkeletonToolbar filters={filters} />
      <SkeletonTable columns={columns} />
    </SkeletonPage>
  );
}

/** Label plus filled input, the same field style as the ERP forms. */
export function SkeletonField({ wide = false, delay = 0 }: { wide?: boolean; delay?: number }) {
  return (
    <div className={cn("erp-dash-rise space-y-2", wide && "md:col-span-2")} style={rise(delay)}>
      <div className={cn(BONE, "h-2.5 w-20")} />
      <div className="h-11 rounded-[14px] bg-[var(--color-field)]" />
    </div>
  );
}

/** Settings and maintenance forms: stacked cards of fields, optional preview column from `xl`. */
export function SkeletonFormPage({ label = "Loading form", sections = 2, fields = 4, aside = false }: { label?: string; sections?: number; fields?: number; aside?: boolean }) {
  return (
    <SkeletonPage label={label}>
      <SkeletonHeader actions={1} back />
      <div className={cn("grid gap-4", aside && "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
        <div className="space-y-4">
          {Array.from({ length: sections }, (_, section) => (
            <section key={section} className={cn("erp-dash-rise space-y-5 p-4 md:p-6", CARD)} style={rise(120 + section * 90)}>
              <div className={cn(BONE, "h-3.5 w-40")} />
              <div className="grid gap-4 md:grid-cols-2">
                {Array.from({ length: fields }, (_, index) => (
                  <SkeletonField key={index} delay={160 + section * 90 + index * 40} />
                ))}
              </div>
            </section>
          ))}
        </div>
        {aside ? (
          <section className={cn("erp-dash-rise hidden min-h-96 flex-col gap-4 p-4 md:flex md:p-6", CARD)} style={rise(260)}>
            <div className={cn(BONE, "h-3.5 w-32")} />
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 rounded-xl border border-[#ccc] bg-white p-6">
              <div className={cn(BONE, "h-5 w-1/2")} />
              <div className={cn(BONE, "h-2.5 w-1/3")} />
              <div className="mt-3 flex-1 space-y-3">
                {Array.from({ length: 6 }, (_, index) => <div key={index} className={cn(BONE, "h-2.5")} style={{ width: `${[92, 80, 88, 70, 84, 60][index]}%` }} />)}
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </SkeletonPage>
  );
}

/**
 * Document editor skeleton matching the redesigned workspace: optional 3-tab invoice type picker,
 * numbered details card, line items card, notes bar, and sticky right rail (totals, readiness, print template).
 */
export function SkeletonEditor({
  label = "Loading document",
  showTypeTabs = false,
  settled = false,
}: {
  label?: string;
  showTypeTabs?: boolean;
  /**
   * The route's own skeleton is already on screen (editor chunk fallback). Skips the entrance rise so
   * swapping the two does not replay the animation as a flicker.
   */
  settled?: boolean;
}) {
  return (
    <div
      className="sale-invoice-workspace erp-main-safe-bottom"
      role="status"
      aria-busy="true"
      aria-label={label}
      data-skeleton-settled={settled || undefined}
    >
      <span className="sr-only">{label}…</span>
      <AppHeaderSlot>
        <div aria-hidden className="invoice-header-buttons">
          <div className="h-10 w-28 rounded-full border border-[var(--color-border-subtle)] bg-card px-4 py-2.5">
            <div className={cn(BONE, "h-full w-full")} />
          </div>
          <div className="h-10 w-36 rounded-full bg-[var(--color-ink-solid)]/85 px-4 py-2.5">
            <div className={cn(BONE, "erp-ld-bone-light h-full w-full")} />
          </div>
        </div>
      </AppHeaderSlot>

      <div aria-hidden className="flex min-w-0 flex-col">
        {showTypeTabs ? (
          <div className="invoice-template-picker">
            {[
              { selected: true, titleW: "w-36 max-md:w-16", badge: true },
              { selected: false, titleW: "w-44 max-md:w-16", badge: false },
              { selected: false, titleW: "w-32 max-md:w-16", badge: false },
            ].map((tab, index) => (
              <div
                key={index}
                className={cn(
                  "invoice-template-card erp-dash-rise pointer-events-none",
                  tab.selected && "invoice-template-card--selected",
                )}
                style={rise(index * 40)}
              >
                <span className="invoice-template-card__icon-wrap">
                  <span className={cn(BONE, tab.selected && "erp-ld-bone-ink", "size-5 rounded-md max-md:size-4.5")} />
                </span>
                <span className="invoice-template-card__text">
                  <span className="invoice-template-card__title">
                    <span className={cn(BONE, tab.selected && "erp-ld-bone-ink", "h-3.5", tab.titleW)} />
                    {tab.badge ? <span className={cn(BONE, "h-4 w-12 rounded-full max-md:hidden")} /> : null}
                  </span>
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="invoice-editor-layout">
          <div className="invoice-editor-main">
            {/* Step 1: Invoice details */}
            <section className="invoice-panel invoice-form-details erp-dash-rise" style={rise(80)}>
              <div className="invoice-step-heading">
                <span className={cn(BONE, "size-7 shrink-0 rounded-full")} />
                <div className={cn(BONE, "h-4 w-32")} />
              </div>
              <div className="invoice-metadata-grid">
                <div className="invoice-customer-field space-y-2">
                  <div className={cn(BONE, "h-3 w-12")} />
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-28")} />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className={cn(BONE, "h-3 w-10")} />
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-20")} />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className={cn(BONE, "h-3 w-16")} />
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-24")} />
                  </div>
                </div>
              </div>
              <div className="invoice-reference-grid mt-5 border-t border-border/60 pt-5 max-md:grid-cols-2">
                <div className="space-y-2">
                  <div className={cn(BONE, "h-3 w-14")} />
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-32 max-md:w-20")} />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className={cn(BONE, "h-3 w-24")} />
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-28 max-md:w-20")} />
                  </div>
                </div>
              </div>
            </section>

            {/* Line items */}
            <section className="invoice-panel invoice-items-panel erp-dash-rise" style={rise(140)}>
              <div className="flex items-center justify-between gap-4 px-5 py-4 md:px-6 md:py-5">
                <div className={cn(BONE, "h-4 w-24")} />
                <div className={cn(BONE, "h-3 w-12")} />
              </div>
              <div className="hidden grid-cols-[minmax(180px,1fr)_124px_minmax(104px,0.5fr)_72px_minmax(112px,0.5fr)_40px] gap-2.5 bg-[var(--color-field)]/60 px-6 py-3 md:grid">
                {["w-28", "w-8", "w-10", "w-11", "w-20 justify-self-end", ""].map((w, index) => (
                  <div key={index} className={w ? cn(BONE, "h-2.5", w) : ""} />
                ))}
              </div>
              <div className="px-5 py-4 md:px-6">
                <div className="hidden grid-cols-[minmax(180px,1fr)_124px_minmax(104px,0.5fr)_72px_minmax(112px,0.5fr)_40px] items-center gap-2.5 md:grid">
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-36")} />
                  </div>
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "mx-auto h-3 w-6")} />
                  </div>
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-10")} />
                  </div>
                  <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                    <div className={cn(BONE, "h-3 w-6")} />
                  </div>
                  <div className={cn(BONE, "h-3.5 w-12 justify-self-end")} />
                  <div className={cn(BONE, "mx-auto size-4 rounded-sm")} />
                </div>
                <div className="space-y-3 md:hidden">
                  <div className="flex items-center gap-2">
                    <div className="h-[42px] flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                      <div className={cn(BONE, "h-3 w-32")} />
                    </div>
                    <div className={cn(BONE, "size-8 shrink-0 rounded-lg")} />
                  </div>
                  <div className="grid grid-cols-[1fr_1fr_0.72fr] gap-2.5">
                    {Array.from({ length: 3 }, (_, index) => (
                      <div key={index} className="space-y-1.5">
                        <div className={cn(BONE, "h-2.5 w-12")} />
                        <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card" />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <div className="h-7 w-36 rounded-lg bg-[var(--color-field)]" />
                  <div className="h-7 w-10 rounded-lg bg-[var(--color-field)]" />
                  <div className="h-7 w-40 rounded-lg bg-[var(--color-field)] max-md:hidden" />
                  <div className={cn(BONE, "ms-1 h-3 w-20")} />
                </div>
              </div>
              <div className="border-t border-border/40 px-5 py-4 md:px-6">
                <div className="h-10 w-full rounded-full border border-[var(--color-border-subtle)] bg-card md:w-28" />
              </div>
            </section>

            {/* Notes & discount */}
            <section className="invoice-panel invoice-extras-panel erp-dash-rise flex items-center justify-between" style={rise(200)}>
              <div className={cn(BONE, "h-3.5 w-32")} />
              <div className={cn(BONE, "size-4 rounded-sm")} />
            </section>
          </div>

          {/* Sticky summary rail */}
          <div className="invoice-editor-rail">
            <aside className="invoice-editor-summary">
              <section className="invoice-totals erp-dash-rise" style={rise(120)}>
                <div className={cn(BONE, "h-4 w-24")} />
                <div className="mt-4 grid grid-cols-3 gap-2 md:hidden">
                  {Array.from({ length: 3 }, (_, index) => (
                    <div key={index} className="rounded-xl bg-[var(--color-field)] px-2 py-3 space-y-2">
                      <div className={cn(BONE, "mx-auto h-2.5 w-12")} />
                      <div className={cn(BONE, "mx-auto h-3.5 w-10")} />
                    </div>
                  ))}
                </div>
                <div className="mt-5 space-y-3 max-md:hidden">
                  {["w-24", "w-16", "w-20"].map((w, index) => (
                    <div key={index} className="flex items-center justify-between gap-4">
                      <div className={cn(BONE, "h-3", w)} />
                      <div className={cn(BONE, "h-3 w-12")} />
                    </div>
                  ))}
                </div>
                <div className="invoice-grand-total rounded-2xl px-4 py-4">
                  <div className={cn(BONE, "erp-ld-bone-ink h-2.5 w-20 max-md:mx-auto")} />
                  <div className={cn(BONE, "erp-ld-bone-ink mt-2 h-7 w-24 max-md:mx-auto")} />
                  <div className={cn(BONE, "erp-ld-bone-ink mt-2.5 h-3 w-14 max-md:mx-auto")} />
                </div>
              </section>
            </aside>

            <section className="invoice-readiness erp-dash-rise" style={rise(180)}>
              <div className="invoice-readiness__head">
                <div className={cn(BONE, "h-3.5 w-28")} />
                <div className={cn(BONE, "h-3 w-10")} />
              </div>
              <div className="invoice-readiness__bar" />
              <div className="space-y-2.5">
                {["w-32", "w-44", "w-36", "w-40"].map((w, index) => (
                  <div key={index} className="flex items-center gap-2.5">
                    <div className="size-5 shrink-0 rounded-full border border-[var(--color-control-border)]" />
                    <div className={cn(BONE, "h-3", w)} />
                  </div>
                ))}
              </div>
            </section>

            <section className="invoice-rail-print erp-dash-rise space-y-2" style={rise(240)}>
              <div className={cn(BONE, "h-3.5 w-24")} />
              <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                <div className={cn(BONE, "h-3 w-36")} />
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * New sale quotation editor: header actions, a full-width "Quotation details" card (9 fields in two
 * columns), the quotation table card, the note checkbox card and the collapsed Notes & discount bar.
 * Mirrors sale-document-editor.tsx for `sale_quotation`, which has no template picker and no summary rail.
 */
export function SkeletonQuotationEditor({ label = "Loading quotation", settled = false }: { label?: string; settled?: boolean }) {
  const fields = [
    ["w-16", "w-24"],
    ["w-20", "w-32"],
    ["w-24", "w-20"],
    ["w-24", "w-36"],
    ["w-28", "w-20"],
    ["w-24", "w-24"],
    ["w-28", "w-32"],
    ["w-28", "w-24"],
    ["w-20", "w-24"],
  ] as const;
  return (
    <div className="sale-invoice-workspace erp-main-safe-bottom" role="status" aria-busy="true" aria-label={label} data-skeleton-settled={settled || undefined}>
      <span className="sr-only">{label}…</span>
      <AppHeaderSlot>
        <div aria-hidden className="invoice-header-buttons">
          <div className="h-10 w-28 rounded-full border border-[var(--color-border-subtle)] bg-card px-4 py-2.5">
            <div className={cn(BONE, "h-full w-full")} />
          </div>
          <div className="h-10 w-44 rounded-full bg-[var(--color-ink-solid)]/85 px-4 py-2.5">
            <div className={cn(BONE, "erp-ld-bone-light h-full w-full")} />
          </div>
        </div>
      </AppHeaderSlot>

      <div aria-hidden className="flex min-w-0 flex-col">
        <div className="invoice-editor-layout invoice-editor-layout--single">
          <div className="invoice-editor-main">
            {/* Step 1: Quotation details */}
            <section className="invoice-panel invoice-form-details erp-dash-rise" style={rise(80)}>
              <div className="invoice-step-heading">
                <span className={cn(BONE, "size-7 shrink-0 rounded-full")} />
                <div className={cn(BONE, "h-4 w-40")} />
              </div>
              <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
                {fields.map(([labelW, valueW], index) => (
                  <div key={index} className="space-y-2">
                    <div className={cn(BONE, "h-3", labelW)} />
                    <div className="h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-3">
                      <div className={cn(BONE, "h-3", valueW)} />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Quotation table */}
            <section className="invoice-panel space-y-4 erp-dash-rise" style={rise(140)}>
              <div className="space-y-2">
                <div className={cn(BONE, "h-4 w-36")} />
                <div className={cn(BONE, "h-3 w-72 max-w-full")} />
              </div>
              <div className="grid gap-3 rounded-2xl bg-[var(--color-field)] p-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <div className={cn(BONE, "h-2.5 w-24")} />
                  <div className={cn(BONE, "h-7 w-32")} />
                </div>
                <div className="space-y-2 sm:border-l sm:border-border sm:pl-4">
                  <div className={cn(BONE, "h-2.5 w-24")} />
                  <div className={cn(BONE, "h-3.5 w-48")} />
                </div>
              </div>
            </section>

            {/* Note checkbox */}
            <section className="invoice-panel space-y-4 erp-dash-rise" style={rise(180)}>
              <div className="flex min-h-11 items-start gap-3">
                <div className={cn(BONE, "mt-0.5 size-5 shrink-0 rounded-sm")} />
                <div className="space-y-2">
                  <div className={cn(BONE, "h-3.5 w-48")} />
                  <div className={cn(BONE, "h-2.5 w-64 max-w-full")} />
                </div>
              </div>
            </section>

            {/* Notes & discount */}
            <section className="invoice-panel invoice-extras-panel erp-dash-rise flex items-center justify-between" style={rise(220)}>
              <div className={cn(BONE, "h-3.5 w-32")} />
              <div className={cn(BONE, "size-4 rounded-sm")} />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Two-pane inbox: conversation list on the left, thread with bubbles on the right. */
export function SkeletonChat({ label = "Loading inbox" }: { label?: string }) {
  return (
    <SkeletonPage label={label} className="space-y-0">
      <div className={cn("erp-dash-rise grid h-[calc(100dvh-10rem)] min-h-[28rem] overflow-hidden md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]", CARD)} style={rise(0)}>
        <div className="flex flex-col divide-y divide-[#f1f0ec] border-[var(--color-border-subtle)] md:border-e">
          <div className="p-4"><div className="h-11 rounded-[14px] bg-[var(--color-field)]" /></div>
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 px-4 py-3.5">
              <div className={cn(BONE, "size-10 shrink-0 rounded-full")} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className={cn(BONE, "h-2.5")} style={{ width: `${[70, 58, 64, 76, 60, 68, 52][index]}%` }} />
                <div className={cn(BONE, "h-2")} style={{ width: `${[46, 38, 52, 40, 44, 36, 48][index]}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden flex-col gap-4 p-6 md:flex">
          <div className={cn(BONE, "h-3.5 w-40")} />
          <div className="flex flex-1 flex-col justify-end gap-3">
            {[{ side: "start", w: "w-1/2" }, { side: "end", w: "w-2/5" }, { side: "start", w: "w-3/5" }, { side: "end", w: "w-1/3" }].map((bubble, index) => (
              <div key={index} className={cn("flex", bubble.side === "end" ? "justify-end" : "justify-start")}>
                <div className={cn(BONE, bubble.w, "h-11 rounded-2xl")} />
              </div>
            ))}
          </div>
          <div className="h-12 rounded-full bg-[var(--color-field)]" />
        </div>
      </div>
    </SkeletonPage>
  );
}

/** Home dashboard: lead KPI card, chart with activity, and a compact second KPI row. */
export function SkeletonDashboard({ label = "Loading dashboard" }: { label?: string }) {
  return (
    <SkeletonPage label={label}>
      <SkeletonKpiRow count={4} lead />
      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className={cn("erp-dash-rise flex h-72 flex-col gap-5 p-4 md:h-[420px] md:p-6", CARD)} style={rise(400)}>
          <div className="flex items-center justify-between gap-3">
            <div className={cn(BONE, "h-3.5 w-40")} />
            <div className={cn(BONE, "h-7 w-24 rounded-full md:w-36")} />
          </div>
          <div className="flex min-h-0 flex-1 items-end gap-2 border-b border-[var(--color-border-subtle)] px-1 md:gap-3.5">
            {[44, 66, 54, 80, 62, 90, 72, 48, 84, 96, 58, 74].map((height, index) => (
              <div key={index} className="erp-ld-bar flex-1 rounded-t-[10px] rounded-b-[4px] bg-[var(--color-violet-soft)]" style={{ height: `${height}%`, animationDelay: `${420 + index * 60}ms` }} />
            ))}
          </div>
        </div>
        <div className={cn("erp-dash-rise flex flex-col p-4 md:h-[420px] md:p-6", CARD)} style={rise(460)}>
          <div className={cn(BONE, "mb-2.5 h-3.5 w-36")} />
          {[0, 1, 2, 3, 4].map((index) => (
            <div key={index} className="flex items-center gap-3 border-b border-[#f1f0ec] py-3 last:border-b-0">
              <div className={cn(BONE, "size-10 shrink-0 rounded-full")} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className={cn(BONE, "h-2.5")} style={{ width: `${[70, 62, 66, 74, 58][index]}%` }} />
                <div className={cn(BONE, "h-2")} style={{ width: `${[45, 38, 42, 40, 36][index]}%` }} />
              </div>
              <div className={cn(BONE, "h-3 w-16")} />
            </div>
          ))}
        </div>
      </section>
      <SkeletonKpiRow count={4} delay={520} />
    </SkeletonPage>
  );
}

/** Insights: tabs, a slim essentials strip, KPI cards, chart and ranked party list. */
export function SkeletonInsights({ label = "Loading insights" }: { label?: string }) {
  return (
    <SkeletonPage label={label}>
      <SkeletonHeader actions={2} />
      <div className="erp-dash-rise flex gap-2" style={rise(60)}>
        <div className={cn(BONE, "h-10 w-32 rounded-full")} />
        <div className={cn(BONE, "h-10 w-28 rounded-full")} />
      </div>
      <SkeletonKpiRow count={4} delay={120} />
      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className={cn("erp-dash-rise h-72 p-4 md:h-96 md:p-6", CARD)} style={rise(360)}>
          <div className={cn(BONE, "h-3.5 w-44")} />
          <div className="mt-6 flex h-[calc(100%-3rem)] items-end gap-3 border-b border-[var(--color-border-subtle)]">
            {[40, 62, 54, 78, 66, 88, 72, 58, 80, 92, 64, 76].map((height, index) => (
              <div key={index} className="erp-ld-bar flex-1 rounded-t-[10px] bg-[var(--color-violet-soft)]" style={{ height: `${height}%`, animationDelay: `${400 + index * 50}ms` }} />
            ))}
          </div>
        </div>
        <div className={cn("erp-dash-rise space-y-4 p-4 md:p-6", CARD)} style={rise(420)}>
          <div className={cn(BONE, "h-3.5 w-36")} />
          <div className="mx-auto erp-ld-bone size-40 rounded-full" />
          {[0, 1, 2].map((index) => <div key={index} className={cn(BONE, "h-2.5")} style={{ width: `${[90, 74, 60][index]}%` }} />)}
        </div>
      </section>
    </SkeletonPage>
  );
}

/** Approvals list: header tab strip, 4-tone KPI row, and card rows shaped like the loaded workspace. */
export function SkeletonApprovalsList({ label = "Loading approvals" }: { label?: string }) {
  // Matches the workspace tabs: "Waiting for your decision", "Ready to send" (the usual opening tab), "Your requests".
  const tabs = (
    <div className="inline-flex h-11 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-card p-1">
      <div className="flex h-9 items-center px-3">
        <div className={cn(BONE, "h-3 w-52 max-md:w-32")} />
      </div>
      <div className="flex h-9 items-center rounded-full bg-[var(--color-violet-soft)] px-4">
        <div className={cn(BONE, "h-3 w-28")} />
      </div>
      <div className="flex h-9 items-center px-3">
        <div className={cn(BONE, "h-3 w-20")} />
      </div>
    </div>
  );

  return (
    <SkeletonPage label={label} className="space-y-5">
      <AppHeaderSlot>{tabs}</AppHeaderSlot>
      <div className="md:hidden">{tabs}</div>

      <KpiRowSkeleton at="md">
        <KpiSkeleton tone="hero" />
        <KpiSkeleton />
        <KpiSkeleton tone="info" />
        <KpiSkeleton tone="action" />
      </KpiRowSkeleton>

      {/* Approval cards, mirroring `ApprovalCard`: identity and people on the left; amount, then the
          action row (primary "Go to invoice to send", "Open full page", "View thread") on the right. */}
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className={cn("erp-dash-rise flex w-full flex-wrap items-center gap-x-4 gap-y-3 p-4 md:p-5", CARD)}
            style={rise(280 + index * 70)}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <div className={cn(BONE, "h-6 w-20 rounded-full")} />
                <div className={cn(BONE, "h-4 w-24")} />
                <div className={cn(BONE, "h-3.5 w-40 max-md:w-28")} />
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div className={cn(BONE, "size-[22px] shrink-0 rounded-full")} />
                <div className={cn(BONE, "h-3 w-20")} />
                <div className={cn(BONE, "h-3 w-3")} />
                <div className={cn(BONE, "size-[22px] shrink-0 rounded-full")} />
                <div className={cn(BONE, "h-3 w-56 max-md:w-40")} />
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <div className={cn(BONE, "h-5 w-24")} />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <div className={cn(BONE, "erp-ld-bone-ink h-9 w-44 rounded-full")} />
                <div className={cn(BONE, "h-9 w-28 rounded-full")} />
                <div className={cn(BONE, "h-9 w-28 rounded-full")} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </SkeletonPage>
  );
}

/**
 * Fiscalize approval detail, mirroring `FiscalizeApprovalDetailWorkspace`: identity in the app header
 * (desktop) or inline (mobile), then the invoice PDF, details and messages on the left, and people,
 * timeline and next-step panels on the right.
 */
export function SkeletonApprovalDetail({ label = "Loading approval" }: { label?: string }) {
  const identity = (
    <>
      <div className={cn(BONE, "h-5 w-20 rounded-full")} />
      <div className={cn(BONE, "h-3.5 w-20")} />
      <div className={cn(BONE, "h-3 w-44 md:w-56")} />
    </>
  );

  return (
    <SkeletonPage label={label}>
      <AppHeaderTitleSlot>
        <div className="flex min-w-0 items-center gap-2">{identity}</div>
      </AppHeaderTitleSlot>
      <div className="erp-dash-rise flex min-w-0 flex-wrap items-center gap-2 md:hidden" style={rise(0)}>
        {identity}
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Invoice PDF card: title and total, then the viewer frame and its download link. */}
          <section className={cn("erp-dash-rise p-3 md:p-5", CARD)} style={rise(80)}>
            <div className="mb-3 flex h-7 items-center justify-between gap-3 px-1">
              <div className={cn(BONE, "h-3.5 w-24")} />
              <div className={cn(BONE, "h-3.5 w-20")} />
            </div>
            <div className={cn(BONE, "h-[78vh] min-h-[560px] w-full rounded-2xl")} />
            <div className={cn(BONE, "ms-auto mt-3 h-3 w-32")} />
          </section>

          {/* Key facts: customer, invoice date, and optional PO and challan. */}
          <section className={cn("erp-dash-rise p-4 md:p-5", CARD)} style={rise(140)}>
            <div className="grid grid-cols-2 gap-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="space-y-2">
                  <div className={cn(BONE, "h-2.5 w-20")} />
                  <div className={cn(BONE, "h-3.5 w-28")} />
                </div>
              ))}
            </div>
          </section>

          {/* Messages: heading with count, then thread bubbles. */}
          <section className={cn("erp-dash-rise p-4 md:p-5", CARD)} style={rise(200)}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className={cn(BONE, "h-3.5 w-20")} />
              <div className={cn(BONE, "h-3 w-16")} />
            </div>
            <div className="flex flex-col gap-4">
              {[0, 1].map((index) => (
                <div key={index} className="flex gap-3">
                  <div className={cn(BONE, "size-8 shrink-0 rounded-full")} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className={cn(BONE, "h-3 w-36")} />
                    <div className={cn(BONE, "h-10 w-full max-w-md rounded-2xl")} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className={cn(BONE, "h-3.5 w-40")} />
        </div>

        <div className="flex flex-col gap-4">
          {/* People: requester and assignee. */}
          <section className={cn("erp-dash-rise p-4 md:p-5", CARD)} style={rise(120)}>
            <div className={cn(BONE, "mb-4 h-3.5 w-16")} />
            <div className="flex flex-col gap-4">
              {[0, 1].map((index) => (
                <div key={index} className="flex items-center gap-3">
                  <div className={cn(BONE, "size-9 shrink-0 rounded-full")} />
                  <div className="min-w-0 space-y-2">
                    <div className={cn(BONE, "h-3.5 w-28")} />
                    <div className={cn(BONE, "h-2.5 w-36")} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Timeline: submitted, decision, and FBR fiscalization steps joined by a rail. */}
          <section className={cn("erp-dash-rise p-4 md:p-5", CARD)} style={rise(160)}>
            <div className={cn(BONE, "mb-3 h-3.5 w-20")} />
            <div className="flex flex-col">
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex gap-3 py-2.5">
                  <div className="flex flex-col items-center">
                    <div className={cn(BONE, "size-4 shrink-0 rounded-full")} />
                    {index < 2 ? <span className="mt-1 w-px flex-1 bg-[var(--color-border-subtle)]" /> : null}
                  </div>
                  <div className="min-w-0 space-y-2 pb-1">
                    <div className={cn(BONE, "h-3.5 w-40")} />
                    <div className={cn(BONE, "h-2.5 w-28")} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Next step: explainer copy and the full-width "Go to invoice to send" button. */}
          <section className={cn("erp-dash-rise p-4 md:p-5", CARD)} style={rise(240)}>
            <div className={cn(BONE, "mb-3 h-3.5 w-24")} />
            <div className="space-y-2">
              <div className={cn(BONE, "h-3 w-full")} />
              <div className={cn(BONE, "h-3 w-4/5")} />
            </div>
            <div className={cn(BONE, "mt-4 h-11 w-full rounded-full")} />
          </section>
        </div>
      </div>
    </SkeletonPage>
  );
}

/**
 * Loading shape for a saved invoice / document (read view). Reuses the real record layout classes
 * so the progress strip, party card, items table and totals column land exactly where the page does.
 */
export function SkeletonInvoiceRecord({ label = "Loading document", fbr = true }: { label?: string; fbr?: boolean }) {
  return (
    <div className="sale-invoice-workspace" role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden className="invoice-body-layout invoice-record-layout">
        <section className="invoice-panel invoice-record-progress">
          <div className="invoice-record-lifecycle">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className={cn(BONE, "h-[68px] w-full rounded-[20px]")} />
            ))}
          </div>
        </section>
        <div className="invoice-record-main">
          <section className="invoice-panel invoice-record-party-card">
            <div className="invoice-record-party">
              <div className={cn(BONE, "size-[68px] rounded-full")} />
              <div className="space-y-2.5">
                <div className={cn(BONE, "h-2.5 w-20")} />
                <div className={cn(BONE, "h-5 w-44")} />
                <div className={cn(BONE, "h-6 w-20 rounded-full")} />
              </div>
              <div className="invoice-record-party-facts">
                {Array.from({ length: 2 }, (_, index) => (
                  <div key={index} className="space-y-2"><div className={cn(BONE, "h-2.5 w-16")} /><div className={cn(BONE, "h-4 w-40")} /></div>
                ))}
              </div>
            </div>
            <div className="invoice-record-details">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="space-y-2"><div className={cn(BONE, "h-2.5 w-20")} /><div className={cn(BONE, "h-4 w-28")} /></div>
              ))}
            </div>
          </section>
          <section className="invoice-panel invoice-record-items overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-6 pt-6 pb-[18px]">
              <div className={cn(BONE, "h-5 w-40")} />
              <div className={cn(BONE, "h-6 w-16 rounded-full")} />
            </div>
            <div className="hidden grid-cols-[minmax(0,2.2fr)_repeat(7,minmax(0,1fr))] gap-4 bg-muted/50 px-6 py-3.5 md:grid">
              {Array.from({ length: 8 }, (_, index) => <div key={index} className={cn(BONE, "h-2.5 w-[60%]")} />)}
            </div>
            {Array.from({ length: 2 }, (_, row) => (
              <div key={row} className="border-t border-border/60 px-6 py-[18px]">
                <div className="hidden grid-cols-[minmax(0,2.2fr)_repeat(7,minmax(0,1fr))] items-center gap-4 md:grid">
                  <div className="space-y-2"><div className={cn(BONE, "h-4 w-[70%]")} /><div className={cn(BONE, "h-2.5 w-20")} /></div>
                  {Array.from({ length: 7 }, (_, index) => <div key={index} className={cn(BONE, "h-3.5 w-[65%]")} />)}
                </div>
                <div className="space-y-3 md:hidden">
                  <div className="flex justify-between gap-4"><div className={cn(BONE, "h-4 w-36")} /><div className={cn(BONE, "h-4 w-20")} /></div>
                  <div className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, index) => <div key={index} className={cn(BONE, "h-3.5 w-24")} />)}</div>
                </div>
              </div>
            ))}
          </section>
        </div>
        <aside className="invoice-record-aside">
          <section className="invoice-panel invoice-record-totals">
            <div className="space-y-3 bg-[var(--color-lime)]/60 p-[26px]">
              <div className={cn(BONE, "h-3 w-24")} />
              <div className={cn(BONE, "h-9 w-44")} />
              <div className={cn(BONE, "h-3 w-56 max-w-full")} />
            </div>
            <div className="space-y-4 px-[26px] py-5">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="flex items-center justify-between gap-4"><div className={cn(BONE, "h-3 w-28")} /><div className={cn(BONE, "h-3 w-16")} /></div>
              ))}
            </div>
          </section>
          {fbr ? (
            <div className="invoice-record-fbr">
              <section className="invoice-panel invoice-fbr-status" style={{ padding: "24px 26px 26px" }}>
                <div className="flex items-center justify-between"><div className={cn(BONE, "h-3 w-28")} /><div className={cn(BONE, "h-6 w-20 rounded-full")} /></div>
                <div className={cn(BONE, "mt-4 h-5 w-36")} />
                <div className="mt-4 space-y-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-2.5"><div className={cn(BONE, "size-[18px] rounded-full")} /><div className={cn(BONE, "h-3 w-40")} /></div>)}</div>
                <div className={cn(BONE, "mt-5 h-11 w-full rounded-full")} />
              </section>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
