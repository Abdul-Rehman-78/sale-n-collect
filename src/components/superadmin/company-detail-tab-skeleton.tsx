import { CompanyUsageTabSkeleton } from "@/components/superadmin/company-usage-skeleton";
import { EmailPageSkeleton } from "@/components/superadmin/email-center/email-page-skeleton";
import { LlmSettingsSkeleton } from "@/components/superadmin/llm/llm-settings-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import type { CompanyTabId } from "@/lib/superadmin-nav";
import { cn } from "@/lib/utils";

const CARD =
  "min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

function SkeletonToolbarRow() {
  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <Skeleton className="h-10 min-h-10 flex-1 rounded-full" />
      <Skeleton className="h-10 w-[7.5rem] shrink-0 rounded-full" />
    </div>
  );
}

function SkeletonTableRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-0 border-t border-[var(--color-border-subtle)]">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className={cn(
            "flex items-center gap-3 px-4 py-3",
            index > 0 && "border-t border-[var(--color-border-subtle)]",
          )}
        >
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-52 max-w-full" />
          </div>
          <Skeleton className="hidden h-9 w-28 shrink-0 rounded-full sm:block" />
          <Skeleton className="hidden h-4 w-16 shrink-0 sm:block" />
        </div>
      ))}
    </div>
  );
}

export function CompanyUsersWorkspaceSkeleton({
  showStaffPanel = true,
  showCompanyModules = true,
}: {
  showStaffPanel?: boolean;
  showCompanyModules?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-5 sm:gap-6" aria-busy="true" aria-label="Loading users">
      <div className={CARD}>
        <div className="px-4 py-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Skeleton className="h-10 min-h-10 flex-1 rounded-full" />
            <Skeleton className="h-10 w-[7.5rem] shrink-0 rounded-full" />
            <Skeleton className="h-10 w-28 shrink-0 rounded-full" />
            <Skeleton className="h-10 w-24 shrink-0 rounded-full" />
          </div>
        </div>
        <SkeletonTableRows rows={2} />
      </div>
      {showStaffPanel ? (
        <div className={cn(CARD, "p-4")}>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-2 h-4 w-full max-w-md" />
          <Skeleton className="mt-4 h-10 w-full rounded-[var(--radius-field)]" />
          <Skeleton className="mt-2 h-10 w-full rounded-[var(--radius-field)]" />
        </div>
      ) : null}
      {showCompanyModules ? <CompanyModulesTabSkeleton embedded /> : null}
    </div>
  );
}

const SK_CARD = "min-w-0 rounded-[var(--radius-card)] bg-card";

function SkField({ labelW = "w-24" }: { labelW?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className={cn("h-4", labelW)} />
      <Skeleton className="h-11 w-full rounded-[var(--radius-field)] md:h-10" />
    </div>
  );
}

function SkValue({ labelW = "w-24", valueW = "w-40" }: { labelW?: string; valueW?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className={cn("h-3.5", labelW)} />
      <Skeleton className={cn("h-5", valueW)} />
    </div>
  );
}

/** Mirrors the Details tab: four glance tiles, profile card, billing / sign-in / FBR column, delete row. */
export function CompanyDetailsTabSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4" aria-busy="true" aria-label="Loading company details">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={cn(SK_CARD, "flex flex-col gap-2 rounded-[18px] px-4 py-3.5 sm:px-[18px] sm:py-4")}>
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-4 w-36 max-w-full" />
          </div>
        ))}
      </div>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
        <div className={cn(SK_CARD, "flex flex-col gap-6 p-5 sm:p-7")}>
          <div className="flex items-start justify-between gap-3">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-11 w-32 rounded-[14px] md:h-10" />
          </div>
          <Skeleton className="h-[72px] w-full rounded-[18px]" />
          <div className="flex flex-col gap-3.5">
            <Skeleton className="h-3.5 w-16" />
            <SkValue labelW="w-28" valueW="w-56" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SkValue labelW="w-10" valueW="w-28" />
              <SkValue labelW="w-24" valueW="w-24" />
            </div>
          </div>
          <div className="h-px bg-[var(--color-border-subtle)]" />
          <div className="flex flex-col gap-3.5">
            <Skeleton className="h-3.5 w-20" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SkValue labelW="w-16" valueW="w-24" />
            </div>
            <SkValue labelW="w-32" valueW="w-64 max-w-full" />
          </div>
          <div className="h-px bg-[var(--color-border-subtle)]" />
          <div className="flex flex-col gap-3.5">
            <Skeleton className="h-3.5 w-16" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SkValue labelW="w-28" valueW="w-48 max-w-full" />
              <SkValue labelW="w-20" valueW="w-36" />
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className={cn(SK_CARD, "flex flex-col gap-5 p-5 sm:p-6")}>
            <Skeleton className="h-6 w-20" />
            <SkField labelW="w-24" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-[52px] w-full rounded-2xl" />
            </div>
            <SkField labelW="w-32" />
            <SkField labelW="w-32" />
            <Skeleton className="h-[60px] w-full rounded-2xl" />
          </div>
          <div className={cn(SK_CARD, "flex items-center justify-between gap-4 p-5 sm:p-6")}>
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-8 w-14 rounded-full" />
          </div>
        </div>
      </div>

      <div className={cn(SK_CARD, "flex flex-wrap items-center justify-between gap-4 border border-[var(--color-border-subtle)] px-5 py-5 sm:px-6")}>
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </div>
        <Skeleton className="h-11 w-40 rounded-[14px] md:h-10" />
      </div>
    </div>
  );
}

