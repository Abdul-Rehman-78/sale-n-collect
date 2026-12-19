"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { AlertCircle, ArrowLeft, Inbox, MoreHorizontal, RefreshCw, X } from "lucide-react";
import { CollectionsStatusPill } from "@/components/collections/collections-table";
import { Sheet, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { formatPrintDate } from "@/lib/format";
import { WHATSAPP_STATUS_LABEL, type BillingLogStatus } from "@/lib/collections/whatsapp-billing/types";
import { formatDisplayPhone } from "@/lib/phone";
import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";
import { cn } from "@/lib/utils";

export const CONTROL = "min-h-11 h-11 rounded-[12px] border border-[var(--color-border-subtle)] bg-card px-3 text-sm md:h-10 md:min-h-10";

export function BillingButton({ primary, destructive, icon, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; destructive?: boolean; icon?: boolean }) {
  return <button type="button" className={cn(
    "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[12px] px-3 text-sm font-medium transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transition-none md:min-h-10",
    primary ? "bg-[var(--color-forest)] text-[var(--color-on-forest)] hover:opacity-90 dark:bg-primary dark:text-primary-foreground" : destructive ? "bg-destructive/10 text-destructive hover:bg-destructive/20" : "border border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-muted",
    icon && "size-11 shrink-0 px-0 md:size-10", className,
  )} {...props}>{children}</button>;
}

export function BillingDrawer({ open, onClose, title, description, children, footer, busy = false, narrow = false, center = false }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; busy?: boolean; narrow?: boolean; center?: boolean;
}) {
  return <Sheet open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <DialogPrimitive.Popup dir="ltr" lang="en" className={cn(
        "billing-drawer fixed z-50 flex flex-col overflow-hidden bg-card text-foreground shadow-xl outline-none transition-[transform,opacity] duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none",
        center
          ? "inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] rounded-3xl data-ending-style:scale-95 data-starting-style:scale-95"
          : cn("inset-y-0 right-0 w-full data-ending-style:translate-x-6 data-starting-style:translate-x-6 md:m-3 md:h-[calc(100dvh-1.5rem)] md:rounded-3xl", narrow ? "md:w-[min(28rem,calc(100vw-1.5rem))]" : "md:w-[min(36rem,calc(100vw-1.5rem))]"),
      )}>
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] p-5 md:p-6">
          <div className="min-w-0"><SheetTitle className="text-lg leading-snug">{title}</SheetTitle>{description ? <SheetDescription className="mt-1 text-xs leading-relaxed">{description}</SheetDescription> : null}</div>
          <BillingButton icon aria-label="Close panel" disabled={busy} onClick={onClose} className="border-0 bg-transparent"><X className="size-5" /></BillingButton>
        </header>
        <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto p-5 md:p-6">{children}</div>
        {footer ? <footer className="shrink-0 border-t border-[var(--color-border-subtle)] bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">{footer}</footer> : null}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  </Sheet>;
}

export function BillingState({ title, detail, error, loading, onRetry, action }: { title: string; detail?: string; error?: boolean; loading?: boolean; onRetry?: () => void; action?: ReactNode }) {
  if (loading) return <div role="status" aria-label={title} className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />)}<span className="sr-only">{title}</span></div>;
  const Icon = error ? AlertCircle : Inbox;
  return <div role={error ? "alert" : "status"} className="flex flex-col items-center gap-3 px-5 py-14 text-center">
    <span className={cn("flex size-11 items-center justify-center rounded-2xl", error ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}><Icon className="size-5" strokeWidth={1.6} /></span>
    <p className="text-sm font-medium">{title}</p>{detail ? <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{detail}</p> : null}
    {onRetry ? <BillingButton onClick={onRetry}><RefreshCw className="size-4" />Try again</BillingButton> : action}
  </div>;
}

export function BillingRowMenu({ label, actions, disabled }: { label: string; disabled?: boolean; actions: { label: string; onClick: () => void; destructive?: boolean }[] }) {
  if (!actions.length) return null;
  return <Menu.Root><Menu.Trigger disabled={disabled} aria-label={label} render={<BillingButton icon className="border-0 bg-transparent" />}><MoreHorizontal className="size-5" /></Menu.Trigger>
    <Menu.Portal><Menu.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={12} className="z-[70] outline-none"><Menu.Popup dir="ltr" className="min-w-44 rounded-2xl border border-[var(--color-border-subtle)] bg-popover p-1.5 text-sm text-popover-foreground shadow-lg outline-none">
      {actions.map((action) => <Menu.Item key={action.label} onClick={action.onClick} className={cn("flex min-h-11 cursor-pointer items-center rounded-xl px-3 outline-none data-highlighted:bg-muted data-highlighted:font-bold", action.destructive && "text-destructive")}>{action.label}</Menu.Item>)}
    </Menu.Popup></Menu.Positioner></Menu.Portal>
  </Menu.Root>;
}

export function BillingStatus({ status }: { status: BillingLogStatus }) {
  const tone = status === "failed"
    ? "danger"
    : status === "unreachable"
      ? "warning"
      : status === "delivered" || status === "read"
      ? "success"
      : status === "sent"
        ? "violet"
        : status === "queued"
          ? "warning"
          : "muted";
  return <CollectionsStatusPill label={status === "not_sent" ? "Not sent" : WHATSAPP_STATUS_LABEL[status]} tone={tone} />;
}

export function BillingField({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: string }) {
  return <div className="min-w-0 space-y-2">{htmlFor ? <label htmlFor={htmlFor} className="block text-xs font-medium text-muted-foreground">{label}</label> : <p className="text-xs font-medium text-muted-foreground">{label}</p>}{children}{hint ? <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}</div>;
}

export function BillingBack({ onClick, children = "Back" }: { onClick: () => void; children?: ReactNode }) {
  return <BillingButton onClick={onClick} className="border-0"><ArrowLeft className="size-4" />{children}</BillingButton>;
}

export function showDate(iso: string | null) { return iso ? formatPrintDate(iso.slice(0, 10)) : "—"; }
export function showWhen(iso: string | null, timezone = "Asia/Karachi") {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "—";
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
}
export function phoneLabel(raw: string) { const parsed = billingPhone(raw); return parsed.ok ? formatDisplayPhone(parsed.e164) : raw || "Missing phone"; }
export function errorText(err: unknown) {
  const value = err instanceof Error ? err.message : "Something went wrong. Please try again.";
  return /PGRST205|schema cache/.test(value) ? "WhatsApp billing is not available on this database yet." : value;
}
