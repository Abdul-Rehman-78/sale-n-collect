"use client";

import { memo, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  FileText,
  Loader2,
  Lock,
  PenLine,
  RefreshCw,
} from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { cn } from "@/lib/utils";
import type {
  HandoffBriefPayload,
  HandoffTemplateSuggestion,
} from "@/lib/whatsapp/ai/handoff-assist-core";

function formatPkr(amount: number): string {
  return `PKR ${amount.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

const KARACHI_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" });

function dayNumber(isoDay: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDay);
  if (!m) return null;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

function formatDue(isoDay: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDay);
  if (!m) return isoDay;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function formatGeneratedAt(iso: string): string | null {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (KARACHI_DAY.format(d) === KARACHI_DAY.format(new Date())) return time;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

export const HandoffAssistCard = memo(function HandoffAssistCard({
  brief,
  loading,
  error,
  aiResumed = false,
  templateOnly = false,
  fillsComposer = true,
  templateBusy = false,
  onRefresh,
  onSelectSuggestion,
  onSelectTemplate,
  onChooseTemplate,
}: {
  brief: HandoffBriefPayload | null;
  loading: boolean;
  error: string | null;
  /** True when the conversation's needs-human flag has turned off and AI has resumed. */
  aiResumed?: boolean;
  /** Reply window closed: the card owns the template actions. */
  templateOnly?: boolean;
  /** Suggested replies fill the composer (true) or are copied (false). */
  fillsComposer?: boolean;
  templateBusy?: boolean;
  onRefresh: () => void;
  onSelectSuggestion: (text: string) => void;
  /** Opens the template dialog prefilled from an AI-suggested approved template. */
  onSelectTemplate?: (suggestion: HandoffTemplateSuggestion) => void;
  /** Opens the full template picker. */
  onChooseTemplate?: () => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);

  const overdueDays = useMemo(() => {
    if (!brief) return 0;
    const today = dayNumber(KARACHI_DAY.format(new Date()));
    if (today === null) return 0;
    let max = 0;
    for (const inv of brief.billingSnapshot.invoices) {
      const due = inv.dueDate ? dayNumber(inv.dueDate) : null;
      if (due !== null && due < today) max = Math.max(max, today - due);
    }
    return max;
  }, [brief]);

  if (!loading && !brief && !error) return null;

  const openCount = brief?.billingSnapshot.openCount ?? 0;
  const generatedAt = brief?.generatedAt ? formatGeneratedAt(brief.generatedAt) : null;
  const headline = brief?.summary ?? "";
  const isWindowClosed = templateOnly || (brief ? !brief.replyWindowOpen : false);
  const canFillComposer = fillsComposer && !isWindowClosed;
  const canOpenTemplate = Boolean(onSelectTemplate) && !templateBusy && (templateOnly || !fillsComposer);
  const showTemplateAction = templateOnly && Boolean(onChooseTemplate);
  const suggestedTemplates = brief?.suggestedTemplates ?? [];
  const suggestedReplies = brief?.suggestedReplies ?? [];

  const chooseTemplateButton = (compact: boolean) =>
    showTemplateAction ? (
      <Button
        type="button"
        disabled={templateBusy}
        onClick={onChooseTemplate}
        className={cn(
          "shrink-0 gap-2 rounded-lg bg-[var(--color-forest)] font-semibold text-white shadow-sm hover:bg-[var(--color-forest)]/90",
          compact ? "h-10 px-3.5 text-[13px]" : "h-11 px-4 text-sm max-sm:w-full",
        )}
      >
        <FileText className="size-4" aria-hidden />
        {t("inbox.handoffChooseTemplate")}
      </Button>
    ) : null;

  return (
    <section
      aria-label={t("inbox.handoffCopilot")}
      className="overflow-hidden rounded-2xl border border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] shadow-xs dark:border-border/80 dark:bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.18),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.12),transparent_60%)]"
    >
      {!expanded ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-2 py-2 ps-4">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            aria-label={t("inbox.handoffExpand")}
            className="flex min-h-11 min-w-0 flex-1 basis-[14rem] items-center gap-3 rounded-xl text-start focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]/40 focus-visible:outline-none"
          >
            <GeminiMark className="size-5 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="line-clamp-2 text-sm leading-snug font-semibold text-foreground">
                {headline || (loading ? t("inbox.handoffLoading") : t("inbox.handoffCopilot"))}
              </span>
              {brief && (
                <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground tabular-nums">
                  {openCount > 0 ? (
                    <>
                      <span className="font-semibold text-foreground">
                        {formatPkr(brief.billingSnapshot.totalOutstanding)}
                      </span>
                      <span aria-hidden>·</span>
                      <span>{t("inbox.handoffInvoiceCount", { count: openCount })}</span>
                      {overdueDays > 0 && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="font-semibold text-red-700 dark:text-red-300">
                            {t("inbox.handoffOverdueDays", { days: overdueDays })}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span>{t("inbox.handoffNoOpenBalance")}</span>
                  )}
                </span>
              )}
            </span>
          </button>
          <div className="ms-auto flex shrink-0 items-center gap-1">
            {chooseTemplateButton(true)}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 rounded-lg text-muted-foreground"
              aria-label={t("inbox.handoffExpand")}
              onClick={() => setExpanded(true)}
            >
              <ChevronDown className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 py-2 ps-4 pe-2">
            <GeminiMark className="size-5 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
              <h3 className="bg-gradient-to-r from-[#2F5BE0] to-[#7B4FD6] bg-clip-text text-sm font-semibold text-transparent dark:from-[#8FB0FF] dark:to-[#B79CFF]">{t("inbox.handoffCopilot")}</h3>
              <span className="hidden rounded-full border border-[#DCE0F7] bg-white/75 px-2 py-0.5 text-[11.5px] font-semibold text-[#3B4A9C] sm:inline dark:border-border dark:bg-white/5 dark:text-[#C6D6FF]">
                {t("inbox.handoffAiSummary")}
                {generatedAt ? ` · ${generatedAt}` : ""}
              </span>
              {aiResumed && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                  {t("inbox.resumeEvent")}
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={onRefresh}
              aria-label={t("inbox.handoffRefresh")}
              className={cn(
                "h-10 shrink-0 gap-1.5 rounded-lg px-3 text-xs font-medium",
                brief?.stale &&
                  "border-amber-500/40 bg-amber-500/15 font-semibold text-amber-900 hover:bg-amber-500/25 dark:text-amber-100",
              )}
            >
              {loading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden />
              )}
              <span className={cn(!brief?.stale && "max-sm:hidden")}>
                {brief?.stale ? t("inbox.handoffNewerMessages") : t("inbox.handoffRefreshShort")}
              </span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 shrink-0 rounded-lg"
              aria-label={t("inbox.handoffCollapse")}
              aria-expanded
              onClick={() => setExpanded(false)}
            >
              <ChevronUp className="size-4" aria-hidden />
            </Button>
          </div>

          <div className="scrollbar-hide max-h-[min(52vh,28rem)] overflow-y-auto">
            <div className="space-y-4 px-4 pt-1 pb-4 text-sm">
              {loading && !brief ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  {t("inbox.handoffLoading")}
                </p>
              ) : error && !brief ? (
                <p className="text-xs text-muted-foreground">{error}</p>
              ) : brief ? (
                <div className="flex flex-wrap gap-x-6 gap-y-4">
                  <div className="min-w-0 flex-1 basis-[16rem] space-y-3">
                    <p className="text-[15px] leading-snug font-semibold text-foreground">{headline}</p>
                    {brief.keyPoints.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-muted-foreground">
                          {t("inbox.handoffNextSteps")}
                        </p>
                        <ol className="space-y-2">
                          {brief.keyPoints.map((point, idx) => (
                            <li key={idx} className="flex items-start gap-2.5 text-[13px] leading-snug text-foreground">
                              <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-[#E6ECFF] text-[11px] font-bold text-[#2F4DB8] dark:bg-[#5B86F5]/25 dark:text-[#C6D6FF]">
                                {idx + 1}
                              </span>
                              <span className="min-w-0">{point}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>

                  {openCount > 0 ? (
                    <div className="w-full shrink-0 space-y-2 rounded-xl border border-[#E6E6F2] bg-white/70 p-3.5 dark:border-border/70 dark:bg-white/5 sm:w-[17rem]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-muted-foreground">
                          {t("inbox.handoffOutstanding")} · {t("inbox.handoffInvoiceCount", { count: openCount })}
                        </p>
                        {overdueDays > 0 && (
                          <span className="inline-flex shrink-0 items-center rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-red-700 dark:text-red-300">
                            {t("inbox.handoffOverdueDays", { days: overdueDays })}
                          </span>
                        )}
                      </div>
                      <p className="text-2xl leading-none font-bold tracking-tight tabular-nums text-foreground">
                        {formatPkr(brief.billingSnapshot.totalOutstanding)}
                      </p>
                      <ul className="divide-y divide-border/70 border-t border-border/70">
                        {brief.billingSnapshot.invoices.map((inv) => (
                          <li key={inv.id} className="flex items-center gap-2 py-2 text-[13px] tabular-nums">
                            <span className="min-w-0 flex-1 truncate font-semibold text-foreground">
                              {inv.latestInvoiceNo || inv.referenceNo}
                            </span>
                            {inv.dueDate && (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {t("inbox.handoffDueOn", { date: formatDue(inv.dueDate) })}
                              </span>
                            )}
                            <span className="shrink-0 text-end text-foreground">
                              {inv.outstanding.toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="inline-flex h-fit shrink-0 items-center rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      {t("inbox.handoffNoOpenBalance")}
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            {(showTemplateAction || (brief && (isWindowClosed || suggestedReplies.length > 0))) && (
              <div className="space-y-2.5 border-t border-border/70 bg-white/55 px-4 py-3 dark:bg-white/[0.03]">
                {isWindowClosed && (
                  <div role="status" className="flex items-center gap-2">
                    <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <p className="min-w-0 text-xs leading-snug">
                      <span className="font-semibold text-foreground">{t("inbox.handoffTypingOff")}</span>{" "}
                      <span className="text-muted-foreground">{t("inbox.handoffSendTemplateHint")}</span>
                    </p>
                  </div>
                )}

                {brief && isWindowClosed && (
                  suggestedTemplates.length > 0 ? (
                    <div>
                      <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-card">
                        {suggestedTemplates.map((tpl) => (
                          <li key={`${tpl.templateName}:${tpl.language}`}>
                            <button
                              type="button"
                              disabled={!canOpenTemplate}
                              onClick={() => onSelectTemplate?.(tpl)}
                              title={tpl.reason || tpl.label}
                              className="flex min-h-11 w-full items-center gap-2.5 px-3 py-1.5 text-start transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <FileText className="size-4 shrink-0 text-[#3F63D9] dark:text-[#8FB0FF]" aria-hidden />
                              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2">
                                <span className="shrink-0 text-[13px] font-semibold text-foreground">{tpl.label}</span>
                                {tpl.reason && (
                                  <span className="min-w-0 truncate text-xs text-muted-foreground">{tpl.reason}</span>
                                )}
                              </span>
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
                            </button>
                          </li>
                        ))}
                        {showTemplateAction && (
                          <li>
                            <button
                              type="button"
                              disabled={templateBusy}
                              onClick={onChooseTemplate}
                              className="flex min-h-11 w-full items-center gap-2.5 px-3 py-1.5 text-start text-[13px] font-semibold text-[#2F4DB8] transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none disabled:opacity-50 dark:text-foreground"
                            >
                              <span className="min-w-0 flex-1">{t("inbox.handoffOrBrowse")}</span>
                              <ChevronRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
                            </button>
                          </li>
                        )}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-[13px] text-muted-foreground">{t("inbox.handoffNoTemplates")}</p>
                  )
                )}

                {showTemplateAction && !(brief && isWindowClosed && suggestedTemplates.length > 0) && (
                  <div className="flex justify-end">{chooseTemplateButton(false)}</div>
                )}

                {brief && suggestedReplies.length > 0 && (
                  <div className={cn("space-y-2", isWindowClosed && "border-t border-border/60 pt-2.5")}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-xs font-semibold text-foreground">{t("inbox.handoffSuggestedWording")}</p>
                      <p className="text-xs text-muted-foreground">
                        {canFillComposer ? t("inbox.handoffTapToFill") : t("inbox.handoffTapToCopy")}
                      </p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {suggestedReplies.map((suggestion, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onSelectSuggestion(suggestion.text)}
                          className="group flex min-h-11 min-w-0 flex-col gap-1 rounded-xl border border-border bg-card px-3.5 py-3 text-start transition-colors hover:border-[var(--color-forest)] focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]/40 focus-visible:outline-none active:scale-[0.99]"
                        >
                          <span className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">
                              {suggestion.label}
                            </span>
                            {canFillComposer ? (
                              <PenLine className="size-3.5 shrink-0 text-muted-foreground group-hover:text-[var(--color-forest)]" aria-hidden />
                            ) : (
                              <Copy className="size-3.5 shrink-0 text-muted-foreground group-hover:text-[var(--color-forest)]" aria-hidden />
                            )}
                          </span>
                          <span className="line-clamp-3 text-[13px] leading-snug text-muted-foreground">
                            {suggestion.text}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
});
