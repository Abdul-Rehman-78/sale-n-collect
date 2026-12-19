"use client";

import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";

export const ITEM_CONTROL = "h-10 min-h-10 rounded-xl bg-[var(--color-field)] px-3 text-sm shadow-none";
export const ITEM_ACTION = "min-h-11 rounded-xl px-4 transition-[background-color,color,transform] active:scale-[0.96] motion-reduce:transition-none";

export function WorkspacePanel({ open, title, description, icon, subtitle, dirty = false, pending = false, centered = false, compact = false, onClose, children, footer, returnFocus }: {
  open: boolean; title: string; description: string; icon?: ReactNode; subtitle?: ReactNode; dirty?: boolean; pending?: boolean;
  centered?: boolean;
  compact?: boolean;
  returnFocus?: HTMLElement | null;
  onClose: () => void; children: ReactNode; footer: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [discard, setDiscard] = useState(false);
  useEffect(() => {
    if (!open || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [open, dirty]);
  function close() { if (pending) return; if (dirty) setDiscard(true); else onClose(); }
  return <>
    {centered ? (
      <Dialog open={open} onOpenChange={next => { if (!next) close(); }}>
        <DialogContent
          data-items-panel
          finalFocus={() => returnFocus?.isConnected ? returnFocus : true}
          showCloseButton={false}
          className={`!flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col !gap-0 overflow-hidden border-0 bg-card !p-0 text-foreground ${compact ? "sm:!max-w-xl" : "sm:!max-w-2xl"} max-md:!inset-0 max-md:!top-0 max-md:!left-0 max-md:!h-[100dvh] max-md:!max-h-none max-md:!w-full max-md:!max-w-none max-md:!translate-x-0 max-md:!translate-y-0 max-md:rounded-none max-md:data-open:zoom-in-100 max-md:data-closed:zoom-out-100 motion-reduce:transition-none`}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-3.5 md:px-6">
            <div className="flex min-w-0 items-center gap-3.5">{icon ? <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-lavender-soft)] text-[#2F2377]">{icon}</div> : null}<div className="min-w-0"><DialogTitle className="truncate text-lg font-bold tracking-tight">{title}</DialogTitle>{subtitle ? <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">{subtitle}</div> : null}<DialogDescription className="sr-only">{description}</DialogDescription></div></div>
            <Button type="button" size="icon" variant="ghost" className="size-11 rounded-xl" aria-label="Close panel" disabled={pending} onClick={close}><X className="size-5" /></Button>
          </header>
          <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 md:px-6">{children}</div>
          <footer className="shrink-0 border-t border-[var(--color-border-subtle)] bg-card px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">{typeof footer === "function" ? footer(close) : footer}</footer>
        </DialogContent>
      </Dialog>
    ) : (
      <Sheet open={open} onOpenChange={next => { if (!next) close(); }}>
        <SheetContent data-items-panel finalFocus={() => returnFocus?.isConnected ? returnFocus : true} showCloseButton={false} className="data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-[600px] data-[side=right]:md:inset-y-3 data-[side=right]:md:right-3 data-[side=right]:md:h-[calc(100dvh-1.5rem)] data-[side=right]:md:rounded-[28px] overflow-hidden gap-0 border-0 bg-card text-foreground motion-reduce:transition-none">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-3.5 md:px-6">
            <div className="flex min-w-0 items-center gap-3.5">{icon ? <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-lavender-soft)] text-[#2F2377]">{icon}</div> : null}<div className="min-w-0"><SheetTitle className="truncate text-lg font-bold tracking-tight">{title}</SheetTitle>{subtitle ? <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">{subtitle}</div> : null}<SheetDescription className="sr-only">{description}</SheetDescription></div></div>
            <Button type="button" size="icon" variant="ghost" className="size-11 rounded-xl" aria-label="Close panel" disabled={pending} onClick={close}><X className="size-5" /></Button>
          </header>
          <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 md:px-6">{children}</div>
          <footer className="shrink-0 border-t border-[var(--color-border-subtle)] bg-card px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">{typeof footer === "function" ? footer(close) : footer}</footer>
        </SheetContent>
      </Sheet>
    )}
    <ConfirmDialog open={discard} onOpenChange={setDiscard} title="Discard unsaved changes?" description="Your changes have not been saved." confirmLabel="Discard changes" cancelLabel="Keep editing" confirmVariant="destructive" finalFocus={open} onConfirm={onClose} />
  </>;
}

export function SavingLabel({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <>{pending ? <Spinner className="size-4" aria-hidden /> : null}{pending ? "Saving…" : children}</>;
}
