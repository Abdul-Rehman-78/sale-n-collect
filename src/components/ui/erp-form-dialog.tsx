"use client";

import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Shared ERP form dialog. Same shell as the collections "Record payment" modal: a forest summary panel on
 * the left (a top card on phones), the form on the right, and a footer with Cancel plus the primary action.
 * Headers stay minimal: a title only, no subtext. Used by the New customer / vendor and New catalog item
 * dialogs on every sales and purchase screen, and by the collections, send-document and export modals.
 */

export const ERP_FORM_FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
export const ERP_FORM_LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
export const ERP_FORM_HINT = "ms-1.5 text-[12.5px] font-medium text-muted-foreground";
export const ERP_FORM_FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
export const ERP_FORM_CHOICE_ON =
  "border-[var(--color-forest)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] shadow-[inset_0_0_0_1px_var(--color-forest)]";
/** Unselected choice tile (payment-method style). Pair with `ERP_FORM_CHOICE_ON` when selected. */
export const ERP_FORM_CHOICE_OFF = "border-border bg-card hover:bg-[var(--color-field)]";
/** Compact pill chip on the light side. */
export const ERP_FORM_PILL =
  "min-h-11 rounded-full border px-3.5 text-[13px] font-semibold transition-colors md:min-h-10";
const FOREST_BTN =
  "border-transparent bg-[var(--color-chart-sales)] text-[var(--color-on-forest)] shadow-none hover:bg-[color-mix(in_oklab,var(--color-chart-sales)_88%,black)]";

/** Footer button looks, for dialogs that supply their own `footer`. */
export const ERP_FORM_PRIMARY_BTN = cn(FOREST_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1");
export const ERP_FORM_OUTLINE_BTN = "h-12 rounded-[14px] px-5 text-[15px] font-semibold";

const WIDTH = {
  md: "sm:max-w-[min(47.5rem,calc(100vw-2rem))]",
  lg: "sm:max-w-[min(56rem,calc(100vw-2rem))]",
  xl: "sm:max-w-[min(66rem,calc(100vw-2rem))]",
} as const;

/** Label + optional hint + control + optional error line. */
export function ErpFormField({
  label,
  htmlFor,
  optional,
  required,
  error,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  optional?: boolean;
  required?: boolean;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={htmlFor} className={ERP_FORM_LABEL}>
        {label}
        {required ? <span className="ms-1.5 text-xs font-semibold text-[#9a3412] dark:text-orange-300">Required</span> : null}
        {optional ? <span className={ERP_FORM_HINT}>Optional</span> : null}
      </label>
      {children}
      {error ? <p role="alert" className="mt-1.5 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/** One label / value row for the forest panel. */
export function ErpFormSummaryRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
      <span className="text-white/80">{label}</span>
      <span className="min-w-0 truncate text-end font-semibold tabular-nums" dir="ltr">{value}</span>
    </div>
  );
}

export function ErpFormDialog({
  open,
  onOpenChange,
  title,
  description,
  aside,
  children,
  cancelLabel = "Cancel",
  submitLabel,
  busyLabel = "Saving…",
  onSubmit,
  submitFormId,
  submitDisabled,
  submitIcon,
  busy,
  dir,
  contentRef,
  onKeyDown,
  size = "md",
  tall = false,
  fillBody = false,
  footerStart,
  footer,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Screen-reader only. Headers stay minimal, so this is never drawn. */
  description?: ReactNode;
  /** Forest panel content (identity, live summary, status). */
  aside: ReactNode;
  children: ReactNode;
  cancelLabel?: string;
  submitLabel?: ReactNode;
  busyLabel?: ReactNode;
  onSubmit?: () => void;
  /** Make the primary button a submit button for the form with this id. */
  submitFormId?: string;
  submitDisabled?: boolean;
  /** Leading icon on the primary button. `null` hides it. */
  submitIcon?: ReactNode | null;
  busy?: boolean;
  dir?: "rtl" | "ltr";
  contentRef?: Ref<HTMLDivElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  size?: keyof typeof WIDTH;
  /** Fixed height on desktop, for list-style bodies. */
  tall?: boolean;
  /** The body does not scroll as a whole; its children own their scrolling. */
  fillBody?: boolean;
  /** Muted text on the footer's left edge (desktop only). */
  footerStart?: ReactNode;
  /** Replaces the Cancel and primary buttons. */
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent
        ref={contentRef}
        dir={dir}
        onKeyDown={onKeyDown}
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl",
          WIDTH[size],
          tall && "md:h-[min(46rem,calc(100dvh-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
          className,
        )}
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">{title}</DialogTitle>
            <DialogDescription className="sr-only">{description ?? (typeof title === "string" ? title : "Form")}</DialogDescription>
          </header>

          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:min-h-0 md:gap-6 md:overflow-y-auto md:p-7 scrollbar-hide">
            {aside}
          </aside>

          <div
            className={cn(
              "flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:px-8 md:pt-6",
              fillBody ? "md:overflow-hidden md:pb-3" : "scrollbar-hide md:overflow-y-auto md:pb-2",
            )}
          >
            {children}
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
            {footerStart ? <div className="hidden min-w-0 flex-1 text-[13px] text-muted-foreground md:block">{footerStart}</div> : null}
            {footer ?? (
              <>
                <Button variant="outline" className={ERP_FORM_OUTLINE_BTN} onClick={() => onOpenChange(false)} disabled={busy}>
                  {cancelLabel}
                </Button>
                <Button
                  type={submitFormId ? "submit" : "button"}
                  form={submitFormId}
                  className={ERP_FORM_PRIMARY_BTN}
                  disabled={submitDisabled || busy}
                  onClick={submitFormId ? undefined : onSubmit}
                >
                  {submitIcon === undefined ? <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" /> : submitIcon}
                  {busy ? busyLabel : submitLabel}
                </Button>
              </>
            )}
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
