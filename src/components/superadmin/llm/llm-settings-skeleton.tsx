"use client";

import { createPortal } from "react-dom";
import { CARD } from "@/components/superadmin/llm/llm-ui-bits";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { cn } from "@/lib/utils";

export type LlmSettingsTabId = "overview" | "providers" | "routing";

type BoneTone = "default" | "ink" | "light";

function Bone({ className, tone = "default" }: { className?: string; tone?: BoneTone }) {
  return (
    <div
      className={cn(
        "erp-ld-bone",
        tone === "ink"
          ? "erp-ld-bone-ink dark:bg-black/12!"
          : tone === "light"
            ? "erp-ld-bone-light"
            : "dark:after:opacity-15",
        className,
      )}
    />
  );
}

const TAB_WIDTHS: Record<LlmSettingsTabId, string> = {
  overview: "w-16",
  providers: "w-28",
  routing: "w-14",
};

function TabsSkeleton({
  tab,
  variant = "platform",
}: {
  tab: LlmSettingsTabId;
  variant?: "platform" | "company";
}) {
  return (
    <div
      className={cn(
        "flex w-fit max-w-full shrink-0 gap-1 overflow-x-auto rounded-full p-1",
        variant === "company"
          ? "border border-[var(--color-border-subtle)] bg-card"
          : "bg-[var(--color-field)]",
      )}
    >
      {(["overview", "providers", "routing"] as const).map((item) => {
        const active = tab === item;
        return (
          <div
            key={item}
            className={cn(
              "flex h-10 shrink-0 items-center gap-2 rounded-full px-4",
              active && "bg-foreground",
            )}
          >
            <Bone
              tone={active ? "light" : "default"}
              className={cn("h-3.5", TAB_WIDTHS[item], active && "bg-background/30!")}
            />
            {item === "overview" ? (
              <Bone
                tone={active ? "light" : "default"}
                className={cn("size-5 shrink-0 rounded-full!", active && "bg-background/30!")}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function TestAllButtonSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Bone className="h-10 w-[132px] shrink-0 rounded-full!" />
    </div>
  );
}

function CompanyHeaderSkeleton({
  tab,
  defaultsSlot = null,
}: {
  tab: LlmSettingsTabId;
  defaultsSlot?: HTMLElement | null;
}) {
  const defaultsPillSkeleton = (
    <div
      aria-hidden
      className="inline-flex w-full items-center justify-between gap-3 rounded-[20px] border border-[var(--color-border-subtle)] bg-card py-1.5 pl-4 pr-1.5 sm:w-auto sm:justify-start"
    >
      <Bone className="h-4 w-36" />
      <div className="flex shrink-0 items-center gap-2.5">
        <Bone className="h-7 w-12 rounded-full!" />
        <Bone className="h-11 w-16 rounded-[14px]! sm:h-10" />
      </div>
    </div>
  );

  return (
    <>
      {defaultsSlot ? createPortal(defaultsPillSkeleton, defaultsSlot) : defaultsPillSkeleton}

      <div aria-hidden className="flex flex-wrap items-center justify-between gap-3">
        <TabsSkeleton tab={tab} variant="company" />
        <TestAllButtonSkeleton />
      </div>
    </>
  );
}

function OverviewTabSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-h-36 flex-col gap-3 rounded-[var(--radius-card)] bg-[var(--color-lime)] p-5">
          <Bone tone="ink" className="h-4 w-24" />
          <div className="flex items-baseline gap-2">
            <Bone tone="ink" className="h-9 w-8" />
            <Bone tone="ink" className="h-6 w-10" />
          </div>
          <div className="mt-auto flex gap-1">
            {Array.from({ length: 12 }, (_, index) => (
              <Bone key={index} tone="ink" className="h-2 flex-1 rounded-full!" />
            ))}
          </div>
        </div>

        <div className={cn(CARD, "flex min-h-36 flex-col gap-3 p-5")}>
          <Bone className="h-4 w-36 max-w-full" />
          <div className="flex items-baseline gap-2">
            <Bone className="h-9 w-10" />
            <Bone className="h-6 w-10" />
          </div>
          <div className="mt-auto">
            <Bone className="h-5 w-36 max-w-full rounded-full!" />
          </div>
        </div>

        <div className={cn(CARD, "flex min-h-36 flex-col gap-3 p-5")}>
          <Bone className="h-4 w-36 max-w-full" />
          <Bone className="h-9 w-28" />
          <div className="mt-auto space-y-1.5">
            <Bone className="h-3.5 w-48 max-w-full" />
            <Bone className="h-3.5 w-28 max-w-full" />
          </div>
        </div>

        <div className="flex min-h-36 flex-col gap-3 rounded-[var(--radius-card)] bg-[var(--color-forest)] p-5">
          <Bone tone="light" className="h-4 w-20" />
          <Bone tone="light" className="h-[34px] w-36 max-w-full" />
          <div className="mt-auto space-y-1.5">
            <Bone tone="light" className="h-3.5 w-48 max-w-full" />
            <Bone tone="light" className="h-3.5 w-20" />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 xl:flex-row">
        <section className={cn(CARD, "min-w-0 flex-[1.6] p-5 sm:p-6")}>
          <div className="flex items-center justify-between gap-2">
            <Bone className="h-5 w-32" />
            <Bone className="h-5 w-16 shrink-0 rounded-full!" />
          </div>
          <ul className="mt-2 divide-y divide-[var(--color-border-subtle)]">
            {[0, 1, 2, 3].map((row) => (
              <li key={row} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                <Bone className="h-5 w-20 shrink-0 rounded-full!" />
                <div className="min-w-0 flex-1 basis-60 space-y-2">
                  <Bone className={cn("h-3.5 max-w-full", row === 3 ? "w-64" : "w-52")} />
                  <Bone className="h-3.5 w-full max-w-[380px]" />
                  <Bone
                    className={cn(
                      "h-3.5 max-w-full",
                      row === 0 ? "w-24" : row === 3 ? "w-56" : "w-28",
                    )}
                  />
                </div>
                <Bone className={cn("h-7 shrink-0 rounded-xl!", row === 3 ? "w-[104px]" : "w-[70px]")} />
              </li>
            ))}
          </ul>
        </section>

        <section className={cn(CARD, "min-w-0 flex-1 p-5 sm:p-6")}>
          <Bone className="h-5 w-32" />
          <ul className="mt-3 space-y-3">
            {["w-56", "w-56", "w-56", "w-64", "w-64", "w-64", "w-44", "w-44"].map((width, index) => (
              <li key={index} className="flex gap-3">
                <Bone className="mt-1.5 size-2.5 shrink-0 rounded-full!" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Bone className={cn("h-4 max-w-full", width)} />
                  <Bone className="h-3 w-24" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Bone className="h-5 w-24" />
          <Bone className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((card) => (
            <div key={card} className={cn(CARD, "flex flex-col gap-3.5 bg-card p-5")}>
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-field)]">
                  <Bone className="size-5 rounded-md!" />
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Bone className="h-4 w-32 max-w-full" />
                  <Bone className="h-3 w-20" />
                </div>
                <Bone className="h-5 w-[72px] shrink-0 rounded-full!" />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Bone className="mr-1 h-3 w-8" />
                {[0, 1, 2].map((pill) => (
                  <Bone key={pill} className="h-7 w-9 rounded-lg!" />
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Bone className="h-3.5 w-20" />
                  <Bone className="mt-1.5 h-6 w-16" />
                </div>
                <div>
                  <Bone className="h-3.5 w-16" />
                  <Bone className="mt-1.5 h-6 w-20" />
                </div>
              </div>

              <div className="flex min-h-5 items-center">
                <Bone className="h-3.5 w-44 max-w-full" />
              </div>

              <div className="mt-auto flex gap-2">
                <Bone className="h-7 flex-1 rounded-xl!" />
                <Bone className="h-7 flex-1 rounded-xl!" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProvidersTabSkeleton({ pullUpRail = true }: { pullUpRail?: boolean }) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1 space-y-4">
        <section className={cn(CARD, "flex flex-wrap items-center gap-4 p-5 sm:p-6")}>
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-field)]">
            <Bone className="size-6 rounded-md!" />
          </span>
          <div className="min-w-0 flex-1 basis-56 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Bone className="h-6 w-36" />
              <Bone className="h-5 w-20 rounded-full!" />
            </div>
            <Bone className="h-3.5 w-28" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Bone className="h-7 w-24 rounded-xl!" />
            <Bone className="h-7 w-28 rounded-xl!" />
          </div>
        </section>

        <section className={cn(CARD, "p-5 sm:p-6")}>
          <Bone className="h-5 w-24" />
          <Bone className="mt-1.5 h-3.5 w-80 max-w-full" />
          <ul className="mt-2 divide-y divide-[var(--color-border-subtle)]">
            {[0, 1, 2].map((row) => (
              <li key={row} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                <div className="w-28 shrink-0 space-y-1.5">
                  <Bone className="h-4 w-20" />
                  <Bone className="h-3 w-14" />
                </div>
                <div className="min-w-0 flex-1 basis-44 space-y-1.5">
                  <Bone className="h-4 w-36 max-w-full" />
                  <Bone className="h-3 w-24" />
                </div>
                <Bone className="h-5 w-20 rounded-full!" />
                <Bone className="h-4 w-16" />
                <div className="flex gap-1.5">
                  <Bone className="h-7 w-16 rounded-xl!" />
                  <Bone className="h-7 w-14 rounded-xl!" />
                  <Bone className="h-7 w-16 rounded-xl!" />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/30 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Bone className="h-4 w-20" />
              <Bone className="h-3.5 w-72 max-w-full" />
            </div>
            <div className="flex gap-2">
              <Bone className="h-10 flex-1 rounded-[var(--radius-field)]!" />
              <Bone className="h-10 w-10 shrink-0 rounded-xl!" />
            </div>
            <div className="flex gap-2">
              <Bone className="h-7 w-32 rounded-xl!" />
              <Bone className="h-7 w-28 rounded-xl!" />
            </div>
          </div>
        </section>

        <section className={cn(CARD, "p-5 sm:p-6")}>
          <Bone className="h-5 w-24" />
          <Bone className="mt-1.5 h-3.5 w-80 max-w-full" />
          <ul className="mt-4 space-y-4">
            {[0, 1, 2, 3].map((stage) => (
              <li key={stage} className="flex items-start gap-3.5">
                <Bone className="size-9 shrink-0 rounded-full!" />
                <div className="min-w-0 flex-1 space-y-2 pt-1">
                  <Bone className="h-4 w-40" />
                  <Bone className="h-3.5 w-64 max-w-full" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside
        className={cn(
          CARD,
          "order-first flex gap-1 overflow-hidden p-2 lg:order-none lg:sticky lg:top-6 lg:w-72 lg:shrink-0 lg:flex-col lg:p-3",
          pullUpRail && "lg:-mt-11",
        )}
      >
        {[0, 1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl px-3 py-2",
              item === 0 && "bg-[var(--color-nav-active,#E4DEFB)] dark:bg-[#2b2547]",
            )}
          >
            <Bone tone={item === 0 ? "ink" : "default"} className="size-5 shrink-0 rounded-md!" />
            <Bone tone={item === 0 ? "ink" : "default"} className="h-3.5 w-24 lg:flex-1" />
            <Bone
              tone={item === 0 ? "ink" : "default"}
              className="hidden h-5 w-16 shrink-0 rounded-full! lg:block"
            />
          </div>
        ))}
      </aside>
    </div>
  );
}

function RoutingTabSkeleton() {
  return (
    <div className="space-y-4">
      <section className={cn(CARD, "space-y-4 p-5 sm:p-6")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1.5">
            <Bone className="h-5 w-40" />
            <Bone className="h-3.5 w-80 max-w-full" />
          </div>
          <Bone className="h-7 w-16 rounded-xl!" />
        </div>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3].map((item) => (
            <Bone key={item} className="h-11 w-40 rounded-xl!" />
          ))}
        </div>
        <Bone className="h-11 w-full rounded-2xl!" />
      </section>

      <section className={cn(CARD, "p-5 sm:p-6")}>
        <Bone className="h-5 w-20" />
        <Bone className="mt-1.5 h-3.5 w-80 max-w-full" />
        {[0, 1].map((group) => (
          <div key={group} className="mt-5">
            <Bone className="mb-2 h-3 w-20" />
            <ul className="divide-y divide-[var(--color-border-subtle)] border-t border-[var(--color-border-subtle)]">
              {[0, 1, 2].map((row) => (
                <li key={row} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3.5">
                  <Bone className="h-4 w-44 lg:w-56" />
                  <div className="flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-1.5">
                    {[0, 1, 2].map((hop) => (
                      <Bone key={hop} className="h-10 w-32 rounded-xl!" />
                    ))}
                  </div>
                  <Bone className="h-5 w-24 rounded-full!" />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}

/** Matches LlmSettingsEditor's header tabs/action slot, card geometry, and tab layouts. */
export function LlmSettingsSkeleton({
  variant = "platform",
  tab = "overview",
  label = "Loading AI provider settings",
  defaultsSlot = null,
}: {
  variant?: "platform" | "company";
  tab?: LlmSettingsTabId;
  label?: string;
  defaultsSlot?: HTMLElement | null;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-llm-settings-skeleton=""
      className="flex flex-col gap-5 pb-24 sm:gap-6"
    >
      <span className="sr-only">{label}</span>

      {variant === "platform" ? (
        <SuperadminHeaderActions>
          <div aria-hidden className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2">
            <TabsSkeleton tab={tab} />
            <TestAllButtonSkeleton />
          </div>
        </SuperadminHeaderActions>
      ) : (
        <CompanyHeaderSkeleton tab={tab} defaultsSlot={defaultsSlot} />
      )}

      <div aria-hidden>
        {tab === "providers" ? (
          <ProvidersTabSkeleton pullUpRail={variant === "platform"} />
        ) : tab === "routing" ? (
          <RoutingTabSkeleton />
        ) : (
          <OverviewTabSkeleton />
        )}
      </div>
    </div>
  );
}
