"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, History, Loader2, Pencil, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { loadRecurringPlanHistory, retryRecurringRunFbr } from "@/actions/collections-recurring";
import { InvoiceActionCluster } from "@/components/collections/recurring/recurring-invoice-actions";
import { RecurringInvoiceViewer, type RecurringViewTarget } from "@/components/collections/recurring/recurring-invoice-viewer";
import { RecurringSendDialog, type RecurringSendTarget } from "@/components/collections/recurring/recurring-send-dialog";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatScheduleLabel } from "@/lib/collections/recurring/schedule";
import type { RecurringPlanHistoryData, RecurringPlanRow } from "@/lib/collections/recurring/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

function formatTimestamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function FbrBadge({ outcome, irn }: { outcome: string; irn: string | null }) {
  if (outcome === "fiscalized") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
        <ShieldCheck className="size-3" /> Fiscalized {irn ? `· ${irn}` : ""}
      </span>
    );
  }
  if (outcome === "failed") {
    return (
      <span className="inline-flex items-center rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold text-destructive">
        FBR failed
      </span>
    );
  }
  if (outcome === "pending_submission") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
        Pending submission
      </span>
    );
  }
  return <span className="text-[11px] text-muted-foreground">Not applicable</span>;
}

function PaymentBadge({ status, paid, total }: { status: string; paid: number; total: number }) {
  if (status === "paid") {
    return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Paid</span>;
  }
  if (status === "partial") {
    return (
      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
        Partial ({pkr(paid)} / {pkr(total)})
      </span>
    );
  }
  if (status === "draft") {
    return <span className="rounded-full bg-[var(--color-field)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Draft</span>;
  }
  if (status === "disputed" || status === "written_off") {
    return <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">{status.replace("_", " ")}</span>;
  }
  return <span className="rounded-full bg-[var(--color-violet-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-solid)]">Pending</span>;
}

