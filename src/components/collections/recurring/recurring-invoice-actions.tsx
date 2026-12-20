"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { useState } from "react";
import { Download, Eye, Loader2, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WHATSAPP_ICON_PATH } from "@/lib/collections/branding-contact";
import { recurringRunInvoiceLinks } from "@/lib/collections/recurring/invoice-links";
import type { GenerateRecurringResult, RecurringPlanRow } from "@/lib/collections/recurring/types";
import { cn } from "@/lib/utils";
import type { RecurringBillingRun } from "@/types/database";

/** The slice of a billing run needed to view, download, or send its invoice. */
export type RecurringRunLike = Pick<
  RecurringBillingRun,
  "id" | "invoiceMode" | "status" | "documentId" | "documentNo" | "collectionInvoiceId"
> & {
  amount?: number;
  documentStatus?: string | null;
  fbrOutcome?: string;
};

/** A plan row that was just generated from this screen; stays on screen so its invoice can be sent. */
export type PinnedGeneration = {
  row: RecurringPlanRow;
  run: RecurringRunLike;
  early: boolean;
};

export function runFromResult(result: GenerateRecurringResult): RecurringRunLike | null {
  if (!result.runId || !result.invoiceMode) return null;
  const run: RecurringRunLike = {
    id: result.runId,
    invoiceMode: result.invoiceMode,
    status: "generated",
    documentId: result.documentId ?? null,
    documentNo: result.documentNo ?? "",
    collectionInvoiceId: result.collectionInvoiceId ?? null,
    amount: result.amount,
  };
  return recurringRunInvoiceLinks(run) ? run : null;
}

/** Draft sale invoices or FBR-held sale invoices cannot be sent yet. */
export function canSendRunInvoice(
  plan: Pick<RecurringPlanRow, "invoiceMode" | "postingBehavior">,
  run?: Pick<RecurringRunLike, "documentStatus" | "fbrOutcome">,
): boolean {
  if (plan.invoiceMode === "collection_receivable") return true;
  if (run?.fbrOutcome === "pending_submission" || run?.fbrOutcome === "failed") return false;
  if (run?.documentStatus) return run.documentStatus === "posted";
  return plan.postingBehavior === "post";
}

function sendDisabledReason(
  plan: Pick<RecurringPlanRow, "invoiceMode" | "postingBehavior">,
  run?: Pick<RecurringRunLike, "documentStatus" | "fbrOutcome">,
): string | null {
  if (plan.invoiceMode === "collection_receivable") return null;
  if (run?.documentStatus && run.documentStatus !== "posted") return "Post the invoice before sending";
  if (!run?.documentStatus && plan.postingBehavior !== "post") return "Post the invoice before sending";
  if (run?.fbrOutcome === "pending_submission" || run?.fbrOutcome === "failed") {
    return "Fiscalize with FBR first";
  }
  return null;
}

export type SendChannel = "email" | "whatsapp";

/** Monochrome WhatsApp mark (inherits the text colour). */
export function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={WHATSAPP_ICON_PATH} />
    </svg>
  );
}

const ICON_BTN = "size-9 shrink-0 rounded-xl max-md:size-11";
const PENDING_BTN =
  "border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 hover:text-amber-800 dark:text-amber-300";

/** View / Download / Email / WhatsApp for one generated invoice. */
export function InvoiceActionCluster({
  run,
  plan,
  canSend,
  onSend,
  onView,
  pending,
  className,
}: {
  run: RecurringRunLike;
  plan: Pick<RecurringPlanRow, "invoiceMode" | "postingBehavior">;
  canSend: boolean;
  onSend: (channel: SendChannel) => void;
  onView: () => void;
  /** Channels the invoice still has to be sent on; their buttons turn amber. */
  pending?: { email: boolean; whatsapp: boolean };
  className?: string;
}) {
  const links = recurringRunInvoiceLinks(run);
  const [downloading, setDownloading] = useState(false);
  if (!links) return null;

  async function download() {
    if (!links || downloading) return;
    setDownloading(true);
    try {
      const res = await fetch(links.downloadHref);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const match = /filename="?([^";]+)"?/i.exec(res.headers.get("Content-Disposition") ?? "");
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = match?.[1] ?? `${run.documentNo || "invoice"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    } catch {
      toast.error("Could not download the invoice PDF.");
    } finally {
      setDownloading(false);
    }
  }
  const sendable = canSend && canSendRunInvoice(plan, run);
  const sendHint = sendDisabledReason(plan, run);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={ICON_BTN}
        title="View invoice"
        aria-label="View invoice"
        onClick={onView}
      >
        <Eye className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={ICON_BTN}
        disabled={downloading}
        title="Download PDF"
        aria-label="Download invoice PDF"
        onClick={download}
      >
        {downloading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={cn(ICON_BTN, pending?.email && PENDING_BTN)}
        disabled={!sendable}
        title={sendHint ?? (pending?.email ? "Email not sent yet" : "Send by email")}
        aria-label="Send invoice by email"
        onClick={() => onSend("email")}
      >
        <Mail className="size-4" aria-hidden />
      </Button>
      {WHATSAPP_CHANNEL_ENABLED && (
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={cn(ICON_BTN, pending?.whatsapp && PENDING_BTN)}
        disabled={!sendable}
        title={sendHint ?? (pending?.whatsapp ? "WhatsApp not sent yet" : "Send on WhatsApp")}
        aria-label="Send invoice on WhatsApp"
        onClick={() => onSend("whatsapp")}
      >
        <WhatsAppGlyph className="size-4" />
      </Button>
      )}
    </div>
  );
}

/** Per-row Generate button (Due Queue, Upcoming, All Plans). */
export function GenerateInvoiceButton({
  early,
  busy,
  disabled,
  reason,
  onClick,
  className,
}: {
  early: boolean;
  busy: boolean;
  disabled?: boolean;
  reason?: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      title={reason}
      className={cn(
        "min-h-9 rounded-xl bg-[var(--color-forest)] px-3 text-xs font-semibold text-white hover:bg-[var(--color-forest)]/90 max-md:min-h-11",
        className,
      )}
    >
      {busy ? <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden /> : <Send className="me-1.5 size-3.5" aria-hidden />}
      {busy ? "Generating…" : early ? "Generate early" : "Generate"}
    </Button>
  );
}

/** Small chip shown on a row right after its invoice was generated. */
export function GeneratedChip({ documentNo }: { documentNo: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
      Generated{documentNo ? ` · ${documentNo}` : ""}
    </span>
  );
}
