import { Skeleton } from "@/components/ui/skeleton";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import type { PlatformEmailTab } from "./email-tabs";
import { cn } from "@/lib/utils";

const CARD = "min-w-0 max-w-full rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

/**
 * Skeleton for the superadmin Email page while a tab loads. It mirrors the real layout: the
 * primary tabs (and the organization select and Test Emails on the organization detail) render
 * into the app header, the same slot the page uses, so that row keeps its place.
 */
function EmailHeaderSkeleton({ orgSelected }: { orgSelected: boolean }) {
  return (
    <SuperadminHeaderActions>
      <div
        aria-hidden="true"
        className="flex w-full min-w-0 flex-col gap-2 md:w-auto md:max-w-full md:shrink md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-3"
      >
        {orgSelected ? <Skeleton className="h-11 w-full rounded-full md:w-56" /> : null}
        <div className="grid w-full grid-cols-2 gap-1 rounded-full border border-[var(--color-border-subtle)] bg-card p-1 sm:grid-cols-4 md:flex md:w-auto">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-9 w-full rounded-full md:w-24" />
          ))}
        </div>
        {orgSelected ? <Skeleton className="h-11 w-32 rounded-full" /> : null}
      </div>
    </SuperadminHeaderActions>
  );
}

function SectionCardSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className={cn(CARD, "p-4 md:p-5")}>
      <Skeleton className="h-5 w-44" />
      <Skeleton className="mt-2 h-4 w-full max-w-md" />
      <div className="mt-4 flex flex-col gap-3">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-40 max-w-[55%]" />
            <Skeleton className="h-9 w-28 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PlatformBodySkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className={cn(CARD, "p-4")}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-20" />
            <Skeleton className="mt-2 h-3 w-32" />
          </div>
        ))}
      </div>
      <SectionCardSkeleton rows={3} />
      <SectionCardSkeleton rows={2} />
      <div className={cn(CARD, "p-4 md:p-5")}>
        <Skeleton className="h-5 w-36" />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-10 rounded-[var(--radius-field)]" />
          ))}
        </div>
      </div>
    </div>
  );
}

function OrganizationListSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Skeleton className="h-11 rounded-full" />
        <Skeleton className="h-11 rounded-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className={cn(CARD, "flex items-center gap-3 p-4")}>
            <Skeleton className="size-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-36 max-w-full" />
              <Skeleton className="h-3 w-24 max-w-full" />
            </div>
            <Skeleton className="hidden h-6 w-16 shrink-0 rounded-full sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

function OrganizationDetailSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:gap-6">
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <Skeleton className="h-6 w-48 max-w-full" />
          <Skeleton className="hidden h-4 w-28 sm:block" />
        </div>
        <div className="flex gap-1 border-b border-[var(--color-border-subtle)] md:flex-1">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="mb-px h-11 w-24 rounded-none md:h-9" />
          ))}
        </div>
      </div>
      <SectionCardSkeleton rows={3} />
      <SectionCardSkeleton rows={2} />
    </div>
  );
}

function TemplatesBodySkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Skeleton className="h-11 w-full rounded-full sm:max-w-xs" />
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className={cn(CARD, "flex flex-col gap-3 p-4")}>
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full rounded-[var(--radius-card)]" />
          ))}
        </div>
        <div className={cn(CARD, "p-4 md:p-5")}>
          <Skeleton className="h-5 w-56" />
          <Skeleton className="mt-4 h-72 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

function RequestsBodySkeleton() {
  return (
    <div className={cn(CARD, "p-4 md:p-5")}>
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mt-2 h-4 w-full max-w-lg" />
      <div className="mt-4 flex gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-9 w-20 rounded-full" />
        ))}
      </div>
      <div className="mt-4 flex flex-col">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className={cn("flex items-center gap-3 py-3", index > 0 && "border-t border-[var(--color-border-subtle)]")}
          >
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-3 w-56 max-w-full" />
            </div>
            <Skeleton className="hidden h-7 w-20 shrink-0 rounded-full sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

function BodySkeleton({ tab, orgSelected }: { tab: PlatformEmailTab; orgSelected: boolean }) {
  if (tab === "organizations") return orgSelected ? <OrganizationDetailSkeleton /> : <OrganizationListSkeleton />;
  if (tab === "templates") return <TemplatesBodySkeleton />;
  if (tab === "requests") return <RequestsBodySkeleton />;
  return <PlatformBodySkeleton />;
}

export function EmailPageSkeleton({
  tab,
  orgSelected = false,
  withHeader = true,
}: {
  tab: PlatformEmailTab;
  orgSelected?: boolean;
  /** Render the app header tabs too (route loading). Off when the page already shows its header. */
  withHeader?: boolean;
}) {
  return (
    <div
      className="flex min-w-0 flex-col gap-5 overflow-x-hidden sm:gap-6"
      role="status"
      aria-busy="true"
      aria-label="Loading email settings"
    >
      {withHeader ? <EmailHeaderSkeleton orgSelected={orgSelected} /> : null}
      <BodySkeleton tab={tab} orgSelected={orgSelected} />
    </div>
  );
}