export function CompanyModulesTabSkeleton({ embedded = false }: { embedded?: boolean }) {
  const inner = (
    <>
      <div className={embedded ? "border-b border-[var(--color-border-subtle)] px-4 py-3 sm:px-5" : cn(CARD, "p-4")}>
        <Skeleton className="h-5 w-48" />
        <Skeleton className="mt-2 h-4 w-full max-w-lg" />
        {!embedded ? <Skeleton className="mt-3 h-10 w-full max-w-sm rounded-full" /> : null}
      </div>
      <div className={embedded ? "space-y-2 p-4 sm:p-5" : "flex min-w-0 flex-col gap-2"}>
        {embedded ? <Skeleton className="h-10 w-full max-w-sm rounded-full" /> : null}
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-[var(--radius-card)]" />
        ))}
      </div>
    </>
  );

  if (embedded) {
    return (
      <div className={CARD} aria-busy="true" aria-label="Loading company modules">
        {inner}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4" aria-busy="true" aria-label="Loading modules">
      <div className={CARD}>{inner}</div>
    </div>
  );
}

export function CompanyFbrTabSkeleton() {
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5" aria-busy="true" aria-label="Loading FBR setup">
      <div className={cn(SK_CARD, "flex flex-col gap-5 p-4 md:p-6")}>
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-12 w-72 max-w-full" />
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[72px] rounded-2xl" />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 md:gap-5">
        <div className={cn(SK_CARD, "flex-[999_1_560px] space-y-4 p-4 md:p-6")}>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-11 rounded-[14px]" />
          <Skeleton className="h-11 rounded-[14px]" />
        </div>
        <div className={cn(SK_CARD, "flex-[1_1_320px] space-y-3 p-4 md:max-w-[380px] md:p-6")}>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function CompanyTemplatesTabSkeleton() {
  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className={cn(CARD, "p-4 sm:p-5")}>
        <Skeleton className="h-5 w-56" />
        <Skeleton className="mt-2 h-4 w-full max-w-lg" />
        <div className="mt-4 space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-6 w-11 rounded-full" />
            </div>
          ))}
        </div>
      </div>
      <div className={cn(CARD, "p-4 sm:p-7")}>
        <Skeleton className="h-5 w-24" />
        <Skeleton className="mt-4 h-64 w-full rounded-xl" />
      </div>
    </div>
  );
}

const ACCESS_CARD = "min-w-0 rounded-3xl bg-card";
const ACCESS_MATRIX_TEMPLATE = "260px repeat(4, 72px)";

