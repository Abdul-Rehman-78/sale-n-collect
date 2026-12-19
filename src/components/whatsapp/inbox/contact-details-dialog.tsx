"use client";

import { useMemo, useState } from "react";
import {
  BrainCircuit,
  ChevronDown,
  Clock3,
  FileText,
  Pause,
  Play,
  TriangleAlert,
  UserRoundCheck,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { autoResumeAt } from "@/lib/whatsapp/ai/auto-resume";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { Conversation } from "@/lib/whatsapp/inbox/types";
import type { InboxAssigneeOption, InboxThreadSnapshot } from "@/lib/whatsapp/inbox/client-cache";
import { cn } from "@/lib/utils";

export type ContactAiAudit = {
  runs: NonNullable<InboxThreadSnapshot["aiRuns"]>;
  events: NonNullable<InboxThreadSnapshot["aiEvents"]>;
  notifications: Array<{ handoffRunId: string; channel: string; recipient: string; status: string; error?: string | null }>;
};

type Translate = (key: MessageKey) => string;
type HistoryTab = "runs" | "events" | "notifications";

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
const SECTION_LABEL = "mb-2.5 text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground";
const FIELD_TILE = "min-w-0 rounded-[14px] bg-[var(--color-field)] px-4 py-2.5";

/** Shimmering placeholder. `light` is for the dark forest summary panel. */
function Bone({ className, light = false }: { className?: string; light?: boolean }) {
  return <div aria-hidden="true" className={cn("erp-ld-bone shrink-0 rounded-lg", light && "erp-ld-bone-light", className)} />;
}

/** Placeholder run rows; same row height as a loaded AI reply row, so the list does not jump. */
function RunRowsSkeleton({ label }: { label: string }) {
  return (
    <ul role="status" aria-label={label} className="mt-3 overflow-hidden rounded-2xl border border-border">
      {[0, 1, 2, 3].map((index) => (
        <li key={index} aria-hidden="true" className={cn("flex min-h-[3.75rem] items-center gap-3 px-4 py-2.5", index > 0 && "border-t border-border")}>
          <Bone className="size-8 rounded-[10px]" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Bone className="h-3.5 w-20" />
            <Bone className="h-3 w-36 max-w-full" />
          </span>
          <Bone className="h-3.5 w-12" />
          <Bone className="size-4 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

function formatDuration(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "—";
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

function responseMs(run: ContactAiAudit["runs"][number]): number | null {
  const timings = run.timingsMs && typeof run.timingsMs === "object" ? run.timingsMs : null;
  const value = timings ? (timings.customerResponse ?? timings.endToEnd) : null;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function formatWhen(value: string, locale: string, full = true) {
  return new Date(value).toLocaleString(locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB", full ? undefined : { dateStyle: "medium", timeStyle: "short" });
}

function sourceRefsOf(run: ContactAiAudit["runs"][number]) {
  const decision = run.decision && typeof run.decision === "object" ? run.decision : {};
  return (Array.isArray(decision.sources) ? decision.sources : run.sourceRefs ?? []).filter(
    (item): item is Record<string, unknown> => !!item && typeof item === "object",
  );
}

export function ContactDetailsDialog({
  conversation,
  party,
  aiAudit,
  aiAuditLoading,
  assignees,
  assigneeName,
  canAssign,
  writable,
  busy,
  previewMode,
  locale,
  dir,
  t,
  onAction,
  onClose,
}: {
  conversation: Conversation;
  party: InboxThreadSnapshot["party"];
  aiAudit: ContactAiAudit | null;
  aiAuditLoading: boolean;
  assignees: InboxAssigneeOption[];
  assigneeName: string;
  canAssign: boolean;
  writable: boolean;
  busy: boolean;
  previewMode: boolean;
  locale: string;
  dir: "ltr" | "rtl";
  t: Translate;
  onAction: (action: "claim" | "pause" | "resume" | "assign", body?: unknown) => void | Promise<void>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<HistoryTab>("runs");
  const runs = useMemo(() => aiAudit?.runs ?? [], [aiAudit]);
  const events = (aiAudit?.events ?? []).slice(0, 8);
  const notifications = aiAudit?.notifications ?? [];

  const stats = useMemo(() => {
    const times = runs.map(responseMs).filter((value): value is number => value !== null);
    const answered = runs.filter((run) => run.status === "answered").length;
    const sources = runs.reduce((sum, run) => sum + sourceRefsOf(run).length, 0);
    return {
      answered,
      total: runs.length,
      sources,
      avg: times.length ? times.reduce((sum, value) => sum + value, 0) / times.length : null,
      fastest: times.length ? Math.min(...times) : null,
    };
  }, [runs]);

  const needsHuman = Boolean(conversation.needsHuman);
  const paused = conversation.aiMode === "paused";
  const displayName = conversation.profileName || `+${conversation.recipient}`;
  const statusLabel = needsHuman ? t("inbox.needsHumanFilter") : paused ? t("inbox.aiPaused") : t("inbox.aiActive");
  const statusDot = needsHuman ? "bg-[#f5b83d]" : paused ? "bg-[#b9c2bd]" : "bg-[var(--color-lime-strong)]";
  const resumeLabel = needsHuman ? autoResumeAt(conversation.needsHumanSince) : null;
  const showAi = !previewMode;
  /** Audit (runs, events, notifications) is still being fetched. */
  const auditPending = showAi && !aiAudit && aiAuditLoading;
  /** The linked ERP party is fetched lazily once the dialog opens (`undefined` until then). */
  const partyPending = showAi && party === undefined;

  const partyFields = party
    ? ([
        ["name", t("inbox.name"), party.name],
        ["phone", t("inbox.phone"), party.phone],
        ["kind", t("inbox.kind"), party.kind],
        ["email", "Email", party.email],
        ["address", "Address", party.address],
      ] as const).filter(([, , value]) => Boolean(value))
    : [];

  const runStatusLabel: Record<string, string> = {
    answered: t("inbox.runAnswered"),
    handed_off: t("inbox.runHandedOff"),
    processing: t("inbox.runProcessing"),
    sending: t("inbox.sending"),
    received: t("inbox.runReceived"),
    skipped: t("inbox.runSkipped"),
    failed: t("inbox.failed"),
    stale: t("inbox.runStale"),
    unconfirmed: t("inbox.unconfirmed"),
  };
  const eventLabel = (type: string) =>
    type === "handoff" ? t("inbox.handoffEvent")
      : type === "pause" ? t("inbox.pauseEvent")
        : type === "resume" ? t("inbox.resumeEvent")
          : type === "assign" ? t("inbox.assignEvent")
            : type === "human_reply" ? t("inbox.answerEvent")
              : type === "internal_note" ? t("inbox.internalNoteEvent")
                : type.replaceAll("_", " ");

  const tabs: Array<{ id: HistoryTab; label: string; count: number }> = [
    { id: "runs", label: t("inbox.latestAiRun"), count: runs.length },
    ...(events.length ? [{ id: "events" as const, label: t("inbox.teamActivityShort"), count: events.length }] : []),
    ...(notifications.length ? [{ id: "notifications" as const, label: t("inbox.notifications"), count: notifications.length }] : []),
  ];
  const activeTab = tabs.some((item) => item.id === tab) ? tab : "runs";

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        dir={dir}
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted active:scale-[0.96] transition-transform max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 bg-card p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:h-[94dvh] max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)_auto] md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-1 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-xl font-semibold leading-tight tracking-tight md:text-[22px]">{t("inbox.details")}</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">{showAi ? statusLabel : displayName}</DialogDescription>
          </header>

          {/* Summary panel */}
          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:hidden md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
            <div className="flex items-center gap-3">
              <WhatsAppContactAvatar seed={conversation.recipient || conversation.id} label={displayName} size={48} className="size-12 ring-2 ring-white/20" />
              <div className="min-w-0">
                <p className="break-words text-base font-semibold leading-tight">{displayName}</p>
                <p dir="ltr" className="mt-0.5 text-[13.5px] tabular-nums text-white/80">+{conversation.recipient}</p>
              </div>
            </div>

            {showAi ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5">
                  <span className="text-[13.5px] text-white/85">{t("inbox.aiControls")}</span>
                  <span className="inline-flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden="true" className={cn("size-2.5 rounded-full", statusDot)} />
                    {statusLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5">
                  <span className="text-[13.5px] text-white/85">{t("inbox.assignment")}</span>
                  <span className="min-w-0 truncate text-sm font-semibold">{assigneeName}</span>
                </div>
              </div>
            ) : null}

            {auditPending ? (
              <div role="status" aria-label={t("inbox.loading")}>
                <p className="mb-2.5 text-[13px] font-semibold">{t("inbox.aiPerformance")}</p>
                <div className="flex h-[3.0625rem] items-center border-b-2 border-white/35 pb-2">
                  <Bone light className="h-9 w-32" />
                </div>
                <div className="mt-3.5 flex flex-col gap-2">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex h-5 items-center justify-between">
                      <Bone light className="h-3.5 w-24" />
                      <Bone light className="h-3.5 w-10" />
                    </div>
                  ))}
                </div>
              </div>
            ) : showAi && stats.total > 0 ? (
              <div>
                <p className="mb-2.5 text-[13px] font-semibold">{t("inbox.aiPerformance")}</p>
                <div className="flex items-baseline gap-2.5 border-b-2 border-white/35 pb-2">
                  <span className="text-4xl font-semibold leading-tight tracking-tight tabular-nums">
                    {stats.avg === null ? "—" : (stats.avg / 1000).toFixed(1)}
                  </span>
                  <span className="text-base font-semibold text-white/80">s · {t("inbox.avgReply")}</span>
                </div>
                <dl className="mt-3.5 flex flex-col gap-2 text-[13.5px]">
                  <div className="flex items-center justify-between">
                    <dt className="text-white/80">{t("inbox.runAnswered")}</dt>
                    <dd className="font-semibold tabular-nums">{stats.answered} / {stats.total}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-white/80">{t("inbox.sources")}</dt>
                    <dd className="font-semibold tabular-nums">{stats.sources}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-white/80">{t("inbox.fastestReply")}</dt>
                    <dd className="font-semibold tabular-nums">{formatDuration(stats.fastest)}</dd>
                  </div>
                </dl>
              </div>
            ) : null}

            <div className="mt-auto flex flex-col gap-2 border-t border-white/20 pt-4">
              <p className="flex items-center gap-2 text-[13px] text-white/85">
                <Clock3 className="size-4" aria-hidden="true" />
                {t("inbox.lastReply").replace(/:$/, "")}
              </p>
              {conversation.lastInboundAt ? (
                <time dir="ltr" dateTime={conversation.lastInboundAt} className="text-[15px] font-semibold tabular-nums">
                  {formatWhen(conversation.lastInboundAt, locale, false)}
                </time>
              ) : (
                <p className="text-[15px] font-semibold">{t("inbox.noReply")}</p>
              )}
            </div>
          </aside>

          {/* Body */}
          <div className="scrollbar-hide flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pb-4 pt-3 md:col-start-2 md:row-start-2 md:px-8 md:pt-3">
            {/* Phone only: compact identity card (the summary panel is desktop-only). */}
            <section className="flex flex-col gap-4 rounded-[22px] bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] md:hidden">
              <div className="flex items-center gap-3">
                <WhatsAppContactAvatar seed={conversation.recipient || conversation.id} label={displayName} size={46} className="size-11 ring-2 ring-white/20" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[17px] font-semibold leading-tight">{displayName}</p>
                  <p dir="ltr" className="mt-0.5 text-[13.5px] tabular-nums text-white/80">+{conversation.recipient}</p>
                </div>
                {showAi ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1.5 text-xs font-semibold">
                    <span aria-hidden="true" className={cn("size-2 rounded-full", statusDot)} />
                    {statusLabel}
                  </span>
                ) : null}
              </div>
              {auditPending ? (
                <div aria-hidden="true" className="grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((cell) => (
                    <div key={cell} className="rounded-[14px] bg-white/10 px-3 py-2.5">
                      <Bone light className="h-3 w-12" />
                      <Bone light className="mt-1.5 h-5 w-14" />
                    </div>
                  ))}
                </div>
              ) : showAi && stats.total > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {([
                    [t("inbox.avgReply"), stats.avg === null ? "—" : `${(stats.avg / 1000).toFixed(1)} s`],
                    [t("inbox.runAnswered"), `${stats.answered} / ${stats.total}`],
                    [t("inbox.sources"), String(stats.sources)],
                  ] as const).map(([label, value]) => (
                    <div key={label} className="min-w-0 rounded-[14px] bg-white/10 px-3 py-2.5">
                      <p className="truncate text-[11.5px] text-white/80">{label}</p>
                      <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{value}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              <p className="flex items-center gap-2 border-t border-white/20 pt-3 text-[13px] text-white/85">
                <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                {t("inbox.lastReply").replace(/:$/, "")}
                <span className="ms-auto font-semibold tabular-nums text-white">
                  {conversation.lastInboundAt ? formatWhen(conversation.lastInboundAt, locale, false) : t("inbox.noReply")}
                </span>
              </p>
            </section>

            {showAi && (conversation.handoffReason || resumeLabel) ? (
              <div role="status" className="flex gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3.5">
                <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <div className="min-w-0">
                  {conversation.handoffReason ? (
                    <>
                      <p className="text-[13.5px] font-semibold text-amber-900 dark:text-amber-100">{t("inbox.handoffReason")}</p>
                      <p className="mt-1 text-[13.5px] leading-snug text-amber-900/90 dark:text-amber-100/90">{conversation.handoffReason}</p>
                    </>
                  ) : null}
                  {resumeLabel ? (
                    <p className="mt-1.5 text-[12.5px] text-amber-900/80 dark:text-amber-100/80">
                      {t("inbox.aiAutoResumesAt")} <time dir="ltr" dateTime={resumeLabel}>{formatWhen(resumeLabel, locale, false)}</time>
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {partyPending ? (
              <section aria-label={t("inbox.contactSection")}>
                <h3 className={SECTION_LABEL}>{t("inbox.contactSection")}</h3>
                <div role="status" aria-label={t("inbox.loading")} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {([[t("inbox.name"), "w-32"], [t("inbox.phone"), "w-40"], [t("inbox.kind"), "w-24"]] as const).map(([label, width], index) => (
                    <div key={label} className={cn(FIELD_TILE, index === 2 && "sm:col-span-2")}>
                      <p className="text-[12.5px] text-muted-foreground">{label}</p>
                      <Bone className={cn("mt-1.5 h-[1.125rem]", width)} />
                    </div>
                  ))}
                </div>
              </section>
            ) : partyFields.length ? (
              <section aria-label={t("inbox.contactSection")}>
                <h3 className={SECTION_LABEL}>{t("inbox.contactSection")}</h3>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {partyFields.map(([key, label, value]) => (
                    <div key={key} className={cn(FIELD_TILE, (key === "address" || key === "kind" || key === "email") && "sm:col-span-2")}>
                      <dt className="text-[12.5px] text-muted-foreground">{label}</dt>
                      <dd dir={key === "phone" || key === "email" ? "ltr" : undefined} className={cn("mt-0.5 [overflow-wrap:anywhere] text-[15.5px] font-medium", key === "kind" && "capitalize", key === "phone" && "tabular-nums")}>
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {showAi && canAssign ? (
              <section aria-label={t("inbox.assignTo")}>
                <h3 className={SECTION_LABEL}>{t("inbox.assignTo")}</h3>
                <ErpDropdown
                  value={conversation.assignedTo ?? ""}
                  options={[{ value: "", label: t("inbox.unassigned") }, ...assignees.map((person) => ({ value: person.id, label: person.name, description: person.role }))]}
                  aria-label={t("inbox.assignTo")}
                  size="md"
                  matchTriggerWidth
                  disabled={busy}
                  className="h-12 rounded-[14px] border-transparent bg-[var(--color-field)] px-4 text-[15px] font-medium"
                  onChange={(value) => void onAction("assign", { assigneeId: value || null })}
                />
              </section>
            ) : null}

            {showAi ? (
              <section aria-label={t("inbox.detailsHistory")}>
                <h3 className={SECTION_LABEL}>{t("inbox.detailsHistory")}</h3>
                <div role="tablist" aria-label={t("inbox.detailsHistory")} className="scrollbar-hide flex gap-2 overflow-x-auto">
                  {tabs.map((item) => {
                    const on = item.id === activeTab;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setTab(item.id)}
                        className={cn(
                          "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
                          FOCUS_RING,
                          on ? "bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "bg-[var(--color-field)] text-foreground hover:bg-muted",
                        )}
                      >
                        {item.label}
                        {auditPending ? <Bone light={on} className="h-4 w-5 rounded-full" /> : <span className={cn("rounded-full px-2 text-xs font-bold tabular-nums", on ? "bg-white/20" : "bg-card text-muted-foreground")}>{item.count}</span>}
                      </button>
                    );
                  })}
                </div>

                {activeTab === "runs" ? (
                  auditPending ? (
                    <RunRowsSkeleton label={t("inbox.loading")} />
                  ) : !runs.length ? (
                    <p className="mt-3 rounded-2xl border border-dashed border-border px-4 py-3.5 text-sm text-muted-foreground">{t("inbox.noAiRun")}</p>
                  ) : (
                    <ul className="mt-3 overflow-hidden rounded-2xl border border-border">
                      {runs.map((run, index) => {
                        const decision = run.decision && typeof run.decision === "object" ? run.decision : {};
                        const refs = sourceRefsOf(run);
                        const timings = run.timingsMs && typeof run.timingsMs === "object" ? run.timingsMs : null;
                        const providerAttempts = Array.isArray(timings?.providerAttempts)
                          ? timings.providerAttempts.filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
                          : [];
                        const reason = typeof decision.reason === "string" ? decision.reason : null;
                        const expandable = Boolean(timings) || refs.length > 0;
                        const tone = run.status === "answered"
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : run.status === "handed_off"
                            ? "bg-amber-500/10 text-amber-800 dark:text-amber-200"
                            : "bg-[var(--color-field)] text-muted-foreground";
                        const head = (
                          <>
                            <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-[10px]", tone)}>
                              <BrainCircuit className="size-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-semibold">{runStatusLabel[run.status] ?? run.status.replaceAll("_", " ")}</span>
                              <time dateTime={run.createdAt} className="mt-0.5 block text-[12.5px] tabular-nums text-muted-foreground">{formatWhen(run.createdAt, locale)}</time>
                            </span>
                            {refs.length > 0 ? (
                              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-field)] px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground/80">
                                <FileText className="size-3.5" aria-hidden="true" />
                                {refs.length}
                              </span>
                            ) : null}
                            <span className="min-w-[3.5rem] shrink-0 text-end text-sm font-semibold tabular-nums">
                              {formatDuration(timings ? (timings.customerResponse ?? timings.endToEnd) : null)}
                            </span>
                            {expandable ? <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" /> : null}
                          </>
                        );
                        return (
                          <li key={run.id} className={cn(index > 0 && "border-t border-border")}>
                            {expandable ? (
                              <details className="group">
                                <summary className={cn("flex min-h-[3.75rem] cursor-pointer list-none items-center gap-3 px-4 py-2.5 outline-none hover:bg-[var(--color-field)] focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-[var(--color-forest)] [&::-webkit-details-marker]:hidden")}>
                                  {head}
                                </summary>
                                <div className="space-y-3 bg-[var(--color-field)]/60 px-4 pb-4 pt-3">
                                  {reason ? <p className="text-[13px] leading-relaxed text-muted-foreground">{reason}</p> : null}
                                  {timings ? (
                                    <div>
                                      <p className="mb-1.5 text-xs font-semibold text-foreground/80">{t("inbox.responseTime")}</p>
                                      <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                                        {([["ai.timing.preflight", "preflight"], ["ai.timing.mediaExtraction", "mediaExtraction"], ["ai.timing.embedding", "embedding"], ["ai.timing.retrieval", "retrieval"], ["ai.timing.generation", "generation"], ["ai.timing.sourceRecheck", "sourceRecheck"], ["ai.timing.sendReservation", "sendReservation"], ["ai.timing.metaSend", "metaSend"]] as const).map(([label, key]) => (
                                          <span key={key} className="flex min-w-0 justify-between gap-2"><span className="truncate">{t(label)}</span><span className="shrink-0 tabular-nums">{formatDuration(timings[key])}</span></span>
                                        ))}
                                        {providerAttempts.map((attempt, attemptIndex) => (
                                          <span key={`${String(attempt.provider)}-${String(attempt.model)}-${attemptIndex}`} className="flex min-w-0 justify-between gap-2 sm:col-span-2">
                                            <span className="truncate">{String(attempt.provider)} / {String(attempt.model)} · {attempt.outcome === "success" ? t("inbox.notificationSent") : t("inbox.failed")}</span>
                                            <span className="shrink-0 tabular-nums">{formatDuration(attempt.durationMs)}</span>
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  ) : null}
                                  {refs.length > 0 ? (
                                    <div>
                                      <p className="mb-1.5 text-xs font-semibold text-foreground/80">{t("inbox.sources")}</p>
                                      <div className="space-y-1.5">
                                        {refs.slice(0, 4).map((source, sourceIndex) => (
                                          <div key={String(source.chunkId ?? sourceIndex)} className="rounded-xl bg-card px-3 py-2.5">
                                            <p className="text-xs font-semibold">{String(source.title ?? "Knowledge")}</p>
                                            {typeof source.excerpt === "string" ? <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{source.excerpt}</p> : null}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              </details>
                            ) : (
                              <div className="flex min-h-[3.75rem] items-center gap-3 px-4 py-2.5">{head}</div>
                            )}
                            {!expandable && reason ? <p className="px-4 pb-3 ps-[3.75rem] text-[13px] text-muted-foreground">{reason}</p> : null}
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : null}

                {activeTab === "events" ? (
                  <ol className="mt-3 divide-y divide-border rounded-2xl border border-border px-4">
                    {events.map((event) => (
                      <li key={event.id} className="flex items-center gap-3 py-3">
                        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[var(--color-forest)] dark:bg-[var(--color-lime)]" />
                        <span className="min-w-0 flex-1 text-sm font-medium">{eventLabel(event.eventType)}</span>
                        <time dateTime={event.createdAt} className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{formatWhen(event.createdAt, locale)}</time>
                      </li>
                    ))}
                  </ol>
                ) : null}

                {activeTab === "notifications" ? (
                  <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border">
                    {notifications.map((notification, index) => (
                      <li key={`${notification.handoffRunId}-${notification.channel}-${notification.recipient}-${index}`} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold capitalize">{notification.channel}</p>
                          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{notification.recipient}</p>
                          {notification.error ? <p className="mt-1 line-clamp-2 text-xs text-destructive">{notification.error}</p> : null}
                        </div>
                        <span className={cn("shrink-0 rounded-full px-3 py-1 text-xs font-semibold", notification.status === "sent" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : notification.status === "failed" ? "bg-destructive/10 text-destructive" : notification.status === "unconfirmed" ? "bg-amber-500/10 text-amber-800 dark:text-amber-200" : "bg-[var(--color-field)] text-muted-foreground")}>
                          {notification.status === "sent" ? t("inbox.notificationSent") : notification.status === "skipped" ? t("inbox.notificationSkipped") : notification.status === "failed" ? t("inbox.notificationFailed") : notification.status === "unconfirmed" ? t("inbox.notificationUnconfirmed") : notification.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 md:col-start-2 md:row-start-3 md:flex-wrap md:px-8 md:pb-2.5">
            <Button variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" onClick={onClose}>
              {t("inbox.close")}
            </Button>
            {showAi && writable ? (
              <>
                {needsHuman ? (
                  <Button
                    className="h-12 rounded-[14px] bg-[var(--color-forest)] px-5 text-[15px] font-semibold text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90 max-md:flex-1"
                    disabled={busy}
                    onClick={() => void onAction("claim")}
                  >
                    <UserRoundCheck className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
                    {t("inbox.claim")}
                  </Button>
                ) : null}
                {paused ? (
                  <Button
                    className="h-12 rounded-[14px] bg-[var(--color-forest)] px-5 text-[15px] font-semibold text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90 max-md:flex-1"
                    disabled={busy}
                    onClick={() => void onAction("resume")}
                  >
                    <Play className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
                    {t("inbox.resumeAi")}
                  </Button>
                ) : (
                  <Button
                    variant={needsHuman ? "outline" : "default"}
                    className={cn(
                      "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1",
                      !needsHuman && "bg-[var(--color-forest)] text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90",
                    )}
                    disabled={busy}
                    onClick={() => void onAction("pause")}
                  >
                    <Pause className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
                    {t("inbox.pauseAi")}
                  </Button>
                )}
              </>
            ) : null}
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
