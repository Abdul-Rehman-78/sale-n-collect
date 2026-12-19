"use client";

import { useEffect } from "react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { useI18n } from "@/components/language-provider";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { cn } from "@/lib/utils";

const CARD =
  "flex w-full flex-col gap-6 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 shadow-sm sm:p-7";

function Bone({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <div
      className={cn(
        "erp-ld-bone",
        light ? "erp-ld-bone-light" : "dark:after:opacity-15",
        className,
      )}
    />
  );
}

function HeaderSkeleton() {
  const setMobileActions = useSetMobileHeaderActions();
  useEffect(() => {
    if (!setMobileActions) return;
    setMobileActions(
      <div
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-card"
      >
        <Bone className="size-4 rounded-full!" />
      </div>,
    );
    return () => setMobileActions(null);
  }, [setMobileActions]);

  return (
    <AppHeaderSlot>
      <div aria-hidden className="flex items-center lg:hidden">
        <Bone className="h-11 w-[132px] rounded-full!" />
      </div>
    </AppHeaderSlot>
  );
}

function SectionHeadSkeleton({ width }: { width: string }) {
  return (
    <div className="flex items-center gap-3.5">
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[var(--color-violet-soft)]">
        <Bone className="erp-ld-bone-ink size-5 rounded-md! bg-black/12! dark:after:opacity-100" />
      </span>
      <Bone className={cn("h-6", width)} />
    </div>
  );
}

function ToggleRowSkeleton({ titleWidth, descWidth }: { titleWidth: string; descWidth: string }) {
  return (
    <div className="flex items-center gap-4 rounded-[20px] border border-border px-5 py-4">
      <div className="min-w-0 flex-1 space-y-2">
        <Bone className={cn("h-4 max-w-full", titleWidth)} />
        <Bone className={cn("h-3.5 max-w-full", descWidth)} />
      </div>
      <Bone className="h-[30px] w-[52px] shrink-0 rounded-full!" />
    </div>
  );
}

