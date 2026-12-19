"use client";

import { memo, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, ImageIcon, ShieldAlert } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { reactNodesFromWhatsAppBody } from "@/lib/whatsapp/format-body";
import { guardrailReasonSummary } from "@/lib/whatsapp/ai/payment-proof-rules";
import type { TestChatApiResponse, TestChatImageMeta } from "@/lib/whatsapp/ai/test-chat-suggestions";
import { cn } from "@/lib/utils";
import { formatWhatsAppTime } from "./test-chat-media-utils";

function formatMoney(amount: number | null | undefined, currency?: string | null) {
  if (amount == null || !Number.isFinite(amount)) return null;
  const code = currency?.trim() || "PKR";
  return `${code} ${amount.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

export const WhatsAppPaymentResultCard = memo(function WhatsAppPaymentResultCard({
  result,
  imageMeta,
  createdAt,
  showTail = true,
  diagnostics,
}: {
  result: TestChatApiResponse;
  imageMeta: TestChatImageMeta;
  createdAt: number;
  showTail?: boolean;
  diagnostics?: ReactNode;
}) {
  const { t } = useI18n();
  const timeText = formatWhatsAppTime(createdAt);
  const extraction = imageMeta.extraction;
  const sim = imageMeta.paymentSimulation;

  // Non-payment images (e.g. product photo or off/failed fallback) still render cleanly in an incoming WhatsApp bubble
  if (imageMeta.status === "disabled" || imageMeta.status === "failed" || (extraction && extraction.kind !== "payment_receipt")) {
    const replyText =
      result.decision.kind === "answer"
        ? result.proposedReply
        : result.decision.kind === "handoff"
          ? result.decision.reason
          : null;

    return (
      <div
        className={cn(
          "relative max-w-[90%] self-start rounded-[12px] bg-white px-3 py-2 text-sm text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.1)] dark:bg-[#202C33] dark:text-[#E9EDEF]",
          showTail && "rounded-ss-none",
        )}
      >
        {showTail && (
          <svg
            aria-hidden="true"
            viewBox="0 0 8 13"
            className="pointer-events-none absolute -start-[7px] top-0 h-[13px] w-[8px] text-white rtl:-scale-x-100 dark:text-[#202C33]"
          >
            <path fill="currentColor" d="M8 0H1.533C.342 0-.22 1.469.654 2.275L8 11.5V0Z" />
          </svg>
        )}

        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#54656F] dark:text-[#8696A0]">
          <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {imageMeta.status === "disabled"
              ? t("ai.testChat.paymentScanningOff")
              : imageMeta.status === "failed"
                ? t("ai.testChat.imageExtractFailed")
                : t("ai.testChat.paymentNotReceipt")}
          </span>
        </div>

        {extraction?.summary && (
          <p className="mb-1.5 rounded-lg bg-[#F0F2F5] px-2.5 py-1.5 text-xs text-[#3B4A54] dark:bg-black/25 dark:text-[#CBD5E1]">
            {extraction.summary}
          </p>
        )}

        {replyText && (
          <div dir="auto" className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed">
            {reactNodesFromWhatsAppBody(replyText)}
          </div>
        )}

        <div dir="ltr" className="mt-1 flex items-center justify-end text-[11px] tabular-nums text-[#667781] dark:text-[#8696A0]">
          {timeText}
        </div>
        {diagnostics}
      </div>
    );
  }

  const isAutoRecord = sim?.outcome === "auto_record";
  const isDuplicate = sim?.outcome === "duplicate";
  const guardrailReasons = (sim?.guardrailReasons ?? []).filter((r) => r !== "receiver_bank_mismatch");
  const confidencePct = extraction ? Math.round(extraction.confidence * 100) : null;
  const amountLabel = formatMoney(extraction?.amount, extraction?.currency);
  const replyPreview = result.proposedReply ?? sim?.draftReplyText ?? null;

  const badgeTone = isAutoRecord
    ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
    : isDuplicate
      ? "bg-neutral-500/15 text-neutral-700 dark:text-neutral-300"
      : "bg-amber-500/15 text-amber-900 dark:text-amber-200";

  const statusText = isAutoRecord
    ? t("ai.testChat.paymentWouldAutoRecord")
    : isDuplicate
      ? t("ai.testChat.paymentDuplicate")
      : t("ai.testChat.paymentNeedsReview");

  return (
    <div
      className={cn(
        "relative max-w-[92%] self-start rounded-[12px] bg-white px-3 py-2.5 text-sm text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.1)] dark:bg-[#202C33] dark:text-[#E9EDEF]",
        showTail && "rounded-ss-none",
      )}
    >
      {showTail && (
        <svg
          aria-hidden="true"
          viewBox="0 0 8 13"
          className="pointer-events-none absolute -start-[7px] top-0 h-[13px] w-[8px] text-white rtl:-scale-x-100 dark:text-[#202C33]"
        >
          <path fill="currentColor" d="M8 0H1.533C.342 0-.22 1.469.654 2.275L8 11.5V0Z" />
        </svg>
      )}

      {/* Header badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", badgeTone)}>
          {isAutoRecord ? (
            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{statusText}</span>
        </span>
        {confidencePct != null && (
          <span className="text-[11px] font-medium tabular-nums text-[#667781] dark:text-[#8696A0]">
            {confidencePct}%
          </span>
        )}
      </div>

      {/* Extracted Amount + Transaction Status */}
      {extraction && (
        <div className="mt-2 rounded-xl border border-black/8 bg-[#F8F9FA] p-2.5 text-xs dark:border-white/10 dark:bg-black/25">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[15px] font-bold tabular-nums text-[#111B21] dark:text-white">
              {amountLabel ?? t("ai.testChat.amountUnreadable")}
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize",
                extraction.transactionStatus === "completed"
                  ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                  : extraction.transactionStatus === "failed"
                    ? "bg-red-500/15 text-red-800 dark:text-red-200"
                    : "bg-amber-500/15 text-amber-800 dark:text-amber-200",
              )}
            >
              {extraction.transactionStatus}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#54656F] dark:text-[#CBD5E1]">
            {extraction.bankOrApp && (
              <span className="inline-flex items-center gap-1 font-medium text-[#111B21] dark:text-white">
                <CreditCard className="size-3 shrink-0" aria-hidden="true" />
                {extraction.bankOrApp}
              </span>
            )}
            {extraction.transactionRef && (
              <span className="font-mono text-[10.5px]">TID: {extraction.transactionRef}</span>
            )}
            {extraction.transactionDate && <span className="tabular-nums">{extraction.transactionDate}</span>}
          </div>

          {(extraction.senderName || extraction.receiverName || extraction.receiverAccountLast4) && (
            <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-[#667781] dark:text-[#94A3B8]">
              {extraction.senderName && <span>From: {extraction.senderName}</span>}
              {(extraction.receiverName || extraction.receiverAccountLast4) && (
                <span>
                  To: {extraction.receiverName ?? "Account"}
                  {extraction.receiverAccountLast4 ? ` (···${extraction.receiverAccountLast4})` : ""}
                </span>
              )}
            </div>
          )}

          {sim?.combined && sim.suggestedAllocations && sim.suggestedAllocations.length > 1 && (
            <div className="mt-2 space-y-1 border-t border-black/8 pt-1.5 text-[11px] dark:border-white/10">
              <p className="font-semibold text-[#111B21] dark:text-white">
                {t("inbox.paymentCombinedTitle", { n: sim.suggestedAllocations.length })}
              </p>
              {sim.suggestedAllocations.map((a) => (
                <div key={a.invoiceNo} className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="font-medium">{a.invoiceNo}</span>
                  <span className="text-[#667781] dark:text-[#94A3B8]">
                    PKR {a.amount.toLocaleString("en-PK")}
                    {a.amount < a.outstanding - 0.005
                      ? ` · ${t("inbox.paymentRemaining")} ${(a.outstanding - a.amount).toLocaleString("en-PK")}`
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          )}

          {sim?.matchedReceivable && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-black/8 pt-1.5 text-[11px] dark:border-white/10">
              <span className="font-semibold text-[#111B21] dark:text-white">
                {sim.matchedReceivable.invoiceNo}
              </span>
              {sim.paymentKind && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                    sim.paymentKind === "full"
                      ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                      : "bg-sky-500/15 text-sky-800 dark:text-sky-200",
                  )}
                >
                  {sim.paymentKind === "full" ? t("inbox.paymentFull") : t("inbox.paymentPartial")}
                </span>
              )}
              {sim.paymentKind === "partial" && sim.remainingAfter != null && (
                <span className="tabular-nums text-[#667781] dark:text-[#94A3B8]">
                  {t("inbox.paymentRemaining")}: PKR {sim.remainingAfter.toLocaleString("en-PK")}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Guardrail notes */}
      {guardrailReasons.length > 0 && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-500/12 px-2.5 py-1.5 text-[11.5px] leading-snug text-amber-950 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <span>{guardrailReasonSummary(guardrailReasons)}</span>
        </div>
      )}

      {/* Proposed / Draft WhatsApp Reply */}
      {replyPreview && (
        <div className="mt-2 rounded-xl border border-[#008069]/20 bg-[#E7FCE3]/55 px-2.5 py-2 dark:border-emerald-500/25 dark:bg-[#005C4B]/35">
          <p className="mb-1 text-[10.5px] font-semibold text-[#006B54] dark:text-emerald-300">
            {isAutoRecord || isDuplicate ? t("ai.testChat.proposedReply") : t("ai.testChat.draftReply")}
          </p>
          <div dir="auto" className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed">
            {reactNodesFromWhatsAppBody(replyPreview)}
          </div>
        </div>
      )}

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] text-[#667781] dark:text-[#8696A0]">
        <span>{t("ai.testChat.paymentSandboxNote")}</span>
        <span dir="ltr" className="tabular-nums">
          {timeText}
        </span>
      </div>

      {diagnostics}
    </div>
  );
});
