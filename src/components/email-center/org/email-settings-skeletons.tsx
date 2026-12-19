"use client";

import { useEffect, type ReactNode } from "react";

import { AppHeaderSlot } from "@/components/app-header-slot";
import { EmailSectionCard } from "@/components/email-center/ui/email-section-card";
import { useI18n } from "@/components/language-provider";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { cn } from "@/lib/utils";

import {
  EMAIL_OVERVIEW_GRID_CLASS,
  EMAIL_TABS,
  EMAIL_TABS_LIST_CLASS,
  EMAIL_TAB_TRIGGER_CLASS,
  EMAIL_WORKSPACE_CLASS,
  type EmailTab,
} from "./workspace-layout";

/** The wrapper owns the shape; the existing shimmer respects reduced motion. */
function Bone({ className }: { className?: string }) {
  return (
    <div className={cn("max-w-full shrink-0 overflow-hidden rounded-lg", className)}>
      <div className="erp-ld-bone size-full dark:after:opacity-10" style={{ borderRadius: "inherit" }} />
    </div>
  );
}

function LoadingRegion({ tab, children, className }: { tab: EmailTab; children: ReactNode; className?: string }) {
  const { t, dir } = useI18n();
  const label = `${t(`emailOrg.tabs.${tab}`)}: ${t("loading.menu")}`;
  return (
    <div role="status" aria-busy="true" aria-label={label} dir={dir} data-email-skeleton={tab} className={cn("min-w-0", className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden className="min-w-0 space-y-5">{children}</div>
    </div>
  );
}

function ReadinessSkeleton() {
  return (
    <div aria-hidden className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
      {["w-14", "w-16", "w-24", "w-20"].map((width) => (
        <div key={width} className="flex min-h-6 items-center gap-2">
          <Bone className="size-2 rounded-full" />
          <Bone className={cn("h-3.5", width)} />
          <Bone className="h-6 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function TestButtonSkeleton({ mobile = false }: { mobile?: boolean }) {
  return <div aria-hidden><Bone className={cn("h-8 w-24 rounded-full", mobile && "h-10 rounded-xl")} /></div>;
}

function EmailSkeletonHeader() {
  const setMobileActions = useSetMobileHeaderActions();
  useEffect(() => {
    setMobileActions?.(<TestButtonSkeleton mobile />);
    return () => setMobileActions?.(null);
  }, [setMobileActions]);
  return (
    <AppHeaderSlot>
      <div className="flex min-w-0 items-center justify-end gap-x-6 gap-y-2">
        <ReadinessSkeleton />
        <TestButtonSkeleton />
      </div>
    </AppHeaderSlot>
  );
}

function MeterSkeleton() {
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <Bone className="h-3.5 w-28" />
        <Bone className="h-3.5 w-24" />
      </div>
      <Bone className="h-2.5 w-full rounded-full" />
    </div>
  );
}

function ConnectionSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-xl border border-[var(--color-border-subtle)]", compact ? "gap-2.5 p-3" : "gap-2 p-3 md:p-3.5")}>
      <div className="flex min-w-0 items-center gap-3">
        <Bone className="size-10 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex min-h-5 flex-wrap items-center gap-2">
            <Bone className={cn("h-3.5", compact ? "w-36" : "w-20")} />
            <Bone className="h-6 w-14 rounded-full" />
          </div>
          {!compact ? <Bone className="h-3 w-52" /> : null}
        </div>
        <div className="flex min-h-11 shrink-0 items-center md:min-h-0"><Bone className="h-7 w-12 rounded-full" /></div>
      </div>
      {!compact ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {["w-14", "w-24", "w-24"].map((width, index) => <Bone key={index} className={cn("h-11 rounded-full md:h-8", width)} />)}
        </div>
      ) : null}
    </div>
  );
}

function AddConnectionSkeleton() {
  return (
    <div className="@container min-w-0 rounded-xl bg-[var(--color-field)] p-3">
      <div className="flex min-w-0 flex-col gap-3 @[16rem]:flex-row @[16rem]:items-center @[16rem]:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Bone className="size-10 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2"><Bone className="h-3.5 w-24" /><Bone className="h-3 w-40" /></div>
        </div>
        <Bone className="h-11 w-24 rounded-full md:h-8" />
      </div>
    </div>
  );
}

export function EmailOverviewSkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion tab="overview">
      <EmailSectionCard title={t("emailOrg.allowance.title")} badge={<Bone className="h-6 w-16 rounded-full" />} action={<Bone className="my-1 h-3 w-52" />}>
        {/* Merged pool: one shared meter, matching the loaded card. */}
        <div className="rounded-xl bg-[var(--color-field)] p-4 md:p-5">
          <MeterSkeleton />
        </div>
        <div className="mt-4 flex min-h-[41px] flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-4">
          <Bone className="h-3.5 w-36" /><Bone className="h-6 w-20 rounded-full" />
        </div>
      </EmailSectionCard>
      <div className={EMAIL_OVERVIEW_GRID_CLASS}>
        {(["sending", "receiving"] as const).map((section) => (
          <EmailSectionCard key={section} title={t(`emailOrg.${section}.title`)}>
            <div className="min-w-0 space-y-4">
              <div className="grid min-w-0 gap-3">
                {section === "sending" ? <ConnectionSkeleton compact /> : null}
                <ConnectionSkeleton /><ConnectionSkeleton />
              </div>
              <div className="grid min-w-0 gap-2"><AddConnectionSkeleton /><AddConnectionSkeleton /></div>
            </div>
          </EmailSectionCard>
        ))}
      </div>
    </LoadingRegion>
  );
}

