"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SlideToDelete } from "@/components/ui/slide-to-delete";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Optional body content rendered under the description, for example an impact summary. */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Optional middle button, for example Save draft. Runs `onSecondary`, then closes the dialog. */
  secondaryLabel?: string;
  onSecondary?: () => void | Promise<void>;
  confirmVariant?: "default" | "destructive" | "success";
  /** Destructive confirm as a slide-to-confirm control instead of a button. */
  slideToConfirm?: boolean;
  pending?: boolean;
  onConfirm: () => void | Promise<void>;
  contentClassName?: string;
  dir?: "ltr" | "rtl" | "auto";
  lang?: string;
  finalFocus?: boolean;
};

/**
 * Confirmation card. A centred card from `sm` up; on phones it rises as a bottom sheet with full-width buttons.
 * One look for every delete, discard and remove confirm: red-tinted header, pill buttons, same footer.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel = "OK",
  cancelLabel = "Cancel",
  secondaryLabel,
  onSecondary,
  confirmVariant = "default",
  slideToConfirm = false,
  pending = false,
  onConfirm,
  contentClassName,
  dir,
  lang,
  finalFocus,
}: Props) {
  async function handleConfirm() {
    await onConfirm();
    onOpenChange(false);
  }

  async function handleSecondary() {
    await onSecondary?.();
    onOpenChange(false);
  }

  const destructive = confirmVariant === "destructive";
  const success = confirmVariant === "success";
  const Icon = destructive ? AlertTriangle : Info;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          // Card (desktop): 440px, 24px radius, soft shadow, no default padding.
          "gap-0 overflow-hidden rounded-[24px] border bg-card p-0 text-foreground shadow-[0_24px_48px_-16px_rgba(20,20,19,0.22),0_2px_6px_rgba(20,20,19,0.06)] sm:max-w-[440px]",
          destructive ? "border-destructive/25" : success ? "border-[var(--color-forest)]/25" : "border-[#E6E4DD]",
          // Bottom sheet (phones): anchored to the bottom edge, rounded top corners, safe-area padding.
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-[28px] max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0",
          contentClassName,
        )}
        showCloseButton={!pending}
        closeButtonClassName="top-3.5 end-3.5 size-8 min-h-8 min-w-8 rounded-full text-muted-foreground hover:bg-muted"
        finalFocus={finalFocus}
        dir={dir}
        lang={lang}
      >
        <div aria-hidden className="mx-auto mt-2.5 hidden h-1 w-10 rounded-full bg-[#D9D6CE] max-sm:block" />
        <div
          className={cn(
            "flex items-center gap-3 px-5 py-4 pe-12 max-sm:px-5 max-sm:pt-3.5 max-sm:pb-3",
            destructive && "border-b border-destructive/12 bg-destructive/[0.035]",
            success && "border-b border-[var(--color-forest)]/15 bg-[var(--color-forest)]/[0.05]",
          )}
        >
          <div
            aria-hidden
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full",
              destructive
                ? "bg-destructive/12 text-destructive ring-1 ring-destructive/15"
                : success
                  ? "bg-[var(--color-forest)]/12 text-[var(--color-forest)] ring-1 ring-[var(--color-forest)]/15"
                  : "bg-muted text-foreground",
            )}
          >
            <Icon className="size-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[16px] leading-tight font-semibold tracking-[-0.01em] text-balance">{title}</DialogTitle>
            {description ? (
              <DialogDescription className="mt-0.5 text-[13px] leading-snug text-muted-foreground text-pretty">{description}</DialogDescription>
            ) : null}
          </div>
        </div>
        {children ? <div className="px-5 pt-3.5 max-sm:px-5">{children}</div> : null}
        {slideToConfirm && destructive ? (
          <div className="flex flex-col gap-2.5 px-5 pt-4 pb-5 max-sm:px-5 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <SlideToDelete label={confirmLabel} pending={pending} onConfirm={handleConfirm} />
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={pending}
              className="h-10 rounded-full px-4 max-sm:h-11"
            >
              {cancelLabel}
            </Button>
          </div>
        ) : (
        <div className="flex flex-col gap-2 px-5 pt-4 pb-5 sm:flex-row sm:justify-end max-sm:px-5 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
            className="h-10 rounded-full px-4 max-sm:h-11 max-sm:w-full"
          >
            {cancelLabel}
          </Button>
          {onSecondary && secondaryLabel ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleSecondary}
              disabled={pending}
              className="h-10 rounded-full px-4 max-sm:h-11 max-sm:w-full"
            >
              {secondaryLabel}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={destructive || success ? "default" : confirmVariant}
            onClick={handleConfirm}
            disabled={pending}
            className={cn(
              "h-10 rounded-full px-5 max-sm:h-11 max-sm:w-full",
              destructive && "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/40",
              success && "bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90 focus-visible:ring-[var(--color-forest)]/40",
            )}
          >
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
