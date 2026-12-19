import { cn } from "@/lib/utils";

const BONE = "erp-ld-bone";

/** Loading shape for the invoice print preview: mirrors the header, A4 stage and side cards of `PrintPreviewPage`. */
export function SkeletonPrintPreview({ label = "Loading print preview" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      dir="ltr"
      className="flex min-h-dvh flex-col gap-3 bg-background p-3 md:h-[calc(100dvh/0.85)] md:gap-4 md:overflow-hidden md:p-5 md:[zoom:0.85]"
    >
      <span className="sr-only">{label}…</span>
      <div aria-hidden className="contents">
        <div className="flex items-center justify-between gap-3 rounded-3xl bg-card px-3 py-3 md:px-4">
          <div className="flex items-center gap-3">
            <div className={cn(BONE, "size-11 rounded-full")} />
            <div className="space-y-2">
              <div className={cn(BONE, "h-3 w-44")} />
              <div className={cn(BONE, "h-5 w-36")} />
            </div>
            <div className={cn(BONE, "hidden h-7 w-20 rounded-full sm:block")} />
          </div>
          <div className="hidden items-center gap-2.5 md:flex">
            <div className={cn(BONE, "h-11 w-40 rounded-full")} />
            <div className={cn(BONE, "h-11 w-32 rounded-full")} />
          </div>
        </div>

        <div className={cn(BONE, "h-[118px] rounded-3xl md:hidden")} />

        <div className="flex flex-col gap-4 md:min-h-0 md:flex-1 md:flex-row md:items-stretch">
          <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden rounded-3xl bg-[#e6e4dd] p-3 md:min-h-0 md:p-4 dark:bg-[#242424]">
            <div className="flex items-center justify-between gap-3">
              <div className={cn(BONE, "h-4 w-32")} />
              <div className={cn(BONE, "h-12 w-60 rounded-full")} />
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <div className="mx-auto w-full max-w-[794px] space-y-4 rounded-sm bg-card p-8 shadow-[0_14px_36px_rgb(20_20_19/0.12)]">
                <div className="flex items-start gap-4">
                  <div className={cn(BONE, "h-[72px] w-32")} />
                  <div className="flex flex-1 flex-col items-center gap-2">
                    <div className={cn(BONE, "h-5 w-40")} />
                    <div className={cn(BONE, "h-3 w-72 max-w-full")} />
                    <div className={cn(BONE, "h-4 w-52")} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-6">
                  {Array.from({ length: 3 }, (_, col) => (
                    <div key={col} className="space-y-2">
                      {Array.from({ length: 4 }, (_, row) => <div key={row} className={cn(BONE, "h-3 w-full")} />)}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-[1.6fr_1fr] gap-0 border border-border">
                  <div className="space-y-2.5 p-3">
                    {Array.from({ length: 7 }, (_, row) => <div key={row} className={cn(BONE, "h-3 w-full")} />)}
                    <div className={cn(BONE, "h-24 w-full")} />
                  </div>
                  <div className="space-y-2.5 border-l border-border p-3">
                    {Array.from({ length: 9 }, (_, row) => <div key={row} className={cn(BONE, "h-3 w-full")} />)}
                  </div>
                </div>
                <div className={cn(BONE, "mx-auto h-3 w-56")} />
                <div className={cn(BONE, "h-16 w-full")} />
              </div>
            </div>
          </div>

          <div className="hidden w-full max-w-sm shrink-0 flex-col gap-4 md:flex">
            <div className={cn(BONE, "h-[160px] rounded-3xl")} />
            <div className="space-y-4 rounded-3xl bg-card p-[22px]">
              <div className="flex items-center gap-3">
                <div className={cn(BONE, "size-11 rounded-full")} />
                <div className="space-y-2"><div className={cn(BONE, "h-2.5 w-16")} /><div className={cn(BONE, "h-5 w-32")} /></div>
              </div>
              {Array.from({ length: 2 }, (_, i) => <div key={i} className={cn(BONE, "h-4 w-full")} />)}
            </div>
            <div className="space-y-4 rounded-3xl bg-card p-[22px]">
              <div className={cn(BONE, "h-5 w-36")} />
              {Array.from({ length: 4 }, (_, i) => <div key={i} className={cn(BONE, "h-4 w-full")} />)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-3xl bg-card p-2.5 md:hidden">
          <div className={cn(BONE, "size-[52px] rounded-2xl")} />
          <div className={cn(BONE, "h-[52px] flex-1 rounded-2xl")} />
        </div>
      </div>
    </div>
  );
}

/**
 * ERP shell loading frame: sidebar panel (272px) and header bar placeholders around a page skeleton. Used while leaving
 * a shell-less route (the print preview) for an ERP page, so the sidebar layout is already there as the page loads.
 */
export function SkeletonErpShell({ children }: { children: React.ReactNode }) {
  return (
    <div dir="ltr" className="erp-app-root erp-app-shell fixed inset-0 z-50 flex h-dvh max-h-dvh overflow-clip bg-[var(--color-canvas)] print:hidden">
      <div aria-hidden className="erp-sidebar-shell hidden h-full shrink-0 p-3 pe-0 md:block">
        <aside className="erp-surface-panel relative flex h-full w-[var(--sidebar-width-expanded)] flex-col gap-4 overflow-clip p-4">
          <div className="flex items-center gap-3">
            <div className={cn(BONE, "size-10 rounded-xl")} />
            <div className="space-y-2"><div className={cn(BONE, "h-3.5 w-24")} /><div className={cn(BONE, "h-2.5 w-32")} /></div>
          </div>
          <div className={cn(BONE, "h-10 w-full rounded-xl")} />
          <div className="flex-1 space-y-2 overflow-hidden">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className={cn(BONE, "w-full rounded-xl")} style={{ height: "var(--sidebar-nav-item-height)" }} />
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className={cn(BONE, "size-10 rounded-full")} />
            <div className="space-y-2"><div className={cn(BONE, "h-3.5 w-24")} /><div className={cn(BONE, "h-2.5 w-14")} /></div>
          </div>
        </aside>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div aria-hidden className="flex shrink-0 items-center gap-3 px-4 py-3 md:pt-3">
          <div className={cn(BONE, "size-11 rounded-full")} />
          <div className={cn(BONE, "h-4 w-56")} />
        </div>
        <div className="scrollbar-hide erp-page-gutter min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
