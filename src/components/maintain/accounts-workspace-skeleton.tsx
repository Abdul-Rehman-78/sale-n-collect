import { ACCOUNT_TYPES } from "@/lib/accounts";
import { cn } from "@/lib/utils";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

function TypeTilesSkeleton() {
  return (
    <>
      <div className="hidden grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-3 md:grid">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={cn("flex flex-col gap-1 rounded-[20px] px-[18px] py-4", index === 0 ? "bg-foreground" : "bg-card ring-1 ring-[var(--color-border-subtle)]")}>
            <div className="flex h-[21px] items-center gap-2">
              <Bone className={cn("size-2.5 shrink-0 rounded-full!", index === 0 && "erp-ld-bone-light bg-background/30!")} />
              <Bone className={cn("h-3.5 w-20 max-w-full", index === 0 && "erp-ld-bone-light bg-background/30!")} />
            </div>
            <div className="flex h-[36.8px] items-center"><Bone className={cn("h-8 w-10", index === 0 && "erp-ld-bone-light bg-background/30!")} /></div>
            <div className="flex h-[18px] items-center"><Bone className={cn("h-3 w-28 max-w-full", index === 0 && "erp-ld-bone-light bg-background/30!")} /></div>
          </div>
        ))}
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={cn("flex h-11 shrink-0 items-center rounded-full px-4", index === 0 ? "bg-foreground" : "bg-card ring-1 ring-[var(--color-border-subtle)]")}>
            <Bone className={cn("h-3.5 w-20", index === 0 && "erp-ld-bone-light bg-background/30!")} />
          </div>
        ))}
      </div>
    </>
  );
}