export function RecurringPlanHistoryDrawer({
  planRow,
  open,
  onOpenChange,
  canManage,
  onEdit,
  onUpdated,
}: {
  planRow: RecurringPlanRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  onEdit: (plan: RecurringPlanRow) => void;
  onUpdated: () => void;
}) {
  const [tab, setTab] = useState<"invoices" | "audit">("invoices");
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<RecurringPlanHistoryData | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [sendTarget, setSendTarget] = useState<RecurringSendTarget | null>(null);
  const [viewTarget, setViewTarget] = useState<RecurringViewTarget | null>(null);

  async function refreshHistory(planId: string, isCancelled?: () => boolean) {
    setLoading(true);
    try {
      const data = await loadRecurringPlanHistory(planId);
      if (!isCancelled?.()) setHistory(data);
    } catch (err) {
      if (!isCancelled?.()) {
        toast.error(err instanceof Error ? err.message : "Could not load plan history.");
      }
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  }

  const planId = planRow?.id ?? null;
  useEffect(() => {
    if (!open || !planId) return;
    let cancelled = false;
    setTab("invoices");
    void refreshHistory(planId, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [open, planId]);

  async function handleRetry(runId: string) {
    setRetryingId(runId);
    try {
      const res = await retryRecurringRunFbr(runId);
      if (res.ok) {
        toast.success(res.message);
        onUpdated();
      } else {
        toast.error(res.message);
      }
      if (planRow) await refreshHistory(planRow.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not retry FBR submission.");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-[var(--color-border-subtle)] px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pe-8">
            <div className="flex min-w-0 items-center gap-3">
              {planRow ? <PartyAvatar name={planRow.partyName} phone={planRow.customerPhone} /> : null}
              <div className="min-w-0">
                <SheetTitle className="truncate">{planRow?.partyName ?? "Plan history"}</SheetTitle>
                <SheetDescription className="mt-1">
                  {planRow
                    ? `${planRow.serviceSummary} · ${pkr(planRow.monthlyAmount)}/mo · ${formatScheduleLabel(planRow.billingDay, planRow.isLastDayOfMonth)}`
                    : ""}
                </SheetDescription>
              </div>
            </div>
            {planRow && canManage ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-xl text-xs"
                onClick={() => {
                  onOpenChange(false);
                  onEdit(planRow);
                }}
              >
                <Pencil className="me-1.5 size-3.5" /> Edit plan
              </Button>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-[var(--color-field)] p-1">
            <button
              type="button"
              onClick={() => setTab("invoices")}
              className={cn(
                "min-h-9 rounded-lg text-xs font-semibold transition-all",
                tab === "invoices" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              Generated Invoices ({history?.runs.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab("audit")}
              className={cn(
                "min-h-9 rounded-lg text-xs font-semibold transition-all",
                tab === "audit" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              Audit Log ({history?.auditEvents.length ?? 0})
            </button>
          </div>
        </SheetHeader>

        <div className="scrollbar-hide flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex items-center justify-center py-14 text-xs text-muted-foreground">
              <Loader2 className="me-2 size-4 animate-spin" /> Loading plan history...
            </div>
          ) : tab === "invoices" ? (
            history?.runs.length ? (
              <div className="space-y-3">
                {history.runs.map((run) => (
                  <div
                    key={run.id}
                    className="space-y-2.5 rounded-2xl border border-[var(--color-border-subtle)] bg-card p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{run.periodLabel}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Triggered {formatTimestamp(run.triggeredAt)} by {run.triggeredByName || "System"}
                        </p>
                      </div>
                      <p className="text-sm font-semibold tabular-nums">{pkr(run.amount)}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {run.invoiceMode === "sale_invoice" ? (
                        <FbrBadge outcome={run.fbrOutcome} irn={run.liveFbrIrn} />
                      ) : null}
                      <PaymentBadge status={run.paymentStatus} paid={run.amountPaid} total={run.amount} />
                      {run.emailOutcome !== "not_applicable" ? (
                        <span className="rounded-full bg-[var(--color-field)] px-2 py-0.5 text-[11px] text-muted-foreground">
                          Email: {run.emailOutcome}
                        </span>
                      ) : null}
                      {run.whatsappOutcome !== "not_applicable" ? (
                        <span className="rounded-full bg-[var(--color-field)] px-2 py-0.5 text-[11px] text-muted-foreground">
                          WhatsApp: {run.whatsappOutcome}
                        </span>
                      ) : null}
                    </div>

                    {run.fbrMessage && (run.fbrOutcome === "pending_submission" || run.fbrOutcome === "failed") ? (
                      <p
                        className={cn(
                          "rounded-xl px-3 py-1.5 text-[11px]",
                          run.fbrOutcome === "failed"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-amber-500/10 text-amber-800 dark:text-amber-200",
                        )}
                      >
                        {run.fbrMessage}
                      </p>
                    ) : null}

                    {run.errorMessage ? (
                      <p className="rounded-xl bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">
                        {run.errorMessage}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {planRow ? (
                          <InvoiceActionCluster
                            run={run}
                            plan={history.plan}
                            canSend={history.canGenerate}
                            onView={() => setViewTarget({ run, partyName: planRow.partyName })}
                            onSend={(channel) =>
                              setSendTarget({
                                run,
                                channel,
                                partyName: planRow.partyName,
                                email: planRow.customerEmail,
                                emails: planRow.customerEmails,
                                phone: planRow.customerPhone,
                              })
                            }
                          />
                        ) : null}
                        {run.documentId && run.documentNo ? (
                          <Link
                            href={`/docs/sale_invoice/${encodeURIComponent(run.documentNo)}`}
                            className="inline-flex items-center gap-1 font-medium text-[var(--color-forest)] hover:underline"
                          >
                            Invoice {run.documentNo} <ExternalLink className="size-3" />
                          </Link>
                        ) : null}
                        {run.receivableId ? (
                          <Link
                            href={`/collections/receivables?receivableId=${encodeURIComponent(run.receivableId)}`}
                            className="inline-flex items-center gap-1 font-medium text-[var(--color-forest)] hover:underline"
                          >
                            {run.receivableReferenceNo || "Receivable"} <ExternalLink className="size-3" />
                          </Link>
                        ) : null}
                      </div>

                      {history.canGenerate &&
                      run.invoiceMode === "sale_invoice" &&
                      run.documentId &&
                      (run.fbrOutcome === "pending_submission" || run.fbrOutcome === "failed") &&
                      run.liveFbrStatus !== "fiscalized" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={retryingId === run.id || !history.canFiscalizeDirect}
                          onClick={() => handleRetry(run.id)}
                          className="h-8 rounded-lg text-[11px]"
                        >
                          {retryingId === run.id ? (
                            <Loader2 className="me-1 size-3 animate-spin" />
                          ) : (
                            <RefreshCw className="me-1 size-3" />
                          )}
                          Retry FBR
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-muted-foreground">
                No invoices have been generated for this plan yet.
              </div>
            )
          ) : history?.auditEvents.length ? (
            <div className="space-y-2.5">
              {history.auditEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="flex items-start gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-card p-3 text-xs"
                >
                  <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">{evt.summary}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {evt.actorName} · {formatTimestamp(evt.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-muted-foreground">No audit events recorded yet.</div>
          )}
        </div>
      </SheetContent>
      <RecurringInvoiceViewer target={viewTarget} onClose={() => setViewTarget(null)} />
      <RecurringSendDialog
        target={sendTarget}
        onClose={() => setSendTarget(null)}
        onSent={() => {
          if (planRow) void refreshHistory(planRow.id);
          onUpdated();
        }}
      />
    </Sheet>
  );
}
