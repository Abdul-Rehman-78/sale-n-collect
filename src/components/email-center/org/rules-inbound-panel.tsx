"use client";

import { useState } from "react";
import { Check, CircleAlert, Filter, Info, Inbox, Loader2, RefreshCw } from "lucide-react";

import { syncMailboxNowAction, type SyncNowResult } from "@/actions/email-center/org";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { InlineNotice, TOUCH_BUTTON, useEmailAction, useEmailSectionNavigation, useTr } from "./org-primitives";
import { RulesCard, RulesChipField, RULES_LABEL } from "./rules-ui";
import { SYNC_LOOKBACK_OPTIONS, type deriveFlowReadiness, type keywordHelp } from "./view-model";

const MAX_KEYWORDS = 50;
const QUICK_KEYWORDS = ["invoice", "quotation", "payment", "order", "receipt"];

type Flow = ReturnType<typeof deriveFlowReadiness>;
type Help = ReturnType<typeof keywordHelp>;

function channelKey(channel: "gmail" | "imap" | "resend_org" | "resend_shared"): string {
  switch (channel) {
    case "gmail":
      return "emailOrg.channel.gmail";
    case "imap":
      return "emailOrg.channel.imap";
    case "resend_org":
      return "emailOrg.channel.resendOrg";
    case "resend_shared":
      return "emailOrg.channel.resendShared";
  }
}

/** Inbound cards: Mailbox sync and Keyword filter. Controlled by the Rules form. */
export function RulesInboundPanel({
  lookback,
  onLookback,
  keywords,
  onKeywords,
  flow,
  help,
  lookbackEditable,
  keywordsEditable,
  dirty,
  canWrite,
}: {
  lookback: string;
  onLookback: (next: string) => void;
  keywords: string[];
  onKeywords: (next: string[]) => void;
  flow: Flow;
  help: Help;
  lookbackEditable: boolean;
  keywordsEditable: boolean;
  /** Unsaved inbound edits: Sync now reads the saved window, so it waits. */
  dirty: boolean;
  canWrite: boolean;
}) {
  const t = useTr();
  const navigateToSection = useEmailSectionNavigation();
  const { run, busy } = useEmailAction();
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncNowResult | null>(null);

  const hasMailbox = flow.readyChannels.some((channel) => channel === "gmail" || channel === "imap");
  const hasResend = flow.readyChannels.some((channel) => channel === "resend_org" || channel === "resend_shared");
  const canSyncNow = canWrite && hasMailbox && !dirty && !syncing && !busy;
  const editable = keywordsEditable && !help.locked;
  const suggestions = QUICK_KEYWORDS.filter((word) => !keywords.includes(word)).slice(0, 4);

  async function syncNow() {
    setSyncing(true);
    setResult(null);
    const outcome = (await run(() => syncMailboxNowAction(), { silent: true, quiet: true })) as SyncNowResult;
    setSyncing(false);
    setResult(outcome);
  }

  const hint = !hasMailbox
    ? t("emailOrg.sync.now.needsMailbox")
    : dirty
      ? t("emailOrg.sync.now.saveFirst")
      : t("emailOrg.sync.now.hint");

  return (
    <>
      <RulesCard
        id="email-inbound-rules"
        icon={RefreshCw}
        title={t("emailOrg.rules2.sync.title")}
        action={
          <Button
            type="button"
            variant="outline"
            className={cn(TOUCH_BUTTON, "shrink-0 rounded-full")}
            disabled={!canSyncNow}
            aria-busy={syncing}
            onClick={() => void syncNow()}
          >
            {syncing ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
            {syncing ? t("emailOrg.rules2.sync.syncing") : t("emailOrg.sync.now.button")}
          </Button>
        }
      >
        <div className="flex min-w-0 flex-col gap-2.5">
          <span id="rules-lookback-label" className={RULES_LABEL}>
            {t("emailOrg.rules2.sync.lookback")}
          </span>
          <div role="group" aria-labelledby="rules-lookback-label" className="flex flex-wrap gap-2">
            {SYNC_LOOKBACK_OPTIONS.map((option) => {
              const on = lookback === String(option.minutes);
              return (
                <button
                  key={option.minutes}
                  type="button"
                  aria-pressed={on}
                  disabled={!lookbackEditable}
                  onClick={() => onLookback(String(option.minutes))}
                  className={cn(
                    "min-h-11 rounded-xl border px-4 text-sm font-semibold transition md:min-h-10",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                    on
                      ? "border-[var(--color-ink-solid)] bg-[var(--color-ink-solid)] text-white dark:text-black"
                      : "border-[var(--color-border-subtle)] bg-card text-foreground/80 hover:bg-[var(--color-field)]",
                  )}
                >
                  {t(option.labelKey)}
                </button>
              );
            })}
          </div>
          <p className={cn("text-xs", dirty && hasMailbox ? "text-[var(--color-orange)]" : "text-muted-foreground")}>{hint}</p>
        </div>
        {result ? <SyncOutcome result={result} /> : null}
        <div className="flex gap-2.5 border-t border-[var(--color-border-subtle)] pt-4 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {t("emailOrg.sync.lookbackHelp")}
            {hasResend ? ` ${t("emailOrg.sync.resendNote")}` : ""}
          </span>
        </div>
      </RulesCard>

      <RulesCard icon={Filter} title={t("emailOrg.rules2.kw.title")}>
        <RulesChipField
          id="email-keywords"
          label={t("emailOrg.keywords.title")}
          value={keywords}
          onChange={onKeywords}
          max={MAX_KEYWORDS}
          placeholder={t("emailOrg.rules2.kw.placeholder")}
          disabled={!editable}
        />
        <div className="flex gap-2.5 rounded-xl bg-[var(--color-field)] px-3.5 py-3 text-[13px] leading-relaxed text-foreground/80" aria-live="polite">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {help.locked
              ? t("emailOrg.keywords.helpLocked")
              : keywords.length === 0
                ? t("emailOrg.keywords.empty")
                : t(help.helpKey, { channels: help.channels.map((channel) => t(channelKey(channel))).join(", ") })}
          </span>
        </div>
        {editable && suggestions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-0.5 text-xs text-muted-foreground">{t("emailOrg.rules2.kw.quick")}</span>
            {suggestions.map((word) => (
              <button
                key={word}
                type="button"
                onClick={() => onKeywords([...keywords, word])}
                className="min-h-9 rounded-full border border-dashed border-[var(--color-border-subtle)] px-3.5 text-[13px] font-medium text-foreground/80 hover:bg-[var(--color-field)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                + {word}
              </button>
            ))}
          </div>
        ) : null}
        {help.locked ? (
          <Button type="button" variant="outline" className={cn(TOUCH_BUTTON, "w-full sm:w-auto")} onClick={() => navigateToSection("email-receiving")}>
            {t("emailOrg.keywords.setUpReceiving")}
          </Button>
        ) : null}
      </RulesCard>
    </>
  );
}