/** Team rail: company + admin rows, status pills, seats footer. Mirrors `CompanyAccessWorkspace` aside. */
function AccessSkeletonTeamRail() {
  return (
    <aside className="flex flex-col gap-5 xl:w-[300px] xl:shrink-0 xl:self-start">
      <div className={cn(ACCESS_CARD, "p-3 xl:pt-5")}>
        <div className="hidden items-center justify-between px-3 pb-3 xl:flex">
          <Skeleton className="h-3.5 w-14" />
          <Skeleton className="h-3.5 w-16" />
        </div>
        <div className="flex gap-1 overflow-hidden xl:flex-col">
          <div className="flex min-h-14 w-[200px] shrink-0 items-center gap-3 rounded-[18px] bg-[#E2DDFB]/70 px-3 py-2 dark:bg-[#3a3160]/60 xl:w-full">
            <Skeleton className="size-10 shrink-0 rounded-[14px]" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 pr-2 xl:pr-0">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
            <Skeleton className="hidden size-10 shrink-0 rounded-full xl:block" />
          </div>
          <div className="flex min-h-14 w-[200px] shrink-0 items-center gap-3 rounded-[18px] px-3 py-2 xl:w-full">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 pr-2 xl:pr-0">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-14" />
            </div>
            <Skeleton className="hidden size-10 shrink-0 rounded-full xl:block" />
          </div>
        </div>

        <div className="mt-3 flex gap-1 rounded-full bg-muted/60 p-1">
          <Skeleton className="h-9 flex-1 rounded-full bg-card" />
          <Skeleton className="h-9 flex-1 rounded-full" />
          <Skeleton className="h-9 flex-1 rounded-full" />
        </div>

        <div className="mt-3 flex flex-col gap-3 border-t border-[var(--color-border-subtle)] px-2 pb-1 pt-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <Skeleton className="h-1.5 w-full rounded-full" />
          <Skeleton className="h-11 w-full rounded-full" />
        </div>
      </div>

      <div className={cn(ACCESS_CARD, "px-6 py-5")}>
        <Skeleton className="mb-3.5 h-3.5 w-24" />
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-[26px] shrink-0 rounded-full" />
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-28" />
                {i === 1 || i === 3 ? <Skeleton className="h-3 w-40 max-w-full" /> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

function AccessSkeletonStat({ bar = false }: { bar?: boolean }) {
  return (
    <div className="flex min-w-[140px] flex-1 flex-col gap-2 rounded-[18px] bg-muted/60 px-4 py-3.5 lg:w-[170px] lg:flex-none">
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-7 w-20" />
      {bar ? <Skeleton className="h-1.5 w-full rounded-full" /> : <Skeleton className="h-3.5 w-28" />}
    </div>
  );
}

/** One module matrix card: header, tier chips and column labels, then feature rows. */
function AccessSkeletonMatrix({ rows }: { rows: number }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4 pt-5 md:px-7">
        <div className="flex items-center gap-3">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-11 w-24 rounded-full md:h-10" />
          <Skeleton className="h-11 w-16 rounded-full md:h-10" />
        </div>
      </div>

      <div className="hidden md:block">
        <div className="grid items-center" style={{ gridTemplateColumns: ACCESS_MATRIX_TEMPLATE }}>
          <div />
          <div className="col-span-2 px-1">
            <Skeleton className="h-[26px] rounded-lg" />
          </div>
          <div className="col-span-2 px-1">
            <Skeleton className="h-[26px] rounded-lg" />
          </div>
        </div>
        <div className="grid items-center pt-1.5" style={{ gridTemplateColumns: ACCESS_MATRIX_TEMPLATE }}>
          <div className="flex h-11 items-center pl-7">
            <Skeleton className="h-3 w-24" />
          </div>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex h-11 items-center justify-center">
              <Skeleton className="h-3 w-9" />
            </div>
          ))}
        </div>
        <div className="mt-1.5">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="grid items-center border-t border-[var(--color-border-subtle)]" style={{ gridTemplateColumns: ACCESS_MATRIX_TEMPLATE }}>
              <div className="flex min-h-16 items-center gap-3.5 py-1.5 pl-7 pr-4">
                <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-28 max-w-full" />
                </div>
              </div>
              {Array.from({ length: 4 }).map((_, j) => (
                <div key={j} className="flex h-16 items-center justify-center">
                  <Skeleton className="size-[26px] rounded-full" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 px-3 pb-3 md:hidden">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3.5 rounded-[22px] border border-[var(--color-border-subtle)] p-4">
            <div className="flex items-center gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <Skeleton className="size-11 shrink-0 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Team & access workspace: company card, plan cap, module tiles, matrices and admin access. */
function AccessSkeletonWorkspace() {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-5">
      <section className={cn(ACCESS_CARD, "flex flex-col gap-5 p-5 md:px-7 md:py-6")}>
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <Skeleton className="size-14 shrink-0 rounded-[18px] md:size-16" />
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <Skeleton className="h-7 w-44 md:h-8" />
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-11 w-32 rounded-full" />
        </div>

        <div className="flex w-full flex-wrap gap-3">
          <AccessSkeletonStat bar />
          <AccessSkeletonStat bar />
          <AccessSkeletonStat />
          <AccessSkeletonStat />
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-[#EFEBFD] px-4 py-3 dark:bg-[#2F2780]/30">
          <Skeleton className="size-5 shrink-0 rounded-md" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border-subtle)] pt-5">
          <Skeleton className="h-3.5 w-24" />
          <div className="flex flex-1 flex-wrap gap-2">
            <Skeleton className="h-11 w-[120px] rounded-full" />
            <Skeleton className="h-11 w-[104px] rounded-full" />
            <Skeleton className="h-11 w-[108px] rounded-full" />
            <Skeleton className="h-11 w-[112px] rounded-full" />
          </div>
        </div>
      </section>

      <section className={cn(ACCESS_CARD, "flex flex-col gap-4 p-5 md:px-7 md:py-6")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-3.5 w-40" />
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-11 w-[104px] rounded-full" />
            <Skeleton className="h-11 w-[104px] rounded-full" />
            <Skeleton className="h-11 w-[88px] rounded-full" />
          </div>
        </div>
        <div className="flex justify-end">
          <Skeleton className="h-11 w-44 rounded-full" />
        </div>
      </section>

      <div className={cn(ACCESS_CARD, "p-2.5")}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="min-h-[68px] rounded-2xl" />
          ))}
        </div>
      </div>

      <AccessSkeletonMatrix rows={4} />
      <AccessSkeletonMatrix rows={3} />

      <section className={cn(ACCESS_CARD, "p-5 md:px-7 md:py-6")}>
        <Skeleton className="h-5 w-48" />
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <AccessSkeletonAdminRow key={i} />
          ))}
        </div>
        <div className="mt-3">
          <AccessSkeletonAdminRow />
        </div>
      </section>
    </div>
  );
}

