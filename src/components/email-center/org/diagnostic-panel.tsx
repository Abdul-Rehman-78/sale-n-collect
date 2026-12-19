"use client";

import { useId, useState, type ReactNode } from "react";
import { Check, ChevronDown, CircleDot, Loader2, X, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/language-provider";
import type { ConnectionHealth, DiagnosticStage } from "@/lib/email-center/contracts";
import { EMAIL_FAILURE_MESSAGES, emailFailureMessage } from "@/lib/email-center/copy";
import type { AppLocale } from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

import { TOUCH_BUTTON, useTr, type Tr } from "./org-primitives";
import {
  diagnosticStageViews,
  needsRepair,
  stageTitleKey,
  type DiagnosticStageView,
  type OrgDiagnosticStage,
} from "./view-model";

export type DiagnosticPanelProps = {
  stages: readonly OrgDiagnosticStage[];
  /** Failure code of the route; shown as plain copy, never raw provider text. Empty for none. */
  failureCode: string;
  health: ConnectionHealth;
  /** Shown only when health is blocked or needs verification. Omit when the user cannot act. */
  onRepair?: () => void;
  /** False when a live region is already rendered next to this panel, so announcements are not doubled. */
  liveRegion?: boolean;
  /** Setup dialog: hides passed stages, and shows time and message only for a failed stage. */
  condensed?: boolean;
};

const STATUS_BADGE_VARIANT: Record<DiagnosticStage["status"], "success" | "danger" | "violet" | "neutral"> = {
  passed: "success",
  failed: "danger",
  running: "violet",
  pending: "neutral",
};

const STATUS_ICON: Record<DiagnosticStage["status"], LucideIcon> = {
  passed: Check,
  failed: X,
  running: Loader2,
  pending: CircleDot,
};

/**
 * True when a route has something to diagnose: at least one stage, or a failure code.
 * Salesflow shows nothing otherwise, so the row does not offer an empty disclosure.
 */
export function diagnosticsVisible(stages: readonly OrgDiagnosticStage[], failureCode: string): boolean {
  return stages.length > 0 || failureCode.trim().length > 0;
}

/**
 * Text for the polite live region: the latest failed stage, else a running stage.
 * Empty when neither applies, so nothing is announced.
 */
export function diagnosticAnnouncement(stages: readonly OrgDiagnosticStage[], t: Tr): string {
  const failed = [...stages].reverse().find((stage) => stage.status === "failed");
  if (failed) return t("emailOrg.diagnostics.announceFailed", { title: t(stageTitleKey(failed.id)) });
  if (stages.some((stage) => stage.status === "running")) return t("emailOrg.diagnostics.announceRunning");
  return "";
}

/**
 * Failure line for the panel. The six-digit code copy is only used while the delivery
 * confirmation stage is actually pending, so an expired run never asks for a code.
 * Codes without copy get the generic fallback, never an empty line.
 */
export function diagnosticFailureLine(failureCode: string, stages: readonly OrgDiagnosticStage[], t: Tr): string | null {
  const code = failureCode.trim();
  if (!code) return null;
  const generic = t("emailOrg.diagnostics.failureGeneric");
  if (code === "DELIVERY_CONFIRMATION_PENDING") {
    const awaitingCode = stages.some((stage) => stage.id === "delivery_confirmation" && stage.status === "pending");
    return awaitingCode ? emailFailureMessage(code) : generic;
  }
  if (!Object.prototype.hasOwnProperty.call(EMAIL_FAILURE_MESSAGES, code)) return generic;
  const copy = emailFailureMessage(code).trim();
  return copy ? copy : generic;
}

/** Locale-formatted local time for a stage check. Western digits in every locale. */
export function formatDiagnosticTime(iso: string | null, locale: AppLocale): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const intlLocale = locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB";
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

/** Always-mounted polite region. Keep it outside collapsible content so collapsed routes still announce. */
export function DiagnosticLiveRegion({ stages }: { stages: readonly OrgDiagnosticStage[] }) {
  const t = useTr();
  return (
    <div role="status" aria-live="polite" className="sr-only">
      {diagnosticAnnouncement(stages, t)}
    </div>
  );
}

/** Connection check: stage list with status, time and message, plus Repair when the loader allows it. */
export function DiagnosticPanel({ stages, failureCode, health, onRepair, liveRegion = true, condensed = false }: DiagnosticPanelProps) {
  const t = useTr();
  const { locale } = useI18n();
  // Condensed: passed stages are left out, and only a failed stage shows its time and message.
  const allRows = diagnosticStageViews(stages);
  const rows = condensed ? allRows.filter((stage) => stage.status !== "passed") : allRows;
  // Condensed: a failed row already shows its message, so the summary line above it is not repeated.
  const failedRowShown = condensed && rows.some((stage) => stage.status === "failed" && Boolean(stage.message));
  const failureLine = failedRowShown ? null : diagnosticFailureLine(failureCode, stages, t);
  const hasContent = rows.length > 0 || Boolean(failureLine);
  return (
    <section className="min-w-0 space-y-2" aria-label={t("emailOrg.diagnostics.title")}>
      {liveRegion ? <DiagnosticLiveRegion stages={stages} /> : null}
      {condensed && !hasContent ? null : (
        <>
          <p className="text-sm font-semibold">{t("emailOrg.diagnostics.title")}</p>
          {failureLine ? <p className="min-w-0 text-sm break-words text-destructive">{failureLine}</p> : null}
          {rows.length > 0 ? (
            <ul className="space-y-1.5">
              {rows.map((stage, index) => (
                <DiagnosticStageRow key={`${stage.id}-${index}`} stage={stage} locale={locale} condensed={condensed} />
              ))}
            </ul>
          ) : null}
        </>
      )}
      {onRepair && needsRepair(health) ? (
        <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onRepair}>
          {t("emailOrg.diagnostics.repair")}
        </Button>
      ) : null}
    </section>
  );
}

