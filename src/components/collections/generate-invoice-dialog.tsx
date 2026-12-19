"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, Circle, FileText, LoaderCircle, X } from "lucide-react";
import { generateCollectionInvoices, type TemplateOption } from "@/actions/collections-invoices";
import { PartyAvatar } from "./party-avatar";
import { templatesWarm } from "./board-dialog-prefetch";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { pkr } from "@/lib/format";
import { ERP_FOREST_ACTION_BTN, RECEIVABLE_WORKSPACE_ACTION_BTN } from "./receivable-row-actions";
import { systemTemplateById } from "@/lib/collections/templates";

const STANDARD_TEMPLATE: TemplateOption = { ...systemTemplateById("standard"), system: true, isDefault: true, isActive: true };
type GenerationStatus = "pending" | "processing" | "done" | "failed";
type GenerationItem = { id: string; referenceNo: string; partyName: string; status: GenerationStatus; error?: string };
/** Rows shown before the "+ N more" toggle in the selected-receivables list. */
const SELECTION_PREVIEW_COUNT = 5;

/** Choose an invoice structure (template) and generate PDFs for the selection. */
export function GenerateInvoiceDialog({
  open,
  onOpenChange,
  receivableIds,
  onDone,
  variant = "default",
  selection,
  preferredTemplateId,
}: {
  /** Layout set for the selected bill's type; used instead of the company default when it is available. */
  preferredTemplateId?: string;
  variant?: "default" | "workspace";
  selection?: { id: string; referenceNo: string; partyName: string; outstanding: number; phone?: string | null }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receivableIds: string[];
  onDone?: (invoiceIds: string[]) => void;
}) {
  const workspace = variant === "workspace";
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [consolidated, setConsolidated] = useState(false);
  const [listExpanded, setListExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [generationItems, setGenerationItems] = useState<GenerationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const requestLock = useRef(false);

  useEffect(() => {
    if (!open) return;
    if (!requestLock.current) setGenerationItems([]);
    let cancelled = false;
    setConsolidated(false);
    setListExpanded(false);

    const warmed = templatesWarm.peek()?.filter((t) => t.isActive);
    if (warmed) {
      setTemplates(warmed);
      const def = warmed.find((t) => t.id === preferredTemplateId) ?? warmed.find((t) => t.isDefault);
      setTemplateId(def?.id ?? warmed[0]?.id ?? "");
      setLoading(false);
      return;
    }

    setLoading(true);
    setTemplates([]);
    setTemplateId("");
    templatesWarm.get()
      .then((rows) => {
        if (cancelled) return;
        const active = rows.filter((t) => t.isActive);
        setTemplates(active);
        const def = active.find((t) => t.id === preferredTemplateId) ?? active.find((t) => t.isDefault);
        setTemplateId(def?.id ?? active[0]?.id ?? "");
      })
      .catch(() => {
        // Generation access does not imply permission to browse the Templates page.
        if (!cancelled) { setTemplates([STANDARD_TEMPLATE]); setTemplateId("standard"); }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open]);

  const selected = templates.find((t) => t.id === templateId);

  async function handleGenerate() {
    if (requestLock.current || !templateId || loading) return;
    requestLock.current = true;
    setPending(true);
    const items: GenerationItem[] = receivableIds.map((id, index) => ({
      id,
      referenceNo: selection?.find((row) => row.id === id)?.referenceNo ?? id.slice(0, 8),
      partyName: selection?.find((row) => row.id === id)?.partyName ?? `Receivable ${index + 1}`,
      status: "pending",
    }));
    setGenerationItems(items);

    const groups = consolidated
      ? [...items.reduce((map, item) => map.set(item.partyName, [...(map.get(item.partyName) ?? []), item]), new Map<string, GenerationItem[]>()).values()]
      : items.map((item) => [item]);
    const invoiceIds: string[] = [];
    let failedItemCount = 0;
    let groupIndex = 0;
    const worker = async () => {
      while (groupIndex < groups.length) {
        const current = groups[groupIndex++];
        if (!current) continue;
        const ids = current.map((item) => item.id);
        setGenerationItems((previous) => previous.map((item) => ids.includes(item.id) ? { ...item, status: "processing" } : item));
        try {
          const res = await generateCollectionInvoices({ receivableIds: ids, templateId, consolidated });
          if (res.ok) invoiceIds.push(...res.invoiceIds);
          else failedItemCount += ids.length;
          setGenerationItems((previous) => previous.map((item) => ids.includes(item.id)
            ? { ...item, status: res.ok ? "done" : "failed", error: res.ok ? undefined : res.message }
            : item));
        } catch (error) {
          failedItemCount += ids.length;
          const message = error instanceof Error ? error.message : "Could not generate this invoice.";
          setGenerationItems((previous) => previous.map((item) => ids.includes(item.id) ? { ...item, status: "failed", error: message } : item));
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(4, groups.length) }, () => worker()));
      const failed = failedItemCount;
      if (invoiceIds.length) {
        toast.success(`${invoiceIds.length} invoice${invoiceIds.length === 1 ? "" : "s"} generated${failed ? `; ${failed} need attention` : ""}.`);
        onOpenChange(false);
        onDone?.(invoiceIds);
      } else {
        toast.error("No invoices were generated. Review the failed rows and try again.");
      }
    } finally {
      requestLock.current = false;
      setPending(false);
    }
  }

  const doneCount = generationItems.filter((item) => item.status === "done").length;
  const leftCount = generationItems.filter((item) => item.status === "pending" || item.status === "processing").length;
  const failedCount = generationItems.filter((item) => item.status === "failed").length;
  const activeGeneration = pending || generationItems.some((item) => item.status !== "pending");
  const selectedTotal = selection?.reduce((sum, row) => sum + row.outstanding, 0) ?? 0;

  const first = selection?.[0];
  const partyNames = [...new Set((selection ?? []).map((row) => row.partyName))];
  const headline = partyNames.length === 1 ? partyNames[0]! : partyNames.length > 1 ? `${partyNames.length} customers` : `${receivableIds.length} receivable${receivableIds.length === 1 ? "" : "s"}`;
  const subline = receivableIds.length === 1 ? (first?.referenceNo ?? "1 receivable") : `${receivableIds.length} receivables`;
  const totalItems = generationItems.length || receivableIds.length;
  const progressPct = totalItems ? Math.round(((doneCount + failedCount) / totalItems) * 100) : 0;
  const visibleRows = listExpanded ? (selection ?? []) : (selection ?? []).slice(0, SELECTION_PREVIEW_COUNT);
  const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
  const CHOICE_ON = "border-[var(--color-forest)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] shadow-[inset_0_0_0_1px_var(--color-forest)]";
  const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="ltr"
        lang="en"
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">Generate invoice</DialogTitle>
            <DialogDescription className="sr-only">Choose an invoice structure and generate the PDF.</DialogDescription>
          </header>

          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
            <div className="flex items-center gap-3">
              {partyNames.length === 1 ? (
                <PartyAvatar name={partyNames[0]!} phone={first?.phone} className="size-12 shrink-0" />
              ) : (
                <div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]"><FileText className="size-5" strokeWidth={2} /></div>
              )}
              <div className="min-w-0">
                <p className="break-words text-base font-semibold leading-tight">{headline}</p>
                <p className="mt-0.5 text-[13px] tabular-nums text-white/80">{subline}</p>
              </div>
            </div>

            {selection?.length ? (
              <div className="rounded-2xl bg-white/10 px-4 py-3.5">
                <p className="text-[13px] text-white/80">Outstanding</p>
                <p className="mt-1 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{pkr(selectedTotal)}</p>
              </div>
            ) : null}

            <div className="flex flex-col gap-3 md:mt-auto">
              {activeGeneration ? (
                <>
                  <div role="progressbar" aria-label="Invoice generation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct} className="h-2.5 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-[var(--color-lime-strong)] transition-[width] duration-200" style={{ width: `${progressPct}%` }} />
                  </div>
                  <p role="status" className="text-[13.5px] leading-snug">
                    {doneCount} done · {leftCount} left{failedCount ? ` · ${failedCount} failed` : ""}
                  </p>
                </>
              ) : selected ? (
                <div className="border-t border-white/20 pt-3">
                  <p className="text-[13px] text-white/80">Structure</p>
                  <p className="mt-0.5 text-sm font-semibold">{selected.name}</p>
                </div>
              ) : null}
            </div>
          </aside>

          <div className="scrollbar-hide flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-2 md:pt-6">
            {receivableIds.length > 1 ? (
              <div role="group" aria-labelledby="generate-grouping">
                <span id="generate-grouping" className={LABEL}>Grouping</span>
                <div role="radiogroup" aria-label="Invoice grouping" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    { value: false, title: "One per receivable", hint: "Each row gets its own PDF." },
                    { value: true, title: "One per company", hint: "Rows are grouped by party into one PDF." },
                  ].map((option) => {
                    const on = consolidated === option.value;
                    return (
                      <button
                        key={option.title}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={pending}
                        onClick={() => setConsolidated(option.value)}
                        className={cn("min-h-[64px] cursor-pointer rounded-2xl border px-4 py-3 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-60", FOCUS_RING, on ? CHOICE_ON : "border-border bg-card hover:bg-[var(--color-field)]")}
                      >
                        <span className="block text-[14.5px] font-semibold">{option.title}</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div role="radiogroup" aria-labelledby="generate-structure">
              <span id="generate-structure" className={LABEL}>Invoice structure</span>
              {loading ? (
                <div role="status" aria-label="Loading invoice structures" className="space-y-2">
                  {[0, 1, 2].map((i) => <div key={i} className="h-[60px] animate-pulse rounded-2xl bg-[var(--color-field)]" />)}
                </div>
              ) : (
                <div className="overflow-hidden rounded-[14px] border border-border">
                  {templates.map((t, index) => {
                    const active = t.id === templateId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={pending}
                        onClick={() => setTemplateId(t.id)}
                        className={cn(
                          "flex min-h-[60px] w-full cursor-pointer items-center gap-3.5 px-4 py-3 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                          FOCUS_RING,
                          index > 0 && "border-t border-border",
                          active ? "bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))]" : "bg-card hover:bg-[var(--color-field)]",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold leading-tight">{t.system ? t.name : `${t.name} (custom)`}</span>
                            {t.isDefault ? <span className="shrink-0 rounded-full bg-[color-mix(in_oklab,var(--color-forest)_12%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-forest)] dark:bg-white/15 dark:text-[var(--color-lime)]">Default</span> : null}
                          </span>
                          {t.description ? <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{t.description}</span> : null}
                        </span>
                        <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", active ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "border-[#8c938c]")}>
                          {active ? <Check className="size-3" strokeWidth={3} /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selection && selection.length > 1 ? (
              <div>
                <span className={LABEL}>Receivables</span>
                <ul className="space-y-1 text-sm">
                  {visibleRows.map((row) => {
                    const item = generationItems.find((entry) => entry.id === row.id);
                    return (
                      <li key={row.id} className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-[var(--color-field)] px-3 py-2.5", item?.status === "done" && "bg-emerald-500/10 font-semibold text-emerald-800 dark:text-emerald-200", item?.status === "processing" && "bg-primary/10 font-semibold", item?.status === "failed" && "bg-destructive/10 font-semibold text-destructive")} title={item?.error}>
                        <span className="flex min-w-0 items-center gap-2 break-words">
                          {item?.status === "done" ? <CheckCircle2 className="size-4 shrink-0" /> : item?.status === "processing" ? <LoaderCircle className="size-4 shrink-0 animate-spin" /> : item?.status === "failed" ? <X className="size-4 shrink-0" /> : activeGeneration ? <Circle className="size-4 shrink-0 text-muted-foreground" /> : null}
                          {row.partyName}
                        </span>
                        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{row.referenceNo} · {pkr(row.outstanding)}</span>
                      </li>
                    );
                  })}
                </ul>
                {selection.length > SELECTION_PREVIEW_COUNT ? (
                  <button type="button" onClick={() => setListExpanded((value) => !value)} aria-expanded={listExpanded} className="mt-1 inline-flex min-h-11 items-center rounded-lg px-1 text-[13px] font-semibold text-[var(--color-forest)] hover:underline dark:text-[var(--color-lime)]">
                    {listExpanded ? "Show less" : `+ ${selection.length - SELECTION_PREVIEW_COUNT} more`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
            <Button variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" onClick={() => onOpenChange(false)}>
              {pending ? "Continue in background" : "Cancel"}
            </Button>
            <Button className={cn(workspace ? RECEIVABLE_WORKSPACE_ACTION_BTN : ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")} onClick={handleGenerate} disabled={pending || loading || !templateId}>
              {pending ? "Generating…" : receivableIds.length > 1 ? `Generate ${receivableIds.length} invoices` : "Generate"}
            </Button>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
    {!open && activeGeneration ? <aside aria-live="polite" className="fixed bottom-4 end-4 z-40 flex max-h-[min(72dvh,38rem)] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3"><div><p className="text-sm font-semibold">Invoice generation</p><p className="text-xs text-muted-foreground">{pending ? "Working in the background" : "Generation finished"}</p></div><Button variant="ghost" size="icon-sm" aria-label="Dismiss generation progress" onClick={() => setGenerationItems([])}><X className="size-4" /></Button></div>
      <div className="grid grid-cols-2 gap-2 p-3"><div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2"><p className="text-[10px] font-medium uppercase tracking-wide text-emerald-800 dark:text-emerald-200">Done</p><p className="text-xl font-bold tabular-nums text-emerald-800 dark:text-emerald-200">{doneCount}</p></div><div className="rounded-xl border border-border bg-muted/50 px-3 py-2"><p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Left</p><p className="text-xl font-bold tabular-nums">{leftCount}</p></div>{failedCount ? <p className="col-span-2 text-xs font-semibold text-destructive">{failedCount} failed</p> : null}</div>
      <ul className="min-h-0 space-y-1 overflow-y-auto px-3 pb-3">{generationItems.map((item) => <li key={item.id} title={item.error} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", item.status === "done" && "bg-emerald-500/10 font-semibold text-emerald-800 dark:text-emerald-200", item.status === "processing" && "bg-primary/10 font-semibold", item.status === "failed" && "bg-destructive/10 font-semibold text-destructive")}>
        {item.status === "done" ? <CheckCircle2 className="size-4 shrink-0" /> : item.status === "processing" ? <LoaderCircle className="size-4 shrink-0 animate-spin" /> : item.status === "failed" ? <X className="size-4 shrink-0" /> : <Circle className="size-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1 truncate">{item.partyName}</span><span className="shrink-0 text-[10px] opacity-75">{item.referenceNo}</span>
      </li>)}</ul>
    </aside> : null}
    </>
  );
}