function AccountsListSkeleton() {
  return (
    <section className="w-full min-w-0 flex-1 overflow-hidden rounded-3xl bg-card ring-1 ring-[var(--color-border-subtle)]">
      <div className="flex flex-wrap items-center gap-2.5 p-3 md:p-4 md:px-5">
        <div className="flex h-12 min-w-0 flex-1 basis-0 items-center gap-2.5 rounded-2xl bg-[var(--color-field)] px-3.5 ring-1 ring-[var(--color-border-subtle)] md:h-[46px] md:basis-56 md:rounded-full md:px-4">
          <Bone className="size-[18px] shrink-0 rounded-full!" />
          <Bone className="h-4 w-44 max-w-[80%]" />
        </div>
        <Bone className="hidden h-[46px] w-[102px] shrink-0 rounded-[14px]! md:block" />
        <Bone className="size-12 shrink-0 rounded-2xl! md:h-[46px] md:w-[102px] md:rounded-[14px]!" />
      </div>
      <div className="hidden grid-cols-[84px_minmax(0,1fr)_64px_40px] gap-x-3 border-t border-[var(--color-border-subtle)] bg-muted/50 px-5 py-2.5 md:grid">
        <Bone className="h-[18px] w-9" /><Bone className="h-[18px] w-16" /><Bone className="h-[18px] w-14" /><span />
      </div>
      {ACCOUNT_TYPES.map((meta) => (
        <div key={meta.id}>
          <div className={cn("flex min-h-[52px] items-center gap-3 border-t border-[var(--color-border-subtle)] px-4 md:px-5", meta.tint)}>
            <Bone className="size-[18px] shrink-0" />
            <Bone className="h-4 w-20 max-w-[35%]" />
            <Bone className="hidden h-5 w-6 rounded-full! md:block" />
            <span className="flex-1" />
            <Bone className="h-3.5 w-20 max-w-[25%]" />
          </div>
          {[0, 1].map((row) => (
            <div key={row} className="grid min-h-[60px] grid-cols-[52px_minmax(0,1fr)_44px] items-center gap-x-3 border-t border-[var(--color-border-subtle)] ps-4 pe-2 md:min-h-14 md:grid-cols-[84px_minmax(0,1fr)_64px_40px] md:px-5">
              <div className={cn("flex h-7 w-[52px] items-center justify-center rounded-lg", meta.tint)}><Bone className="h-3.5 w-8" /></div>
              <div className="flex min-w-0 flex-col gap-1.5 md:flex-row md:items-center md:gap-2.5 md:ps-2">
                <Bone className={cn("h-4 max-w-full", row === 0 ? "w-32" : "w-24")} />
                {row === 0 ? <Bone className="hidden h-[22.5px] w-16 shrink-0 rounded-full! md:block" /> : null}
                <Bone className="h-3 w-10 md:hidden" />
              </div>
              <Bone className="hidden h-3.5 w-10 md:block" />
              <div className="flex size-11 items-center justify-center md:size-10"><Bone className="h-[18px] w-1.5 rounded-full!" /></div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function FieldSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-[19.5px] items-center"><Bone className="h-3.5 w-24" /></div>
      <Bone className="h-12 w-full rounded-[14px]!" />
    </div>
  );
}

function AccountFormSkeleton() {
  return (
    <aside className="hidden w-full max-w-[440px] shrink-0 flex-col gap-[18px] rounded-3xl bg-card p-6 ring-1 ring-[var(--color-border-subtle)] lg:sticky lg:top-4 lg:flex lg:max-h-[calc((100dvh-2rem)/0.9)] lg:w-[400px] lg:self-start lg:overflow-y-auto xl:w-[420px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex flex-col gap-[18px]">
        <div className="flex h-[27px] items-center"><Bone className="h-5 w-32" /></div>
        <div className="flex flex-col gap-2.5">
          <div className="flex h-[19.5px] items-center"><Bone className="h-3.5 w-8" /></div>
          <div className="flex flex-wrap gap-2">
            {ACCOUNT_TYPES.map((meta, index) => (
              <div key={meta.id} className={cn("flex h-11 items-center gap-2 rounded-full px-3.5 ring-1 ring-[var(--color-border-subtle)]", index === 0 ? cn(meta.tint, "ring-2", meta.ring) : "bg-[var(--color-field)]")}>
                <Bone className="size-[9px] shrink-0 rounded-full!" />
                <Bone className={cn("h-3.5", index === 1 || index === 4 ? "w-16" : index === 2 ? "w-10" : "w-12")} />
              </div>
            ))}
          </div>
          <div className="flex min-h-[37.7px] flex-col justify-center gap-2"><Bone className="h-3.5 w-full" /><Bone className="h-3.5 w-2/3" /></div>
        </div>
        <FieldSkeleton />
        <FieldSkeleton />
        <div className="flex flex-col gap-2">
          <div className="flex h-[19.5px] items-center"><Bone className="h-3.5 w-24" /></div>
          <div className="flex flex-wrap items-center gap-3"><Bone className="h-12 w-32 rounded-[14px]!" /><Bone className="h-3.5 w-24" /></div>
        </div>
        <div className={cn("flex items-center gap-3 rounded-[18px] px-4 py-3.5", ACCOUNT_TYPES[0]!.tint)}>
          <Bone className="h-[27.5px] w-14 shrink-0 rounded-lg!" />
          <Bone className="h-4 min-w-0 flex-1" />
          <Bone className="h-3 w-24 shrink-0" />
        </div>
        <Bone className="h-[52px] w-full rounded-full!" />
      </div>
    </aside>
  );
}

/** Mirrors AccountsWorkspace's 90% scale, tile wrapping and md/lg layouts. */
export function AccountsWorkspaceSkeleton() {
  return (
    <div className="erp-main-safe-bottom min-w-0" role="status" aria-busy="true" aria-label="Loading chart of accounts" data-accounts-workspace-skeleton="">
      <span className="sr-only">Loading chart of accounts</span>
      <div aria-hidden className="flex min-w-0 flex-col gap-4 [zoom:0.9] md:gap-6">
        <Bone className="h-13 w-full rounded-2xl! lg:hidden" />
        <TypeTilesSkeleton />
        <div className="flex min-w-0 flex-col items-start gap-6 lg:flex-row">
          <AccountsListSkeleton />
          <AccountFormSkeleton />
        </div>
      </div>
    </div>
  );
}
