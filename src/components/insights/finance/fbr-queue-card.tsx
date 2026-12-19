"use client";

import { useGlobalLoading } from "@/components/loading/loading-provider";

import { AppLink as Link } from "@/components/loading/app-link";
import { useState } from "react";
import { CheckCircle2, ChevronDown, RotateCcw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { retryFbr } from "@/actions/documents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FbrQueue, FbrQueueInvoiceRow } from "@/lib/insights/finance/types";
import { cn } from "@/lib/utils";

const FAILED_LIST = "/docs/sale_invoice?fbr=failed&status=posted";
const AWAITING_LIST = "/docs/sale_invoice?fbr=pending&status=posted";

type Feedback = { ok: boolean; text: string };

type Props = {
  queue: FbrQueue | null | undefined;
  awaiting: number;
  canRetry: boolean;
  /** Called after a retry so the Insights numbers and queue refresh. */
  onRetried: () => void;
};

function shortDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function invoiceCountLabel(n: number) {
  return n === 1 ? "1 invoice" : `${n} invoices`;
}

function resultStatus(result: unknown): { status: string; message: string } {
  if (result && typeof result === "object") {
    const status = "status" in result ? String(result.status) : "";
    const message = "message" in result && typeof result.message === "string" ? result.message : "";
    return { status, message };
  }
  return { status: "", message: "" };
}

export function FbrQueueCard({ queue, awaiting, canRetry, onRetried }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  useGlobalLoading(Boolean(busyId), "loading.sendingFbr");
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});

  const failed = queue?.failed ?? 0;
  const codes = queue?.codes ?? [];
  const noCode = queue?.noCode ?? null;

  function toggle(key: string) {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function retryOne(invoice: FbrQueueInvoiceRow): Promise<boolean> {
    try {
      const result = await retryFbr(invoice.id);
      const { status, message } = resultStatus(result);
      if (status === "failed") {
        setFeedback((prev) => ({ ...prev, [invoice.id]: { ok: false, text: message || "FBR rejected it again. Open the invoice to see why." } }));
        return false;
      }
      setFeedback((prev) => ({ ...prev, [invoice.id]: { ok: true, text: "Sent to FBR." } }));
      return true;
    } catch (error) {
      const text = error instanceof Error ? error.message : "Retry failed. Try again.";
      setFeedback((prev) => ({ ...prev, [invoice.id]: { ok: false, text } }));
      return false;
    }
  }

  async function retryInvoice(invoice: FbrQueueInvoiceRow) {
    setBusyId(invoice.id);
    await retryOne(invoice);
    setBusyId(null);
    onRetried();
  }

  async function retryAllListed(invoices: FbrQueueInvoiceRow[]) {
    setBusyId("all");
    for (const invoice of invoices) {
      setBusyId(invoice.id);
      await retryOne(invoice);
    }
    setBusyId(null);
    onRetried();
  }

  function renderInvoices(invoices: FbrQueueInvoiceRow[], moreCount: number, retryable: boolean) {
    return (
      <div className="border-t border-border px-3 py-2 sm:px-4">
        <ul className="divide-y divide-border">
          {invoices.map((inv) => {
            const note = feedback[inv.id];
            return (
              <li key={inv.id} className="flex flex-col gap-1 py-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
                  <Link
                    href={inv.href}
                    className="inline-flex min-h-11 items-center font-medium text-[var(--color-ink)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
                  >
                    {inv.number}
                  </Link>
                  <span className="min-w-0 break-words text-xs text-muted-foreground">
                    {shortDate(inv.date)} · {inv.partyName}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {note ? (
                    <span className={cn("text-xs", note.ok ? "text-[var(--color-ink-2)]" : "text-destructive")} role="status">
                      {note.text}
                    </span>
                  ) : null}
                  {retryable && canRetry ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 rounded-md bg-card sm:min-h-8"
                      disabled={busyId !== null}
                      onClick={() => retryInvoice(inv)}
                      aria-label={`Retry FBR for ${inv.number}`}
                    >
                      {busyId === inv.id ? (
                        <Spinner className="size-3.5" aria-hidden />
                      ) : (
                        <RotateCcw className="size-3.5" aria-hidden />
                      )}
                      Retry
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {moreCount > 0 ? (
          <p className="pt-1 text-xs text-muted-foreground">
            +{moreCount} more.{" "}
            <Link href={FAILED_LIST} className="font-medium text-[var(--color-ink)] underline-offset-2 hover:underline">
              Open the failed list
            </Link>
          </p>
        ) : null}
        {retryable && canRetry && invoices.length > 1 ? (
          <div className="pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 rounded-md sm:min-h-8"
              disabled={busyId !== null}
              onClick={() => retryAllListed(invoices)}
            >
              Retry all {invoices.length} listed
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  function renderRow(key: string, badge: string, title: string, meaning: string, nextStep: string, count: number, invoices: FbrQueueInvoiceRow[], moreCount: number, retryable: boolean) {
    const open = Boolean(expanded[key]);
    return (
      <li key={key} className="rounded-2xl border border-border bg-card">
        <div className="flex items-start gap-3 p-3 sm:p-4">
          <span className="mt-0.5 inline-flex min-h-7 shrink-0 items-center rounded-full bg-muted px-2.5 font-mono text-xs font-semibold tabular-nums text-[var(--color-ink)]">
            {badge}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="break-words text-sm font-medium text-[var(--color-ink)]">{title}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{meaning}</p>
            <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
              <span className="font-medium">Next step:</span> {nextStep}
            </p>
          </div>
          <div className="shrink-0 pl-1 text-right">
            <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">{count}</p>
            <p className="text-[11px] text-muted-foreground">{count === 1 ? "invoice" : "invoices"}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2 sm:px-4">
          <Link
            href={FAILED_LIST}
            className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-[var(--color-ink)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
          >
            Open failed list
          </Link>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
            aria-expanded={open}
            aria-controls={`fbr-queue-${key}`}
            onClick={() => toggle(key)}
          >
            {open ? "Hide invoices" : `Show ${invoiceCountLabel(count)}`}
            <ChevronDown className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
          </button>
        </div>
        {open ? (
          <div id={`fbr-queue-${key}`}>{renderInvoices(invoices, moreCount, retryable)}</div>
        ) : null}
      </li>
    );
  }

  return (
    <Card className="rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-medium">FBR queue</CardTitle>
        <p className="text-xs text-muted-foreground">
          Open across all periods. Each row counts invoices whose latest FBR attempt failed with that code.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Link
            href={AWAITING_LIST}
            className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border bg-muted/30 p-3 transition-colors hover:border-[var(--color-ink-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)]"
            aria-label={`Awaiting FBR ${awaiting}. Open posted invoices not yet fiscalized`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-[var(--color-ink)]">Awaiting FBR</span>
              <span className="block text-xs text-muted-foreground">Posted, not fiscalized yet</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-2xl font-semibold tabular-nums text-[var(--color-ink)]">{awaiting}</span>
              <ChevronDown className="size-4 -rotate-90 text-muted-foreground" aria-hidden />
            </span>
          </Link>
          <Link
            href={FAILED_LIST}
            className={cn(
              "flex min-h-11 items-center justify-between gap-3 rounded-2xl border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)]",
              failed > 0 ? "border-destructive/30 bg-destructive/5 hover:border-destructive/50" : "border-border bg-muted/30 hover:border-[var(--color-ink-3)]"
            )}
            aria-label={`Failed ${failed}. Open all failed sale invoices`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-[var(--color-ink)]">Failed submissions</span>
              <span className="block text-xs text-muted-foreground">All failed sale invoices</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-2xl font-semibold tabular-nums text-[var(--color-ink)]">{failed}</span>
              <ChevronDown className="size-4 -rotate-90 text-muted-foreground" aria-hidden />
            </span>
          </Link>
        </div>

        {failed === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-border p-4 sm:flex-row sm:items-center">
            <CheckCircle2 className="size-5 shrink-0 text-[var(--color-ink-2)]" aria-hidden />
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--color-ink)]">No FBR failures right now.</p>
              <p className="text-xs text-muted-foreground">Rejected invoices appear here with their PRAL code and a next step.</p>
            </div>
          </div>
        ) : (
          <>
            <ul className="space-y-2" aria-label="FBR failures by error code">
              {codes.map((row) =>
                renderRow(
                  row.code,
                  row.code,
                  row.title,
                  row.meaning,
                  row.nextStep,
                  row.invoiceCount,
                  row.invoices,
                  row.moreCount,
                  false
                )
              )}
              {noCode
                ? renderRow(
                    "no-code",
                    "No code",
                    noCode.title,
                    noCode.meaning,
                    noCode.nextStep,
                    noCode.invoiceCount,
                    noCode.invoices,
                    noCode.moreCount,
                    noCode.retryable
                  )
                : null}
            </ul>
            <p className="text-xs leading-relaxed text-muted-foreground">
              The sale invoice list filters by FBR status only, so the links above open all failed invoices. Expand a row to open its invoices directly.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
