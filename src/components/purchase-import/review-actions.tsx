"use client";

import { ArrowRight, Check, Circle, Save } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ImportReviewActions({ dirty, savedAt, busy, operation, canSave, canConfirm, blockers, linkExisting, onSave, onConfirm }: {
  dirty: boolean; savedAt: string; busy: boolean; operation: string | null; canSave: boolean; canConfirm: boolean; blockers: number;
  linkExisting: boolean; onSave: () => void; onConfirm: () => void;
}) {
  const state = busy ? operation === "save" ? "Saving progress…" : operation === "confirm" ? linkExisting ? "Linking draft…" : "Creating draft…" : "Working…" : dirty ? "Unsaved changes" : savedAt ? "Progress saved" : "Not saved yet";
  const detail = blockers > 0 ? `${blockers} ${blockers === 1 ? "detail needs" : "details need"} review` : dirty || !savedAt ? "Save to continue later" : `Saved at ${new Date(savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" })}`;
  return <div className="purchase-import-actions sticky bottom-2 z-10 mt-5 rounded-[20px] border border-[var(--color-border-subtle)] bg-card/95 px-3 py-3 shadow-[0_4px_24px_rgb(0_0_0_/_6%)] backdrop-blur-md sm:px-4">
    <div className="purchase-import-action-layout">
      <div role="status" aria-live="polite" className="flex min-w-0 items-center gap-2.5">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", !dirty && savedAt && !busy ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-[var(--color-violet-soft)]/45 text-[var(--color-violet)]")} aria-hidden="true">
          {busy ? <Spinner className="size-4" /> : !dirty && savedAt ? <Check className="size-4" /> : <Circle className="size-3 fill-current" />}
        </span>
        <div className="min-w-0"><p className="text-xs font-medium sm:text-sm">{state}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{detail}</p></div>
      </div>
      <div className="purchase-import-action-buttons">
        <Button type="button" variant="outline" className="h-11 rounded-xl px-4" disabled={busy || !canSave || (!dirty && Boolean(savedAt))} onClick={onSave}>{busy && operation === "save" ? <Spinner className="hidden size-4  sm:block" /> : <Save className="hidden size-4 sm:block" />}Save progress</Button>
        <Button type="button" className="h-11 rounded-xl px-4" disabled={busy || !canConfirm || blockers > 0} onClick={onConfirm}>{linkExisting ? "Link draft" : "Create draft"}{busy && operation === "confirm" ? <Spinner className="hidden size-4  sm:block" /> : <ArrowRight className="hidden size-4 sm:block" />}</Button>
      </div>
    </div>
  </div>;
}