function FieldSkeleton({ wide = false, textarea = false }: { wide?: boolean; textarea?: boolean }) {
  return (
    <div className={cn("min-w-0 space-y-1.5", wide && "md:col-span-2")}>
      <div className="flex h-4 items-center"><Bone className="h-3 w-24" /></div>
      <Bone className={cn("w-full rounded-xl", textarea ? "h-24" : "h-11 md:h-9")} />
    </div>
  );
}

export function EmailRulesSkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion tab="rules">
      <EmailSectionCard title={t("emailOrg.rules.title")}>
        <div className="flex w-full gap-1 rounded-2xl bg-[var(--color-field)] p-1 md:w-fit">
          {["w-28", "w-24"].map((width) => <Bone key={width} className={cn("h-11 min-w-0 flex-1 rounded-xl md:flex-none", width)} />)}
        </div>
        <div className="mt-5 space-y-4">
          <div className="grid min-w-0 gap-3 md:grid-cols-2">
            <FieldSkeleton /><FieldSkeleton /><FieldSkeleton wide /><FieldSkeleton /><FieldSkeleton />
            <FieldSkeleton wide textarea /><FieldSkeleton wide textarea />
          </div>
          <Bone className="h-11 w-28 rounded-full md:h-8" />
        </div>
      </EmailSectionCard>
      <EmailSectionCard title={t("emailOrg.webhook.title")} description={<Bone className="my-1 h-3.5 w-96" />}>
        <div className="space-y-4"><FieldSkeleton /><Bone className="h-3 w-4/5" /><FieldSkeleton /><Bone className="h-3 w-2/3" /></div>
      </EmailSectionCard>
      <EmailSectionCard title={t("emailOrg.automation.title")}>
        <div className="flex min-h-11 items-center justify-between gap-3 md:min-h-7"><Bone className="h-3.5 w-52" /><Bone className="h-7 w-12 rounded-full" /></div>
      </EmailSectionCard>
    </LoadingRegion>
  );
}