/** One stage. Title and status wrap on phones; time and message sit under the title. */
function DiagnosticStageRow({ stage, locale, condensed = false }: { stage: DiagnosticStageView; locale: AppLocale; condensed?: boolean }) {
  const t = useTr();
  const Icon = STATUS_ICON[stage.status];
  // Condensed rows show time and message only for a failed stage.
  const showDetail = !condensed || stage.status === "failed";
  const time = showDetail ? formatDiagnosticTime(stage.checkedAt, locale) : null;
  const message = showDetail ? stage.message : null;
  return (
    <li className="min-w-0 rounded-xl bg-[var(--color-field)] px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 text-sm font-medium break-words">{t(stage.titleKey)}</span>
        <Badge variant={STATUS_BADGE_VARIANT[stage.status]} className="max-w-full">
          <Icon className={cn("size-3", stage.status === "running" && "animate-spin")} aria-hidden />
          {t(stage.statusKey)}
        </Badge>
      </div>
      {time || message ? (
        <div className="mt-1 min-w-0 space-y-0.5 text-xs text-muted-foreground">
          {time ? (
            <time dateTime={stage.checkedAt ?? undefined} className="block tabular-nums">
              {time}
            </time>
          ) : null}
          {message ? <p className="break-words [overflow-wrap:anywhere]">{message}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

export type RouteDiagnosticsProps = DiagnosticPanelProps & {
  /** Route actions (Edit, Verify again, Disconnect). They share the toggle row to save vertical space. */
  actions?: ReactNode;
};

/**
 * Standalone "Diagnostics" disclosure for a route row. Collapsed by default. The toggle sits
 * on the same row as the route actions, and the panel opens below. The live region stays
 * mounted while the disclosure is collapsed.
 */
export function RouteDiagnostics({ stages, failureCode, health, onRepair, actions }: RouteDiagnosticsProps) {
  const t = useTr();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const actionRow = actions ? <div className="-ms-2 flex min-w-0 flex-wrap items-center gap-0.5">{actions}</div> : null;
  if (!diagnosticsVisible(stages, failureCode)) return actionRow;
  return (
    <div className="min-w-0">
      <DiagnosticLiveRegion stages={stages} />
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        {actionRow}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="-me-2 ms-auto flex min-h-9 items-center gap-1 rounded-lg px-2 text-start text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-8"
        >
          <span className="min-w-0">{t("emailOrg.diagnostics.toggle")}</span>
          <ChevronDown aria-hidden className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {/* Hidden when collapsed: display none takes no space in the row gap. */}
      <div id={panelId} hidden={!open} className="mt-2">
        {open ? (
          <DiagnosticPanel stages={stages} failureCode={failureCode} health={health} onRepair={onRepair} liveRegion={false} />
        ) : null}
      </div>
    </div>
  );
}
