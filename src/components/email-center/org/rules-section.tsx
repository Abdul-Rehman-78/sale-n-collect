"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { toast } from "sonner";

import { saveSenderSettingsAction, saveSyncRulesAction } from "@/actions/email-center/org";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { AutomationSection } from "./automation-section";
import { OutreachEventsCard } from "./outreach-events-card";
import { useEmailAction, useTr } from "./org-primitives";
import { RulesInboundPanel, InboundFlowCard } from "./rules-inbound-panel";
import { RulesOutboundPanel, type SenderDraft } from "./rules-outbound-panel";
import { RulesPreview } from "./rules-preview";
import { deriveFlowReadiness, keywordHelp, managedFlags, type OrgEmailView } from "./view-model";

type RulesTab = "outbound" | "inbound";

type InboundDraft = { lookback: string; keywords: string[] };

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, index) => value === b[index]);

function initialSender(view: OrgEmailView): SenderDraft {
  const { senderName, senderEmail, replyTo, defaultCc, defaultBcc, signature } = view.settings;
  return {
    senderName,
    senderEmail,
    replyTo,
    sameReply: replyTo.trim() === "" || replyTo.trim().toLowerCase() === senderEmail.trim().toLowerCase(),
    cc: defaultCc,
    bcc: defaultBcc,
    signature,
  };
}

/** The reply-to address that is actually saved. */
function effectiveReply(draft: SenderDraft) {
  return draft.sameReply ? draft.senderEmail : draft.replyTo;
}

function senderChanges(a: SenderDraft, b: SenderDraft): number {
  return [
    a.senderName !== b.senderName,
    a.senderEmail !== b.senderEmail,
    effectiveReply(a) !== effectiveReply(b),
    !same(a.cc, b.cc),
    !same(a.bcc, b.bcc),
    a.signature !== b.signature,
  ].filter(Boolean).length;
}

/**
 * Email rules. Outbound: sender, always-copy recipients, footer, with a live preview and
 * delivery events. Inbound: mailbox sync, keyword filter and auto-reply. One sticky bar saves
 * whatever changed, using the same sender and inbound save actions as before.
 */