/** Shared by the Activity tab's bundle fallback and its paginated fetch. */
export function EmailActivityRowsSkeleton({ count = 4 }: { count?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-busy="true" aria-label={t("loading.menu")}>
      <span className="sr-only">{t("loading.menu")}</span>
      <div aria-hidden>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="border-b border-[var(--color-border-subtle)] px-4 py-3.5 last:border-b-0 md:px-6 md:py-4">
            <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-3 md:gap-x-4">
              <Bone className="size-10 rounded-xl" />
              <div className="min-w-0 space-y-2"><Bone className={cn("h-3.5", index % 2 ? "w-44" : "w-64")} /><Bone className="h-3 w-48" /><Bone className="h-3 w-40" /></div>
              <div className="flex flex-col items-end gap-1.5"><Bone className="h-6 w-16 rounded-full" /><Bone className="h-3 w-20 md:w-32" /></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmailActivitySkeleton() {
  return (
    <LoadingRegion tab="activity">
      <EmailSectionCard title={null}>
        <div className="flex min-w-0 gap-1 overflow-hidden rounded-full bg-[var(--color-field)] p-1">
          {["w-16", "w-28", "w-24", "w-20"].map((width) => <Bone key={width} className={cn("h-11 rounded-full md:h-8", width)} />)}
        </div>
        <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)]">
          <div className="flex h-8 items-center justify-between bg-[var(--color-field)] px-4 md:px-6"><Bone className="h-3 w-16" /><Bone className="h-3 w-5" /></div>
          <EmailActivityRowsSkeleton />
        </div>
        <div className="mt-4 flex items-center justify-between gap-3"><Bone className="h-3 w-32" /><Bone className="h-11 w-24 rounded-full md:h-8" /></div>
      </EmailSectionCard>
    </LoadingRegion>
  );
}

export function EmailTemplatesSkeleton() {
  return (
    <LoadingRegion tab="templates">
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        {[0, 1].map((index) => (
          <EmailSectionCard key={index} title={<Bone className="my-1 h-4 w-44" />}>
            <div className="min-w-0 space-y-4">
              <div className="flex min-h-9 items-center rounded-xl bg-[var(--color-field)] px-3 py-2"><Bone className="h-3.5 w-4/5" /></div>
              <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-2 py-6 sm:px-6 sm:py-10">
                <div className="space-y-6 rounded-xl bg-card p-4 sm:p-6">
                  <Bone className="size-12 rounded-xl" /><Bone className="h-5 w-40" />
                  <div className="space-y-3"><Bone className="h-3 w-3/4" /><Bone className="h-3 w-full" /><Bone className="h-3 w-5/6" /></div>
                  <Bone className="h-28 w-full rounded-xl" />
                  <div className="space-y-3"><Bone className="h-3 w-full" /><Bone className="h-3 w-2/3" /></div>
                  <Bone className="mx-auto h-10 w-36 rounded-xl" />
                  <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-5"><Bone className="mx-auto h-3 w-2/3" /><Bone className="mx-auto h-3 w-1/2" /></div>
                </div>
              </div>
            </div>
          </EmailSectionCard>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Matches the live page, including shell header slots and the two-row phone tabs. */
export function EmailSettingsSkeleton() {
  const { t, dir } = useI18n();
  return (
    <div className={EMAIL_WORKSPACE_CLASS} dir={dir}>
      <EmailSkeletonHeader />
      <div className="md:hidden"><ReadinessSkeleton /></div>
      <div aria-hidden className={EMAIL_TABS_LIST_CLASS}>
        {EMAIL_TABS.map((tab) => (
          <div key={tab} className={cn("inline-flex min-h-11 min-w-0 items-center justify-center rounded-xl border border-transparent font-medium", EMAIL_TAB_TRIGGER_CLASS, tab === "overview" ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "text-muted-foreground")}>
            {t(`emailOrg.tabs.${tab}`)}
          </div>
        ))}
      </div>
      <EmailOverviewSkeleton />
    </div>
  );
}