function AccessSkeletonAdminRow() {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-10 w-full rounded-[var(--radius-field)]" />
    </div>
  );
}

export function CompanyAccessTabSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-6" aria-busy="true" aria-label="Loading team and access">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-11 w-full rounded-full md:w-[320px]" />
      </div>
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <AccessSkeletonTeamRail />
        <AccessSkeletonWorkspace />
      </div>
    </div>
  );
}

export function CompanyDetailTabSkeleton({ tab }: { tab: CompanyTabId }) {
  switch (tab) {
    case "access":
      return <CompanyAccessTabSkeleton />;
    case "usage":
      return <CompanyUsageTabSkeleton />;
    case "templates":
      return <CompanyTemplatesTabSkeleton />;
    case "fbr":
      return <CompanyFbrTabSkeleton />;
    case "ai":
      return <LlmSettingsSkeleton variant="company" />;
    case "email":
      return <EmailPageSkeleton tab="organizations" orgSelected withHeader={false} />;
    case "whatsapp":
    case "details":
    default:
      return <CompanyDetailsTabSkeleton />;
  }
}

/** Mirrors the company header card: avatar, name and pills, tenant chip, Open ERP, tab bar. */
export function CompanyDetailToolbarSkeleton() {
  return (
    <div className={cn(SK_CARD, "flex flex-col gap-5 px-5 pt-5 sm:px-7 sm:pt-7")}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <Skeleton className="size-14 shrink-0 rounded-[18px] sm:size-[76px] sm:rounded-[22px]" />
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2.5">
          <Skeleton className="h-7 w-64 max-w-full sm:h-8" />
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-6 w-16 rounded-full" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Skeleton className="h-10 w-56 rounded-xl max-sm:hidden" />
          <Skeleton className="h-11 w-full rounded-full sm:w-32" />
        </div>
      </div>
      <div className="-mx-5 flex gap-6 overflow-hidden border-t border-[var(--color-border-subtle)] px-5 py-[18px] sm:-mx-7 sm:px-7">
        {[56, 96, 48, 64, 32, 20, 72, 40].map((w, i) => (
          <Skeleton key={i} className="h-4 shrink-0" style={{ width: w }} />
        ))}
      </div>
    </div>
  );
}

export function CompanyDetailPageSkeleton({ tab = "details" }: { tab?: CompanyTabId }) {
  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <CompanyDetailToolbarSkeleton />
      <CompanyDetailTabSkeleton tab={tab} />
    </div>
  );
}

export function CompanyUsersTableSkeleton() {
  return <SkeletonTableRows rows={3} />;
}

export function CompanyInvitationsTableSkeleton() {
  return (
    <div className="border-t border-[var(--color-border-subtle)] px-4 pb-4 pt-2">
      {Array.from({ length: 2 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 py-3">
          <Skeleton className="h-4 flex-1 max-w-xs" />
          <Skeleton className="h-8 w-16 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}