export function EmailRulesSection({ view, readOnly }: { view: OrgEmailView; readOnly: boolean }) {
  const t = useTr();
  const { run, loader, busy } = useEmailAction();
  const flags = managedFlags({ managementMode: view.managementMode, canWrite: view.canWrite, canSend: view.canSend });
  const flow = deriveFlowReadiness(view);
  const help = keywordHelp(flow.readyChannels);

  const [tab, setTab] = useState<RulesTab>("outbound");
  const [sender, setSender] = useState<SenderDraft>(() => initialSender(view));
  const [savedSender, setSavedSender] = useState<SenderDraft>(sender);
  const [inbound, setInbound] = useState<InboundDraft>({
    lookback: String(view.settings.syncLookbackMinutes),
    keywords: view.settings.syncKeywords,
  });
  const [savedInbound, setSavedInbound] = useState<InboundDraft>(inbound);

  const lookbackEditable = !flags.setupReadOnly;
  const senderEditable = !flags.setupReadOnly;
  const canSave = senderEditable || flags.keywordsEditable || lookbackEditable;

  const senderCount = senderEditable ? senderChanges(sender, savedSender) : 0;
  const inboundCount =
    (lookbackEditable && inbound.lookback !== savedInbound.lookback ? 1 : 0) +
    (flags.keywordsEditable && !same(inbound.keywords, savedInbound.keywords) ? 1 : 0);
  const count = senderCount + inboundCount;
  const clean = count === 0;

  function discard() {
    setSender(savedSender);
    setInbound(savedInbound);
  }

  async function save() {
    const failures: string[] = [];
    if (senderCount > 0) {
      const result = await run(
        () =>
          saveSenderSettingsAction({
            senderName: sender.senderName,
            senderEmail: sender.senderEmail,
            replyTo: effectiveReply(sender),
            defaultCc: sender.cc,
            defaultBcc: sender.bcc,
            signature: sender.signature,
          }),
        { silent: true },
      );
      if (result.ok) setSavedSender(sender);
      else failures.push(result.message ?? t("emailOrg.common.error"));
    }
    if (inboundCount > 0) {
      const result = await run(
        () =>
          saveSyncRulesAction({
            // Lookback is sent only when editable, so managed companies can still save keywords.
            syncLookbackMinutes: lookbackEditable ? Number(inbound.lookback) : undefined,
            syncKeywords: inbound.keywords,
          }),
        { silent: true },
      );
      if (result.ok) setSavedInbound(inbound);
      else failures.push(result.message ?? t("emailOrg.common.error"));
    }
    if (failures.length) toast.error(failures.join(" "));
    else toast.success(t("emailOrg.sender.saved"));
  }

  const tabs: { id: RulesTab; label: string; icon: typeof ArrowUpRight }[] = [
    { id: "outbound", label: t("emailOrg.rules.outbound"), icon: ArrowUpRight },
    { id: "inbound", label: t("emailOrg.rules.inbound"), icon: ArrowDownLeft },
  ];

  return (
    <div id="email-rules" className="min-w-0 space-y-5">
      <div role="group" aria-label={t("emailOrg.rules.title")} className="inline-flex max-w-full gap-1 rounded-full bg-card p-1.5">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-[15px] font-medium transition",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === item.id
                ? "bg-[var(--color-violet-soft)] font-semibold text-[var(--color-ink-solid)]"
                : "text-muted-foreground hover:bg-[var(--color-field)] hover:text-foreground",
            )}
          >
            <item.icon className="size-4" aria-hidden />
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-wrap items-start gap-5">
        <div className="min-w-0 flex-[999_1_34rem] space-y-5">
          {tab === "outbound" ? (
            <>
              <RulesOutboundPanel
                draft={sender}
                onChange={(patch) => setSender((current) => ({ ...current, ...patch }))}
                readOnly={!senderEditable}
                fromVerified={flow.fromVerified}
                bankDetails={view.settings.bankDetails}
              />
              <OutreachEventsCard view={view} readOnly={readOnly} />
            </>
          ) : (
            <>
              <RulesInboundPanel
                lookback={inbound.lookback}
                onLookback={(lookback) => setInbound((current) => ({ ...current, lookback }))}
                keywords={inbound.keywords}
                onKeywords={(keywords) => setInbound((current) => ({ ...current, keywords }))}
                flow={flow}
                help={help}
                lookbackEditable={lookbackEditable}
                keywordsEditable={flags.keywordsEditable}
                dirty={inboundCount > 0}
                canWrite={view.canWrite}
              />
              <AutomationSection view={view} />
            </>
          )}

          {canSave && !clean ? (
            <div
              className="sticky bottom-4 z-10 flex animate-in fade-in slide-in-from-bottom-2 min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[22px] bg-[var(--color-ink-solid)] py-2.5 ps-5 pe-2.5 text-white shadow-xl dark:bg-[#2b2b2b]"
              role="region"
              aria-label={t("emailOrg.rules2.bar.save")}
            >
              <p className="inline-flex items-center gap-2.5 text-sm font-medium" aria-live="polite">
                <span className="size-2 rounded-full bg-[#f5b04c]" aria-hidden />
                {count === 1 ? t("emailOrg.rules2.bar.unsaved1") : t("emailOrg.rules2.bar.unsavedN", { count })}
              </p>
              <div className="ms-auto flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 rounded-full border border-white/25 px-5 text-white hover:bg-white/10 hover:text-white md:min-h-10"
                  disabled={busy}
                  onClick={discard}
                >
                  {t("emailOrg.rules2.bar.discard")}
                </Button>
                <Button
                  type="button"
                  className="min-h-11 rounded-full bg-[var(--color-lime)] px-5 font-semibold text-[var(--color-ink-solid)] hover:bg-[var(--color-lime-strong)] md:min-h-10"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  {t("emailOrg.rules2.bar.save")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 flex-[1_1_20rem] lg:sticky lg:top-6 lg:max-w-[26rem]">
          {tab === "outbound" ? <RulesPreview draft={sender} bankDetails={view.settings.bankDetails} /> : <InboundFlowCard />}
        </div>
      </div>
      {loader}
    </div>
  );
}
