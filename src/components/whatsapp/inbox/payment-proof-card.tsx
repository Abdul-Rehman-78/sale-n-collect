"use client";

import { memo, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronDown, CreditCard, Loader2, MessageSquare, RefreshCw } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { InboxPaymentAllocation, InboxPaymentProofPayload } from "@/lib/whatsapp/inbox/types";
import type { InboxPaymentReceiptSnapshot } from "@/lib/whatsapp/inbox/client-cache";
import { guardrailReasonSummary } from "@/lib/whatsapp/ai/payment-proof-rules";

export type OpenReceivableOption = {
  id: string;
  referenceNo: string;
  latestInvoiceNo: string;
  partyName: string;
  amountTotal: number;
  amountPaid: number;
  outstanding: number;
  dueDate: string | null;
  status: string;
};

function formatPkr(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return "—";
  return `PKR ${amount.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseAmount(raw: string): number {
  return Number(raw.replace(/,/g, "").trim());
}

function formatDue(dueDate: string | null): string | null {
  if (!dueDate) return null;
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function overdueDays(dueDate: string | null): number {
  if (!dueDate) return 0;
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return 0;
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  return days > 0 ? days : 0;
}

export const PaymentProofCard = memo(function PaymentProofCard({
  proof,
  receipt,
  openReceivables,
  receivablesLoading,
  canConfirmPayment,
  needsHumanOrPaused,
  previewMode,
  rescanning = false,
  onRescan,
  onConfirm,
  onDismiss,
}: {
  proof: InboxPaymentProofPayload;
  receipt?: InboxPaymentReceiptSnapshot;
  openReceivables: OpenReceivableOption[];
  receivablesLoading: boolean;
  canConfirmPayment: boolean;
  needsHumanOrPaused: boolean;
  previewMode: boolean;
  rescanning?: boolean;
  onRescan?: () => void;
  onConfirm: (input: {
    receiptId: string;
    receivableId?: string;
    amount?: number;
    /** Combined payment: one entry per invoice the receipt pays. */
    allocations?: Array<{ receivableId: string; amount: number }>;
    customReplyText?: string;
    language?: "en" | "ur" | "ur-ar";
    resumeAi: boolean;
  }) => Promise<void>;
  onDismiss: (receiptId: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const status = receipt?.status ?? proof.status;
  const extractedAmount = receipt?.amount ?? proof.amount;
  const bankName = receipt?.bankName ?? proof.bankName;
  const transactionRef = receipt?.transactionRef ?? proof.transactionRef;
  const rawGuardrailReasons = receipt?.guardrailReasons?.length
    ? receipt.guardrailReasons
    : proof.guardrailReasons ?? [];
  const guardrailReasons = rawGuardrailReasons.filter((r) => r !== "receiver_bank_mismatch");
  // The invoice picker already makes "pick an invoice" obvious, so don't repeat it in a banner.
  const bannerReasons = guardrailReasons.filter(
    (r) => r !== "ambiguous_multiple_invoices" && !(r === "overpayment_exceeds_all_open" && (proof.overpaysBy ?? 0) > 0),
  );

  // Combined payments: one receipt paying several invoices. The matcher suggests an oldest-first split;
  // staff can untick invoices and edit each amount before confirming.
  const suggested: InboxPaymentAllocation[] = useMemo(
    () => (receipt?.suggestedAllocations?.length ? receipt.suggestedAllocations : (proof.suggestedAllocations ?? [])),
    [receipt?.suggestedAllocations, proof.suggestedAllocations],
  );
  const recordedAllocations: InboxPaymentAllocation[] = receipt?.allocations?.length
    ? receipt.allocations
    : (proof.allocations ?? []);
  const recordedIds = new Set(recordedAllocations.map((a) => a.receivableId));
  const recordedTotal = round2(recordedAllocations.reduce((sum, a) => sum + a.amount, 0));
  const overpaysBy = proof.overpaysBy ?? 0;
  const splitCandidates = openReceivables.filter((r) => !recordedIds.has(r.id));
  const canSplit = splitCandidates.length >= 2;
  const [splitMode, setSplitMode] = useState<boolean | null>(null);
  const [splitAmounts, setSplitAmounts] = useState<Record<string, string> | null>(null);
  const combinedMode = canSplit && (splitMode ?? suggested.length > 1);
  const suggestedAmounts: Record<string, string> = {};
  for (const a of suggested) {
    if (splitCandidates.some((r) => r.id === a.receivableId)) suggestedAmounts[a.receivableId] = String(a.amount);
  }
  const effectiveSplit = splitAmounts ?? suggestedAmounts;
  const splitRows = splitCandidates.map((r) => {
    const raw = effectiveSplit[r.id];
    const checked = raw !== undefined;
    const amount = checked ? parseAmount(raw) : 0;
    const valid = checked && Number.isFinite(amount) && amount > 0;
    return { r, checked, raw: raw ?? "", amount: valid ? amount : 0, valid, over: valid && amount > r.outstanding + 0.005 };
  });
  const splitTotal = round2(splitRows.reduce((sum, row) => sum + row.amount, 0));
  const splitCount = splitRows.filter((row) => row.checked).length;
  const splitInvalid = splitRows.some((row) => row.checked && (!row.valid || row.over));
  const splitReady = splitCount > 0 && !splitInvalid;
  const unallocated = extractedAmount != null ? round2(extractedAmount - recordedTotal - splitTotal) : null;

  const toggleSplitRow = (id: string, outstanding: number) =>
    setSplitAmounts((prev) => {
      const next = { ...(prev ?? suggestedAmounts) };
      if (id in next) {
        delete next[id];
        return next;
      }
      const taken = Object.values(next).reduce((sum, raw) => sum + (Number.isFinite(parseAmount(raw)) ? parseAmount(raw) : 0), 0);
      const left = extractedAmount != null ? Math.max(0, round2(extractedAmount - recordedTotal - taken)) : outstanding;
      next[id] = String(left > 0 ? Math.min(outstanding, left) : outstanding);
      return next;
    });

  const defaultReceivableId = useMemo(() => {
    const matched = receipt?.matchedReceivableId ?? proof.matchedReceivableId;
    if (matched && openReceivables.some((r) => r.id === matched)) return matched;
    if (openReceivables.length === 1) return openReceivables[0].id;
    // The matcher proposed exactly one invoice (e.g. the oldest of two equal ones): pre-select it, staff still confirm.
    if (suggested.length === 1 && openReceivables.some((r) => r.id === suggested[0]!.receivableId)) {
      return suggested[0]!.receivableId;
    }
    return "";
  }, [openReceivables, proof.matchedReceivableId, receipt?.matchedReceivableId, suggested]);

  const [selectedReceivableId, setSelectedReceivableId] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>(
    extractedAmount != null && extractedAmount > 0 ? String(extractedAmount) : "",
  );
  const [showReplyEditor, setShowReplyEditor] = useState(false);
  const [customReply, setCustomReply] = useState<string>(receipt?.draftReplyText ?? "");
  const [replyEdited, setReplyEdited] = useState(false);
  // undefined = detect from the customer's messages; otherwise the reply (and the template fallback) uses it.
  const [replyLanguage, setReplyLanguage] = useState<"en" | "ur" | "ur-ar" | undefined>(undefined);
  const [resumeAi, setResumeAi] = useState<boolean>(needsHumanOrPaused);
  const [submitting, setSubmitting] = useState<"confirm" | "dismiss" | null>(null);

  const effectiveReceivableId = selectedReceivableId || defaultReceivableId;
  const selectedReceivable = openReceivables.find((r) => r.id === effectiveReceivableId) ?? null;
  const parsedAmount = Number(amountInput.replace(/,/g, "").trim());
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;

  const isRecorded = status === "auto_recorded" || status === "confirmed";
  // Once recorded, describe what was actually booked (the stored receipt), not the live dropdown selection.
  // After a payment the open list shrinks, so a lone remaining invoice would otherwise be read as the "selected" one.
  const liveSelection = !isRecorded && !combinedMode && selectedReceivable && validAmount ? selectedReceivable : null;
  const liveRemaining =
    liveSelection
      ? Math.max(0, Math.round((liveSelection.outstanding - parsedAmount) * 100) / 100)
      : receipt?.remainingAfter ?? proof.remainingAfter ?? null;
  const liveKind: "full" | "partial" | null =
    liveSelection
      ? liveRemaining !== null && liveRemaining <= 0.005
        ? "full"
        : "partial"
      : receipt?.paymentKind ?? proof.paymentKind ?? null;
  const exceedsOutstanding =
    Boolean(selectedReceivable) &&
    validAmount &&
    parsedAmount > selectedReceivable!.outstanding + 0.01;

  const isPending = status === "pending_review";
  const isDuplicate = status === "duplicate";
  const isDismissed = status === "rejected";

  const statusBadgeClass = isRecorded
    ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
    : isPending
      ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
      : "bg-muted text-muted-foreground";

  const statusLabel = isRecorded
    ? t("inbox.paymentRecorded")
    : isDuplicate
      ? t("inbox.paymentDuplicate")
      : isDismissed
        ? t("inbox.paymentDismissed")
        : t("inbox.paymentNeedsReview");

  // A recorded receipt keeps the invoice it was booked against; never relabel it from the live selection.
  const invoiceNoLabel = isRecorded
    ? receipt?.matchedInvoiceNo || proof.matchedInvoiceNo
    : combinedMode
      ? null
      : selectedReceivable?.latestInvoiceNo ||
      selectedReceivable?.referenceNo ||
      receipt?.matchedInvoiceNo ||
      proof.matchedInvoiceNo;

  return (
    <div
      className={cn(
        "mt-2 w-[22rem] max-w-full rounded-xl border p-2.5 text-xs transition-colors",
        isRecorded
          ? "border-emerald-500/25 bg-emerald-500/[0.06]"
          : isPending
            ? "border-amber-500/30 bg-amber-500/[0.06]"
            : "border-border/70 bg-muted/40",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-foreground">
          {t("inbox.paymentReceiptTitle")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {!isRecorded && !previewMode && onRescan && (
            <button
              type="button"
              disabled={rescanning || submitting !== null}
              onClick={onRescan}
              title={t("inbox.extractPayment")}
              aria-label={t("inbox.extractPayment")}
              className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              {rescanning ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-3" aria-hidden />
              )}
            </button>
          )}
          <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold", statusBadgeClass)}>
            {statusLabel}
          </span>
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xl font-bold tabular-nums text-foreground">
          {formatPkr(isRecorded || combinedMode ? extractedAmount : validAmount ? parsedAmount : extractedAmount)}
        </span>
        {liveKind && !isDismissed && (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-semibold",
              liveKind === "full"
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : "bg-sky-500/12 text-sky-700 dark:text-sky-300",
            )}
          >
            {liveKind === "full" ? t("inbox.paymentFull") : t("inbox.paymentPartial")}
          </span>
        )}
        {liveKind === "partial" && liveRemaining != null && liveRemaining > 0.005 && !isDismissed && !isPending && (
          <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
            {t("inbox.paymentRemaining")}: {formatPkr(liveRemaining)}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
        {bankName && (
          <span className="inline-flex items-center gap-1">
            <CreditCard className="size-3 shrink-0" aria-hidden />
            {bankName}
          </span>
        )}
        {transactionRef && <span className="font-mono text-[10px]">TID: {transactionRef}</span>}
        {invoiceNoLabel && recordedAllocations.length < 2 && (
          <span>
            {t("inbox.paymentInvoice")}: <strong className="font-medium text-foreground">{invoiceNoLabel}</strong>
          </span>
        )}
      </div>

      {recordedAllocations.length > 0 && (
        <div className="mt-2 space-y-1">
          <span className="text-[11px] font-semibold text-foreground">{t("inbox.paymentRecordedInvoices")}</span>
          {recordedAllocations.map((a) => (
            <div
              key={a.receivableId}
              className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px]"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
                <Check className="size-3 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden />
                <span className="truncate">{a.invoiceNo}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-2 tabular-nums">
                <span className="font-semibold">{formatPkr(a.amount)}</span>
                {a.paymentKind === "partial" && a.remainingAfter != null && a.remainingAfter > 0.005 && (
                  <span className="text-muted-foreground">
                    {t("inbox.paymentRemaining")} {formatPkr(a.remainingAfter)}
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {isPending && overpaysBy > 0 && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2 py-1.5 text-[11px] leading-snug text-amber-900 dark:text-amber-100">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          <span>
            {t("inbox.paymentOverpaysAll", {
              extra: formatPkr(overpaysBy),
              total: formatPkr((extractedAmount ?? 0) - overpaysBy),
            })}
          </span>
        </div>
      )}

      {isPending && bannerReasons.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2 py-1.5 text-[11px] leading-snug text-amber-900 dark:text-amber-100">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          <span>{guardrailReasonSummary(bannerReasons)}</span>
        </div>
      )}

      {isPending && (canConfirmPayment || previewMode) && (
        <div className="mt-2.5 space-y-2 border-t border-border/60 pt-2.5">
          {openReceivables.length === 0 && !receivablesLoading ? (
            !guardrailReasons.includes("no_open_receivable") ? (
              <p className="text-[11px] text-muted-foreground">{t("inbox.paymentNoOpenInvoices")}</p>
            ) : null
          ) : (
            <>
              {canSplit && (
                <div
                  role="radiogroup"
                  aria-label={t("inbox.paymentCreditToInvoice")}
                  className="relative grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
                >
                  {/* One sliding pill instead of two fading backgrounds, so switching never flickers. */}
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-y-1 start-1 w-[calc(50%-0.375rem)] rounded-lg bg-[var(--color-forest)] shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none",
                      combinedMode ? "translate-x-[calc(100%+0.25rem)] rtl:-translate-x-[calc(100%+0.25rem)]" : "translate-x-0",
                    )}
                  />
                  {([[false, t("inbox.paymentSingleToggle")], [true, t("inbox.paymentSplitToggle")]] as const).map(([mode, label]) => (
                    <button
                      key={String(mode)}
                      type="button"
                      role="radio"
                      aria-checked={combinedMode === mode}
                      disabled={submitting !== null}
                      onClick={() => setSplitMode(mode)}
                      className={cn(
                        "relative z-10 min-h-9 rounded-lg px-2 text-[11px] font-medium transition-colors duration-200",
                        combinedMode === mode ? "text-white" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {combinedMode ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {t("inbox.paymentCombinedTitle", { n: splitCount })}
                    </span>
                    <span className="flex items-center gap-2">
                      {splitAmounts && suggested.length > 0 && (
                        <button
                          type="button"
                          disabled={submitting !== null}
                          onClick={() => setSplitAmounts(null)}
                          className="text-[11px] font-semibold text-[var(--color-forest)] hover:underline"
                        >
                          {t("inbox.paymentResetSuggestion")}
                        </button>
                      )}
                      <span className="rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {splitCandidates.length} {t("inbox.paymentOpenCount")}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {splitRows.map(({ r, checked, raw, over, valid }) => {
                      const due = formatDue(r.dueDate);
                      const late = overdueDays(r.dueDate);
                      return (
                        <div
                          key={r.id}
                          className={cn(
                            "grid min-h-11 w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border bg-background px-3 py-2 transition-colors",
                            checked
                              ? "border-[var(--color-forest)] bg-[var(--color-forest)]/[0.06] ring-1 ring-[var(--color-forest)]"
                              : "border-border/70 hover:border-[var(--color-forest)]/40",
                          )}
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            disabled={submitting !== null}
                            onClick={() => toggleSplitRow(r.id, r.outstanding)}
                            className="col-span-2 grid min-w-0 grid-cols-subgrid items-center text-start"
                          >
                            <span
                              aria-hidden
                              className={cn(
                                "size-5 rounded-full border-[1.5px] transition-colors",
                                checked
                                  ? "border-[var(--color-forest)] bg-[var(--color-forest)] shadow-[inset_0_0_0_4px_var(--color-background)]"
                                  : "border-muted-foreground/50",
                              )}
                            />
                            <span className="min-w-0 space-y-0.5">
                              <span className="flex items-baseline gap-1.5">
                                <span className="text-xs font-semibold text-foreground">
                                  {r.latestInvoiceNo || r.referenceNo}
                                </span>
                                {checked && (
                                  <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                                    · {formatPkr(r.outstanding)}
                                  </span>
                                )}
                              </span>
                              {(due || late > 0 || over) && (
                                <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                  {due && <span>{t("inbox.paymentDue")} {due}</span>}
                                  {late > 0 && (
                                    <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                                      {late}d {t("inbox.paymentOverdue")}
                                    </span>
                                  )}
                                  {over && (
                                    <span className="font-semibold text-destructive">
                                      {t("inbox.paymentMaxAmount", { amount: formatPkr(r.outstanding) })}
                                    </span>
                                  )}
                                </span>
                              )}
                            </span>
                          </button>
                          {checked ? (
                            <input
                              type="text"
                              inputMode="decimal"
                              dir="ltr"
                              value={raw}
                              disabled={submitting !== null}
                              aria-label={`${r.latestInvoiceNo || r.referenceNo} PKR`}
                              onChange={(e) =>
                                setSplitAmounts((prev) => ({ ...(prev ?? suggestedAmounts), [r.id]: e.target.value }))
                              }
                              className={cn(
                                "h-8 w-24 rounded-lg border bg-card px-2.5 text-end text-sm font-bold tabular-nums text-foreground shadow-sm outline-none focus:ring-2",
                                over || !valid
                                  ? "border-destructive ring-destructive/30 focus:border-destructive focus:ring-destructive/30"
                                  : "border-[var(--color-forest)]/50 focus:border-[var(--color-forest)] focus:ring-[var(--color-forest)]/25",
                              )}
                            />
                          ) : (
                            <span className="text-xs font-semibold tabular-nums text-foreground">
                              {formatPkr(r.outstanding)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {splitCount > 0 && (
                    <p
                      className={cn(
                        "rounded-lg px-2.5 py-1.5 text-[11px] font-medium tabular-nums",
                        splitInvalid || (unallocated != null && unallocated < -0.005)
                          ? "bg-destructive/10 text-destructive"
                          : unallocated != null && unallocated > 0.005
                            ? "bg-amber-500/10 text-amber-800 dark:text-amber-200"
                            : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
                      )}
                    >
                      {t("inbox.paymentAllocatedTotal")}: {formatPkr(splitTotal)}
                      {unallocated != null && Math.abs(unallocated) > 0.005
                        ? ` · ${unallocated > 0 ? t("inbox.paymentUnallocated") : t("inbox.paymentMoreThanReceipt")} ${formatPkr(Math.abs(unallocated))}`
                        : ""}
                    </p>
                  )}
                </div>
              ) : (
                <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{t("inbox.paymentCreditToInvoice")}</span>
                  <span className="rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {openReceivables.length} {t("inbox.paymentOpenCount")}
                  </span>
                </div>
                <div role="radiogroup" aria-label={t("inbox.paymentCreditToInvoice")} className="space-y-1.5">
                  {receivablesLoading && openReceivables.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">{t("loading.menu")}</p>
                  ) : (
                    openReceivables.map((r) => {
                      const checked = r.id === effectiveReceivableId;
                      const due = formatDue(r.dueDate);
                      const late = overdueDays(r.dueDate);
                      const exact =
                        extractedAmount != null && Math.abs(r.outstanding - extractedAmount) < 0.01;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          disabled={submitting !== null}
                          onClick={() => setSelectedReceivableId(r.id)}
                          className={cn(
                            "grid min-h-11 w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border bg-background px-3 py-2 text-start transition-colors",
                            checked
                              ? "border-[var(--color-forest)] bg-[var(--color-forest)]/[0.06] ring-1 ring-[var(--color-forest)]"
                              : "border-border/70 hover:border-[var(--color-forest)]/40",
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "size-5 rounded-full border-[1.5px] transition-colors",
                              checked
                                ? "border-[var(--color-forest)] bg-[var(--color-forest)] shadow-[inset_0_0_0_4px_var(--color-background)]"
                                : "border-muted-foreground/50",
                            )}
                          />
                          <span className="min-w-0 space-y-0.5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-foreground">
                                {r.latestInvoiceNo || r.referenceNo}
                              </span>
                              {exact && (
                                <span className="rounded-full bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  {t("inbox.paymentExactMatch")}
                                </span>
                              )}
                            </span>
                            {(due || late > 0) && (
                              <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                {due && <span>{t("inbox.paymentDue")} {due}</span>}
                                {late > 0 && (
                                  <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                                    {late}d {t("inbox.paymentOverdue")}
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-foreground">
                            {formatPkr(r.outstanding)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`payment-amount-${proof.receiptId}`} className="text-xs font-semibold text-foreground">
                    {t("inbox.paymentAmountShort")}
                  </label>
                </div>
                <div
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-xl border bg-background px-3 focus-within:ring-1",
                    exceedsOutstanding
                      ? "border-destructive ring-destructive focus-within:ring-destructive"
                      : "border-border/70 focus-within:border-[var(--color-forest)] focus-within:ring-[var(--color-forest)]",
                  )}
                >
                  <span className="text-[11px] font-semibold text-muted-foreground">PKR</span>
                  <input
                    id={`payment-amount-${proof.receiptId}`}
                    type="text"
                    inputMode="decimal"
                    value={amountInput}
                    disabled={submitting !== null}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="min-w-0 flex-1 bg-transparent text-sm font-semibold tabular-nums outline-none"
                  />
                </div>
                {selectedReceivable && validAmount && (
                  exceedsOutstanding ? (
                    <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-[11px] font-medium text-destructive">
                      More than the {formatPkr(selectedReceivable.outstanding)} open
                    </p>
                  ) : liveKind === "full" ? (
                    <p className="rounded-lg bg-emerald-500/12 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      {t("inbox.paymentFull")}
                    </p>
                  ) : (
                    <p className="rounded-lg bg-sky-500/12 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                      {t("inbox.paymentPartial")} · {t("inbox.paymentRemaining")} {formatPkr(liveRemaining)}
                    </p>
                  )
                )}
              </div>

                </>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                  <MessageSquare className="size-3.5 text-[var(--color-forest)]" aria-hidden />
                  {t("inbox.paymentThankYou")}
                </span>
                <span className="inline-flex items-center gap-3">
                  {needsHumanOrPaused && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={resumeAi}
                        onChange={(e) => setResumeAi(e.target.checked)}
                        className="size-3.5 rounded accent-[var(--color-forest)]"
                      />
                      {t("inbox.paymentAlsoResumeAi")}
                    </label>
                  )}
                  <button
                    type="button"
                    aria-expanded={showReplyEditor}
                    onClick={() => setShowReplyEditor((prev) => !prev)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-semibold text-[var(--color-forest)] hover:bg-muted"
                  >
                    {showReplyEditor ? t("inbox.paymentHide") : t("inbox.paymentCustomize")}
                    <ChevronDown
                      className={cn("size-3 transition-transform", showReplyEditor && "rotate-180")}
                      aria-hidden
                    />
                  </button>
                </span>
              </div>

              {showReplyEditor && (
                <div role="radiogroup" aria-label={t("inbox.paymentReplyLanguage")} className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
                  {([[undefined, t("inbox.paymentLanguageAuto")], ["en", "English"], ["ur", "Roman Urdu"], ["ur-ar", "اردو"]] as const).map(([code, label]) => (
                    <button
                      key={code ?? "auto"}
                      type="button"
                      role="radio"
                      aria-checked={replyLanguage === code}
                      onClick={() => {
                        setReplyLanguage(code);
                        // The drafted text is in the old language; blank means "write it in the chosen one".
                        // Text the user typed themselves is kept.
                        if (!replyEdited) setCustomReply("");
                      }}
                      className={cn(
                        "min-h-9 rounded-lg px-2 text-[11px] font-medium transition-[background-color,color,transform] active:scale-[0.96]",
                        replyLanguage === code ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {showReplyEditor && !combinedMode && (
                <Textarea
                  dir="auto"
                  rows={3}
                  value={customReply}
                  onChange={(e) => {
                    setReplyEdited(true);
                    setCustomReply(e.target.value);
                  }}
                  placeholder={t("inbox.paymentReplyPlaceholder")}
                  className="min-h-16 rounded-lg bg-background text-xs"
                />
              )}
            </>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {openReceivables.length > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={
                  previewMode ||
                  submitting !== null ||
                  (combinedMode ? !splitReady : !effectiveReceivableId || !validAmount || exceedsOutstanding)
                }
                onClick={async () => {
                  setSubmitting("confirm");
                  try {
                    await onConfirm(
                      combinedMode
                        ? {
                            receiptId: proof.receiptId,
                            allocations: splitRows
                              .filter((row) => row.checked)
                              .map((row) => ({ receivableId: row.r.id, amount: row.amount })),
                            language: replyLanguage,
                            resumeAi,
                          }
                        : {
                            receiptId: proof.receiptId,
                            receivableId: effectiveReceivableId,
                            amount: parsedAmount,
                            customReplyText:
                              replyEdited && customReply.trim() ? customReply.trim() : undefined,
                            language: replyLanguage,
                            resumeAi,
                          },
                    );
                  } finally {
                    setSubmitting(null);
                  }
                }}
                className="min-h-10 flex-1 rounded-xl bg-[var(--color-forest)] px-3 text-xs font-semibold text-white hover:bg-[var(--color-forest)]/90"
              >
                {submitting === "confirm" ? (
                  <>
                    <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden />
                    {t("inbox.paymentConfirming")}
                  </>
                ) : (
                  combinedMode
                    ? t("inbox.paymentConfirmCombined", { n: splitCount })
                    : t("inbox.paymentConfirmSend")
                )}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={previewMode || submitting !== null}
              onClick={async () => {
                setSubmitting("dismiss");
                try {
                  await onDismiss(proof.receiptId);
                } finally {
                  setSubmitting(null);
                }
              }}
              className="min-h-10 rounded-xl px-3 text-xs"
            >
              {submitting === "dismiss" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                t("inbox.paymentDismiss")
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
});
