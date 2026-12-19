"use client";

import { useState, useTransition } from "react";
import { Wallet } from "lucide-react";
import { toast } from "sonner";
import { saveSalesFeedSettings } from "@/actions/collections-sales-feed";
import { FEEDABLE_SALES_TYPES, type FeedableSalesType, type SalesFeedSettings } from "@/lib/collections/sales-feed";
import { cn } from "@/lib/utils";

export function CompanyCollectionsFeedCard({ initial, canEdit }: { initial: SalesFeedSettings; canEdit: boolean }) {
  const [saved, setSaved] = useState<FeedableSalesType[]>(initial.feedDocumentTypes);
  const [pending, startTransition] = useTransition();

  // Each toggle saves straight away, so there is no separate Save button to forget.
  const toggle = (type: FeedableSalesType) => {
    const next = saved.includes(type) ? saved.filter((item) => item !== type) : [...saved, type];
    const previous = saved;
    setSaved(next);
    startTransition(async () => {
      const result = await saveSalesFeedSettings({ feedDocumentTypes: next });
      if (result.ok && result.settings) {
        setSaved(result.settings.feedDocumentTypes);
        toast.success("Collections feed updated");
      } else {
        setSaved(previous);
        toast.error(result.message);
      }
    });
  };

  return (
    <section id="collections-feed" className="min-w-0 scroll-mt-6 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
      <div className="mb-2 flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60"><Wallet className="size-5" strokeWidth={1.6} /></span>
        <div className="min-w-0"><h2 className="text-base font-semibold leading-tight">Collections feed</h2><p className="mt-0.5 text-xs text-muted-foreground">Create receivables when you post</p></div>
      </div>
      <ul>
        {FEEDABLE_SALES_TYPES.map(({ type, label }) => {
          const on = saved.includes(type);
          return (
            <li key={type} className="flex min-h-14 items-center justify-between gap-4 border-t border-[var(--color-border-subtle)] py-3 first:border-t-0">
              <span id={`feed-${type}`} className="text-[15px] font-semibold">{label}</span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={`feed-${type}`}
                disabled={!canEdit || pending}
                onClick={() => toggle(type)}
                className={cn("relative inline-flex h-[30px] w-[52px] shrink-0 items-center rounded-full transition-colors motion-reduce:transition-none disabled:opacity-60", on ? "bg-[var(--color-forest)]" : "bg-muted-foreground/40")}
              >
                <span className={cn("inline-block size-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none", on ? "translate-x-[25px]" : "translate-x-[3px]")} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 rounded-2xl bg-[var(--color-field)] p-3.5 text-xs leading-relaxed text-muted-foreground">
        {canEdit ? "Applies to documents posted from now on. Missing email, phone or due date shows as Attention needed on the Collection Board." : "Only an admin with Collections settings access can change this."}
      </p>
    </section>
  );
}
