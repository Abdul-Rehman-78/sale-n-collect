"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { generateRecurringInvoicesBatch, retryRecurringRunFbr } from "@/actions/collections-recurring";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { effectiveInvoiceBreakdown } from "@/lib/collections/recurring/schedule";
import type { GenerateRecurringResult, RecurringPlanRow } from "@/lib/collections/recurring/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NotOnWhatsAppBadge } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { useNotOnWhatsApp } from "@/components/whatsapp/use-not-on-whatsapp";

export function RecurringBulkRunDialog({
  open,
  onOpenChange,
  plans,
  billingMonth,
  periodLabel,
  onFinished,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plans: RecurringPlanRow[];
  billingMonth: string;
  periodLabel: string;
  onFinished: () => void;
}) {
  const CHUNK_SIZE = 4;
  const notOnWhatsApp = useNotOnWhatsApp(open);

  const [batchPlans, setBatchPlans] = useState<RecurringPlanRow[]>(plans);
  const [stage, setStage] = useState<"confirm" | "running" | "done">("confirm");
  const [results, setResults] = useState<GenerateRecurringResult[]>([]);
  const [activeChunkPlans, setActiveChunkPlans] = useState<RecurringPlanRow[]>([]);
  const [retryingRunId, setRetryingRunId] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setBatchPlans(plans);
      setStage("confirm");
      setResults([]);
      setActiveChunkPlans([]);
      setRetryingRunId(null);
    }
    wasOpenRef.current = open;
  }, [open, plans]);

  const planById = useMemo(
    () => new Map(batchPlans.map((p) => [p.id, p])),
    [batchPlans],
  );

  const totals = useMemo(() => {
    let totalAmount = 0;
    let draftCount = 0;
    let postCount = 0;
    let fbrCount = 0;
    let emailCount = 0;
    let waCount = 0;
    for (const p of batchPlans) {
      totalAmount += effectiveInvoiceBreakdown(p).total;
      if (p.invoiceMode === "sale_invoice" && p.postingBehavior === "draft") draftCount += 1;
      else postCount += 1;
      if (p.invoiceMode === "sale_invoice" && p.postingBehavior === "post" && p.submitToFbr) fbrCount += 1;
      if ((p.invoiceMode === "collection_receivable" || p.postingBehavior === "post") && p.sendEmailOnPost) emailCount += 1;
      if ((p.invoiceMode === "collection_receivable" || p.postingBehavior === "post") && p.sendWhatsAppOnPost) waCount += 1;
    }
    return { totalAmount, draftCount, postCount, fbrCount, emailCount, waCount };
  }, [batchPlans]);

  async function runBatch() {
    setStage("running");
    const collected: GenerateRecurringResult[] = [];
    setResults([]);
    for (let start = 0; start < batchPlans.length; start += CHUNK_SIZE) {
      const chunk = batchPlans.slice(start, start + CHUNK_SIZE);
      const isLastChunk = start + chunk.length >= batchPlans.length;
      setActiveChunkPlans(chunk);
      try {
        const chunkResults = await generateRecurringInvoicesBatch({
          items: chunk.map((plan) => ({
            planId: plan.id,
            billingMonth: plan.dueMonth || billingMonth,
          })),
          revalidate: isLastChunk,
        });
        collected.push(...chunkResults);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unexpected error generating invoice.";
        collected.push(
          ...chunk.map((plan) => ({
            ok: false,
            planId: plan.id,
            partyName: plan.partyName,
            status: "failed" as const,
            message: msg,
          })),
        );
      }
      setResults([...collected]);
    }
    setActiveChunkPlans([]);
    setStage("done");
    const generated = collected.filter((r) => r.status === "generated").length;
    const issues = collected.filter(
      (r) =>
        r.status === "failed" ||
        r.status === "skipped" ||
        r.fbrOutcome === "pending_submission" ||
        r.fbrOutcome === "failed",
    ).length;
    if (issues > 0) {
      toast.warning(`${generated} invoice(s) generated; ${issues} item(s) need attention.`);
    } else if (generated > 0) {
      toast.success(`Generated ${generated} recurring invoice(s) for ${periodLabel}.`);
    }
  }

  async function handleRetryFbr(runId: string) {
    setRetryingRunId(runId);
    try {
      const res = await retryRecurringRunFbr(runId);
      setResults((prev) =>
        prev.map((row) =>
          row.runId === runId
            ? {
                ...row,
                fbrOutcome: res.fbrOutcome,
                fbrMessage: res.message,
                message: res.ok ? res.message : row.message,
              }
            : row,
        ),
      );
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "FBR retry failed.");
    } finally {
      setRetryingRunId(null);
    }
  }

  const outcomeSummary = useMemo(() => {
    let completed = 0;
    let flagged = 0;
    let failed = 0;
    for (const r of results) {
      if (r.status === "failed") {
        failed += 1;
      } else if (
        r.status === "skipped" ||
        r.status === "duplicate" ||
        r.fbrOutcome === "pending_submission" ||
        r.fbrOutcome === "failed" ||
        r.emailOutcome === "failed" ||
        r.whatsappOutcome === "failed"
      ) {
        flagged += 1;
      } else if (r.status === "generated") {
        completed += 1;
      }
    }
    return { completed, flagged, failed };
  }, [results]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (stage === "running") return;
        if (!next && stage === "done") onFinished();
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-[var(--color-border-subtle)] px-5 py-4">
          <DialogTitle>
            {stage === "confirm"
              ? `Generate Invoices · ${periodLabel}`
              : stage === "running"
                ? results.length > 0
                  ? `Generated ${results.length} of ${batchPlans.length}...`
                  : `Generating ${batchPlans.length} invoice(s)...`
                : `Summary · ${periodLabel}`}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {stage === "confirm"
              ? "Confirm recurring invoice generation."
              : stage === "running"
                ? "Processing batch..."
                : "Recurring invoice generation summary."}
          </DialogDescription>
        </DialogHeader>

        <div className="scrollbar-hide flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {stage === "confirm" ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-[var(--color-field)] p-3">
                  <p className="text-[11px] text-muted-foreground">Selected plans</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{batchPlans.length}</p>
                </div>
                <div className="rounded-2xl bg-[var(--color-lime)] p-3 text-[var(--color-ink-solid)]">
                  <p className="text-[11px] opacity-80">Total value</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{pkr(totals.totalAmount)}</p>
                </div>
                <div className="rounded-2xl bg-[var(--color-field)] p-3">
                  <p className="text-[11px] text-muted-foreground">Draft / Post</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {totals.draftCount} draft · {totals.postCount} post
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--color-field)] p-3">
                  <p className="text-[11px] text-muted-foreground">FBR / Notify</p>
                  <p className="mt-1 text-xs font-medium tabular-nums">
                    {totals.fbrCount} FBR · {totals.emailCount} Email · {totals.waCount} WA
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[var(--color-border-subtle)] rounded-2xl border border-[var(--color-border-subtle)]">
                {batchPlans.map((p) => {
                  const breakdown = effectiveInvoiceBreakdown(p);
                  return (
                  <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <div className="flex min-w-0 items-center gap-3">
                      <PartyAvatar name={p.partyName} phone={p.customerPhone} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{p.partyName}</p>
                        <p className="truncate text-muted-foreground">{p.serviceSummary}</p>
                        {p.sendWhatsAppOnPost && notOnWhatsApp(p.customerPhone) ? <NotOnWhatsAppBadge compact className="mt-1" /> : null}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold tabular-nums">{pkr(breakdown.total)}</p>
                      {breakdown.previous > 0 ? (
                        <p className="text-[11px] tabular-nums text-muted-foreground">
                          {pkr(breakdown.monthly)} + {pkr(breakdown.previous)} prev
                        </p>
                      ) : null}
                      <p className="text-[11px] text-muted-foreground">
                        {p.invoiceMode === "sale_invoice"
                          ? p.postingBehavior === "post"
                            ? p.submitToFbr
                              ? "Post + FBR"
                              : "Post"
                            : "Draft"
                          : "Collections"}
                      </p>
                    </div>
                  </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {stage === "done" ? (
                <div className="grid grid-cols-3 gap-3">
                  <div
                    className={cn(
                      "rounded-2xl p-3",
                      outcomeSummary.completed > 0
                        ? "bg-[var(--color-lime)] text-[var(--color-ink-solid)]"
                        : "bg-[var(--color-field)]",
                    )}
                  >
                    <p className="text-[11px] opacity-80">Completed</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{outcomeSummary.completed}</p>
                  </div>
                  <div
                    className={cn(
                      "rounded-2xl p-3",
                      outcomeSummary.flagged > 0
                        ? "bg-amber-500/12 text-amber-800 dark:text-amber-200"
                        : "bg-[var(--color-field)]",
                    )}
                  >
                    <p className="text-[11px] opacity-80">Flagged</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{outcomeSummary.flagged}</p>
                  </div>
                  <div
                    className={cn(
                      "rounded-2xl p-3",
                      outcomeSummary.failed > 0
                        ? "bg-destructive/10 text-destructive"
                        : "bg-[var(--color-field)]",
                    )}
                  >
                    <p className="text-[11px] opacity-80">Failed</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{outcomeSummary.failed}</p>
                  </div>
                </div>
              ) : null}

              <div className="divide-y divide-[var(--color-border-subtle)] rounded-2xl border border-[var(--color-border-subtle)]">
                {results.map((r, idx) => {
                  const plan = planById.get(r.planId);
                  return (
                    <div key={r.runId ?? `${r.planId}-${idx}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div className="flex min-w-0 items-start gap-3">
                        <PartyAvatar name={r.partyName} phone={plan?.customerPhone} className="mt-0.5" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {r.status === "generated" &&
                            r.fbrOutcome !== "pending_submission" &&
                            r.fbrOutcome !== "failed" &&
                            r.emailOutcome !== "failed" &&
                            r.whatsappOutcome !== "failed" ? (
                              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                            ) : r.status === "failed" ? (
                              <XCircle className="size-3.5 shrink-0 text-destructive" />
                            ) : (
                              <AlertTriangle className="size-3.5 shrink-0 text-amber-600" />
                            )}
                            <p className="truncate font-semibold text-foreground">{r.partyName}</p>
                          </div>
                          <p className="mt-0.5 text-muted-foreground">{r.message}</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {r.fbrOutcome === "pending_submission" ? (
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                FBR: Pending submission
                              </span>
                            ) : r.fbrOutcome === "failed" ? (
                              <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                                FBR: Failed
                              </span>
                            ) : r.fbrOutcome === "fiscalized" ? (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                FBR Fiscalized
                              </span>
                            ) : null}
                            {r.emailOutcome && r.emailOutcome !== "not_applicable" ? (
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-medium",
                                  r.emailOutcome === "sent"
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "bg-destructive/10 text-destructive",
                                )}
                              >
                                Email: {r.emailOutcome}
                              </span>
                            ) : null}
                            {r.whatsappOutcome && r.whatsappOutcome !== "not_applicable" ? (
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-medium",
                                  r.whatsappOutcome === "sent"
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "bg-destructive/10 text-destructive",
                                )}
                              >
                                WhatsApp: {r.whatsappOutcome}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {(r.fbrOutcome === "pending_submission" || r.fbrOutcome === "failed") && r.runId ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={retryingRunId === r.runId}
                            onClick={() => handleRetryFbr(r.runId!)}
                            className="h-8 rounded-lg text-[11px]"
                          >
                            {retryingRunId === r.runId ? (
                              <Loader2 className="me-1 size-3 animate-spin" />
                            ) : (
                              <RefreshCw className="me-1 size-3" />
                            )}
                            Retry FBR
                          </Button>
                        ) : null}
                        {r.documentId && r.documentNo ? (
                          <Link
                            href={`/docs/sale_invoice/${encodeURIComponent(r.documentNo)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--color-field)]"
                          >
                            {r.documentNo} <ExternalLink className="size-3" />
                          </Link>
                        ) : r.receivableId ? (
                          <Link
                            href={`/collections/receivables?receivableId=${encodeURIComponent(r.receivableId)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--color-field)]"
                          >
                            {r.documentNo || "Receivable"} <ExternalLink className="size-3" />
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {stage === "running"
                  ? activeChunkPlans.map((activePlan) => (
                      <div key={activePlan.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div className="flex min-w-0 items-center gap-3">
                          <PartyAvatar name={activePlan.partyName} phone={activePlan.customerPhone} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{activePlan.partyName}</p>
                            <p className="truncate text-muted-foreground">Generating invoice...</p>
                          </div>
                        </div>
                        <Loader2 className="size-4 shrink-0 animate-spin text-[var(--color-forest)]" />
                      </div>
                    ))
                  : null}
              </div>
            </>
          )}
        </div>

        <DialogFooter className="mx-0 mb-0 shrink-0 rounded-none border-t border-[var(--color-border-subtle)] bg-muted/30 px-5 py-3.5">
          {stage === "confirm" ? (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={batchPlans.length === 0}
                onClick={runBatch}
                className="bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90"
              >
                Generate &amp; Send ({batchPlans.length})
              </Button>
            </>
          ) : stage === "running" ? (
            <Button type="button" disabled>
              <Loader2 className="me-2 size-4 animate-spin" /> Processing...
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                onFinished();
                onOpenChange(false);
              }}
              className="bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90"
            >
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