/** Right-rail explainer for the inbound pipeline. */
export function InboundFlowCard() {
  const t = useTr();
  const steps = [
    { icon: Inbox, title: "emailOrg.rules2.flow.arrives", body: "emailOrg.rules2.flow.arrivesBody" },
    { icon: Filter, title: "emailOrg.rules2.flow.filter", body: "emailOrg.rules2.flow.filterBody" },
    { icon: Check, title: "emailOrg.rules2.flow.thread", body: "emailOrg.rules2.flow.threadBody" },
  ];
  return (
    <aside className="min-w-0 rounded-[var(--radius-card)] bg-card p-5">
      <h2 className="mb-3 text-[15px] font-semibold">{t("emailOrg.rules2.flow.title")}</h2>
      <ol>
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[var(--color-violet-soft)] text-[var(--color-violet-deep)]">
                <step.icon className="size-4" aria-hidden />
              </span>
              {index < steps.length - 1 ? <span className="my-1.5 w-0.5 flex-1 bg-[var(--color-border-subtle)]" /> : null}
            </div>
            <div className={index < steps.length - 1 ? "pb-4" : ""}>
              <p className="text-sm font-semibold leading-[34px]">{t(step.title)}</p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{t(step.body)}</p>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}

function SyncOutcome({ result }: { result: SyncNowResult }) {
  const t = useTr();
  if (!result.routes) {
    return (
      <InlineNotice tone="error">
        <CircleAlert className="me-1.5 inline size-4 align-text-bottom" aria-hidden />
        {result.message ?? t("emailOrg.common.error")}
      </InlineNotice>
    );
  }
  const counts = t("emailOrg.sync.now.result", {
    imported: result.imported ?? 0,
    duplicates: result.duplicates ?? 0,
    skipped: result.skipped ?? 0,
  });
  const unchecked = result.unchecked ? ` ${t("emailOrg.sync.now.unchecked", { count: result.unchecked })}` : "";
  const partial = result.ok ? "" : ` ${result.message ?? t("emailOrg.sync.now.partial")}`;
  return <InlineNotice tone={result.ok ? "success" : "info"}>{`${counts}${unchecked}${partial}`}</InlineNotice>;
}