function HeroSkeleton() {
  return (
    <section className="flex flex-wrap items-center gap-7 rounded-[28px] bg-neutral-700 px-6 py-7 sm:px-8">
      <div className="flex min-w-0 flex-1 basis-96 flex-col gap-3.5">
        <div className="flex h-[19.5px] items-center gap-2.5">
          <Bone light className="size-2.5 shrink-0 rounded-full!" />
          <Bone light className="h-3.5 w-24 rounded-full!" />
        </div>
        <div className="flex h-[35px] items-center">
          <Bone light className="h-7 w-4/5 max-w-[340px]" />
        </div>
        <div className="flex h-6 items-center">
          <Bone light className="h-4 w-3/4 max-w-[380px]" />
        </div>
        <div className="mt-1 flex items-center gap-3">
          <Bone light className="h-8 w-14 shrink-0 rounded-full!" />
          <Bone light className="h-4 w-32" />
        </div>
      </div>

      <div className="flex min-w-0 flex-1 basis-[420px] flex-wrap gap-3">
        {[
          { label: "w-20", value: "w-14", caption: "w-24" },
          { label: "w-20", value: "w-16", caption: "w-20" },
          { label: "w-24", value: "w-14", caption: "w-20" },
        ].map((tile, index) => (
          <div
            key={index}
            className="flex min-w-28 flex-1 flex-col gap-1.5 rounded-[20px] bg-white/12 px-[18px] py-4"
          >
            <div className="flex h-[19.5px] items-center">
              <Bone light className={cn("h-3.5 max-w-full", tile.label)} />
            </div>
            <div className="flex h-[42px] items-center">
              <Bone light className={cn("h-7 max-w-full", tile.value)} />
            </div>
            <div className="flex h-4 items-center">
              <Bone light className={cn("h-3 max-w-full", tile.caption)} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SectionNavSkeleton() {
  return (
    <div className="-mx-1 flex gap-2.5 overflow-hidden px-1 pb-1">
      {["w-[86px]", "w-[74px]", "w-[114px]", "w-[80px]", "w-[126px]"].map((width, index) => (
        <div
          key={index}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-card px-4"
        >
          <Bone className="size-2 shrink-0 rounded-full!" />
          <Bone className={cn("h-3.5", width)} />
        </div>
      ))}
      <div className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-[var(--color-forest)]/25 bg-emerald-50/75 px-4 dark:bg-emerald-500/15 lg:hidden">
        <Bone className="size-4 shrink-0 rounded-full!" />
        <Bone className="h-3.5 w-16" />
      </div>
    </div>
  );
}

function KnowledgeSectionSkeleton() {
  return (
    <section className={CARD}>
      <SectionHeadSkeleton width="w-36" />

      <div className="flex flex-wrap items-center gap-4 rounded-[20px] border-2 border-dashed border-border px-5 py-[18px]">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-muted">
          <Bone className="size-5 rounded-md!" />
        </span>
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-2">
          <Bone className="h-3.5 w-28" />
          <Bone className="h-3 w-60 max-w-full" />
        </div>
        <Bone className="h-12 w-[124px] shrink-0 rounded-full!" />
      </div>

      <div className="h-px bg-border/70" />

      <div className="flex flex-wrap gap-7">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3">
          <div className="space-y-1.5">
            <Bone className="h-5 w-32" />
            <Bone className="h-3.5 w-44" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Bone className="h-3.5 w-16" />
            <Bone className="h-12 w-full rounded-[14px]!" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Bone className="h-3.5 w-14" />
            <Bone className="h-24 w-full rounded-[14px]!" />
          </div>
          <div>
            <Bone className="h-11 w-32 rounded-full!" />
          </div>
        </div>

        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3">
          <div className="space-y-1.5">
            <Bone className="h-5 w-16" />
            <Bone className="h-3.5 w-28" />
          </div>
          <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-3 rounded-[20px] border border-border bg-muted/40 p-6">
            <Bone className="h-4 w-52 max-w-full" />
            <div className="flex flex-wrap justify-center gap-2">
              {["w-20", "w-24", "w-20"].map((width, index) => (
                <div
                  key={index}
                  className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3.5"
                >
                  <Bone className={cn("h-3", width)} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TalkSectionSkeleton() {
  return (
    <section className={CARD}>
      <SectionHeadSkeleton width="w-28" />

      <div className="flex flex-col gap-2.5">
        <Bone className="h-4 w-12" />
        <div className="flex flex-wrap gap-3">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="flex min-h-[84px] min-w-36 flex-1 flex-col justify-center gap-2 rounded-[18px] border-2 border-border p-4"
            >
              <Bone className="h-4 w-20" />
              <Bone className="h-3 w-28 max-w-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-7">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
          <Bone className="h-4 w-24" />
          <div className="flex gap-1.5 rounded-2xl bg-muted p-1.5">
            {["w-12", "w-14", "w-10"].map((width, index) => (
              <div
                key={index}
                className={cn(
                  "flex min-h-11 flex-1 items-center justify-center rounded-xl",
                  index === 0 && "bg-card shadow-sm",
                )}
              >
                <Bone className={cn("h-3.5", width)} />
              </div>
            ))}
          </div>
          <Bone className="h-3.5 w-52 max-w-full" />
        </div>

        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
          <Bone className="h-4 w-48 max-w-full" />
          <div className="flex flex-wrap gap-2">
            {["w-14", "w-20", "w-10"].map((width, index) => (
              <div
                key={index}
                className="flex min-h-11 items-center rounded-full border-2 border-border px-[18px]"
              >
                <Bone className={cn("h-3.5", width)} />
              </div>
            ))}
          </div>
          <Bone className="h-3.5 w-60 max-w-full" />
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <Bone className="h-4 w-36" />
        <Bone className="h-24 w-full rounded-[14px]!" />
        <div className="flex flex-wrap gap-2">
          {["w-24", "w-36", "w-32"].map((width, index) => (
            <div
              key={index}
              className="inline-flex min-h-9 items-center rounded-full border border-border bg-muted/40 px-3.5"
            >
              <Bone className={cn("h-3", width)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function SafetySectionSkeleton() {
  return (
    <section className={CARD}>
      <SectionHeadSkeleton width="w-44" />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <Bone className="h-4 w-56 max-w-full" />
          <Bone className="ms-auto h-7 w-28 rounded-full!" />
        </div>
        <div className="flex h-7 items-center">
          <Bone className="h-2 w-full rounded-full!" />
        </div>
        <div className="flex justify-between gap-3">
          <Bone className="h-3 w-28" />
          <Bone className="h-3 w-32" />
        </div>
        <Bone className="h-3.5 w-80 max-w-full" />
      </div>

      <div className="h-px bg-border/70" />

      <div className="flex flex-wrap items-center gap-6">
        <div className="min-w-0 flex-1 basis-72 space-y-2">
          <Bone className="h-4 w-52 max-w-full" />
          <Bone className="h-3.5 w-60 max-w-full" />
        </div>
        <div className="flex items-center gap-1.5 rounded-2xl bg-muted p-1.5">
          <Bone className="size-11 rounded-[14px]!" />
          <div className="flex w-[84px] justify-center">
            <Bone className="h-5 w-14" />
          </div>
          <Bone className="size-11 rounded-[14px]!" />
        </div>
      </div>

      <div className="h-px bg-border/70" />

      <ToggleRowSkeleton titleWidth="w-36" descWidth="w-60" />

      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
          <Bone className="h-4 w-28" />
          <Bone className="h-12 w-full rounded-[14px]!" />
          <div className="flex flex-wrap gap-2">
            {["w-14", "w-20", "w-16"].map((width, index) => (
              <div
                key={index}
                className="inline-flex min-h-9 items-center rounded-full border border-border bg-muted/40 px-3.5"
              >
                <Bone className={cn("h-3", width)} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
          <Bone className="h-4 w-32" />
          <Bone className="h-12 w-full rounded-[14px]!" />
          <Bone className="h-3.5 w-64 max-w-full" />
        </div>
      </div>
    </section>
  );
}

function ExtrasSectionSkeleton() {
  return (
    <section className={CARD}>
      <SectionHeadSkeleton width="w-32" />
      <ToggleRowSkeleton titleWidth="w-40" descWidth="w-72" />
      <ToggleRowSkeleton titleWidth="w-44" descWidth="w-64" />
      <div className="flex flex-col gap-3.5">
        <div className="space-y-2">
          <Bone className="h-4 w-64 max-w-full" />
          <Bone className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="flex min-h-[92px] min-w-48 flex-1 flex-col justify-center gap-2 rounded-[18px] border-2 border-border p-4"
            >
              <Bone className="h-4 w-28" />
              <Bone className="h-3 w-full" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HealthSectionSkeleton() {
  return (
    <section className={CARD}>
      <SectionHeadSkeleton width="w-44" />
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3.5">
          <Bone className="h-4 w-36" />
          <div className="flex flex-col gap-2.5">
            {["w-3/5", "w-4/5", "w-2/5"].map((barWidth, index) => (
              <div key={index} className="flex items-center gap-3">
                <Bone className="h-3.5 w-32 shrink-0" />
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <Bone className={cn("h-full rounded-full!", barWidth)} />
                </div>
                <Bone className="h-3.5 w-12 shrink-0" />
              </div>
            ))}
          </div>
          <Bone className="h-3.5 w-64 max-w-full" />
        </div>

        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3.5">
          <div className="flex items-center gap-2.5">
            <Bone className="h-4 w-24" />
            <Bone className="h-5 w-16 rounded-full!" />
            <Bone className="ms-auto h-4 w-24" />
          </div>
          <div className="flex flex-wrap gap-2">
            {["w-28", "w-24", "w-24", "w-28", "w-32", "w-28"].map((width, index) => (
              <div
                key={index}
                className="flex min-w-48 flex-1 items-center gap-2.5 rounded-[14px] border border-border px-3 py-2.5"
              >
                <Bone className="size-[22px] shrink-0 rounded-full!" />
                <Bone className={cn("h-3.5 max-w-full", width)} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex min-h-[60px] items-center justify-between gap-3 rounded-[20px] border border-border bg-muted/40 px-5">
        <div className="space-y-1.5">
          <Bone className="h-4 w-32" />
          <Bone className="h-3 w-44" />
        </div>
        <Bone className="size-5 rounded-md!" />
      </div>
    </section>
  );
}

function TestChatSkeleton() {
  return (
    <aside className="sticky top-4 hidden w-[400px] shrink-0 self-start lg:block xl:w-[420px]">
      <div className="flex h-[clamp(560px,calc(100dvh-100px),760px)] flex-col overflow-hidden rounded-[28px] border border-black/10 bg-[#EFEAE2] shadow-[0_8px_30px_rgba(17,27,33,0.08)] dark:border-white/10 dark:bg-[#0B141A]">
        <div className="flex items-center gap-2.5 border-b border-[#E9EDEF] bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#1F2C34]">
          <Bone className="size-9 shrink-0 rounded-full!" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Bone className="h-4 w-28" />
            <div className="flex items-center gap-1.5">
              <Bone className="size-1.5 shrink-0 rounded-full!" />
              <Bone className="h-3 w-40 max-w-full" />
            </div>
          </div>
          <Bone className="size-8 shrink-0 rounded-full!" />
        </div>

        <div className="flex items-center gap-1.5 border-b border-[#E9EDEF] bg-[#F7F8FA] px-3 py-1.5 dark:border-white/10 dark:bg-[#182229]">
          {["w-12", "w-10", "w-12"].map((width, index) => (
            <div
              key={index}
              className="inline-flex h-[22px] items-center rounded-full border border-black/8 bg-white px-2.5 dark:border-white/10 dark:bg-[#202C33]"
            >
              <Bone className={cn("h-2.5", width)} />
            </div>
          ))}
        </div>

        <div className="px-2.5 pt-2 pb-1">
          <div className="flex items-center gap-2.5 rounded-2xl border border-black/6 bg-white/92 px-2.5 py-2 shadow-[0_2px_8px_rgba(11,20,26,0.06)] dark:border-white/10 dark:bg-[#1F2C34]/92">
            <Bone className="size-9 shrink-0 rounded-full!" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Bone className="h-2.5 w-16" />
              <Bone className="h-3.5 w-32 max-w-full" />
            </div>
            <Bone className="h-6 w-16 shrink-0 rounded-full!" />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-3 py-3">
          <div className="flex w-full max-w-[300px] flex-col items-center gap-2 rounded-xl bg-white/90 px-4 py-3 shadow-[0_1px_1px_rgba(11,20,26,0.08)] dark:bg-[#182229]">
            <Bone className="h-3.5 w-44 max-w-full" />
            <Bone className="h-3 w-full" />
            <Bone className="h-3 w-4/5" />
          </div>
          <div className="flex w-full max-w-[320px] flex-wrap justify-center gap-2">
            {["w-16", "w-24"].map((width, index) => (
              <div
                key={index}
                className="inline-flex min-h-9 items-center rounded-full border border-black/8 bg-white/95 px-3.5 shadow-[0_1px_1px_rgba(11,20,26,0.06)] dark:border-white/10 dark:bg-[#202C33]"
              >
                <Bone className={cn("h-3", width)} />
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-end gap-1.5 px-2 pt-1 pb-2">
          <div className="flex h-[46px] flex-1 items-center gap-2 rounded-[24px] bg-white px-3 shadow-[0_1px_2px_rgba(11,20,26,0.12)] dark:bg-[#2A3942]">
            <Bone className="size-5 shrink-0 rounded-full!" />
            <Bone className="h-3.5 w-24 max-w-[70%]" />
            <Bone className="ms-auto size-5 shrink-0 rounded-full!" />
          </div>
          <Bone className="size-[46px] shrink-0 rounded-full!" />
        </div>
      </div>
    </aside>
  );
}

/** Matches CompanyAiSettingsWorkspace's 90% scale, hero, section cards, and sticky test chat panel. */
export function CompanyAiSettingsSkeleton({ label }: { label?: string }) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("common.loadingWorkspace");

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={resolvedLabel}
      data-company-ai-settings-skeleton=""
      className="min-w-0"
    >
      <span className="sr-only">{resolvedLabel}</span>
      <HeaderSkeleton />
      <div aria-hidden className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 pb-28 [zoom:0.9]">
        <HeroSkeleton />
        <SectionNavSkeleton />
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <div className="flex min-w-0 w-full flex-1 flex-col gap-6">
            <KnowledgeSectionSkeleton />
            <TalkSectionSkeleton />
            <SafetySectionSkeleton />
            <ExtrasSectionSkeleton />
            <HealthSectionSkeleton />
          </div>
          <TestChatSkeleton />
        </div>
      </div>
    </div>
  );
}
