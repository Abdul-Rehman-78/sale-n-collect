"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";

import { cn } from "@/lib/utils";

import { EmailSectionCard } from "@/components/email-center/ui";

import { InlineNotice, Pill, useTr } from "./org-primitives";
import {
  allowanceModeKeys,
  allowanceNoticeKey,
  formatActivityTime,
  formatResetTime,
  freshnessFor,
  FRESHNESS_LABEL_KEYS,
  laneLabelKey,
  lanePercent,
  type OrgAllowanceLaneView,
  type OrgAllowanceView,
  type OrgObservedUsageView,
} from "./view-model";

const OBSERVED_TICK_MS = 30_000;

function useClockMs(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), OBSERVED_TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * One meter: label and count on a line, the bar beneath. The warning line appears only when a
 * threshold is crossed. Used for the shared pool (emphasized) and each lane.
 */
function UsageMeter({ lane, label, emphasized = false }: { lane: OrgAllowanceLaneView; label: string; emphasized?: boolean }) {
  const t = useTr();
  const percent = lanePercent(lane);
  const noticeKey = allowanceNoticeKey(lane.warning);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className={cn(emphasized ? "text-[15px] font-semibold" : "text-sm font-medium")}>{label}</span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {lane.unlimited || lane.limit === null
            ? t("emailOrg.allowance.unlimited")
            : t("emailOrg.allowance.used", { used: lane.used + lane.reserved, limit: lane.limit })}
          {lane.reserved > 0 ? <span className="ms-2 text-xs">{t("emailOrg.allowance.reserved", { reserved: lane.reserved })}</span> : null}
        </span>
      </div>
      {percent === null ? null : (
        <div
          className={cn("overflow-hidden rounded-full bg-card", "h-2.5")}
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div
            className={cn(
              "h-full rounded-full",
              lane.warning === "blocked" ? "bg-destructive" : lane.warning === "ok" ? "bg-[var(--color-forest)]" : "bg-[var(--color-warning-ink)]",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {noticeKey ? <p className="text-xs text-[var(--color-warning-ink)]">{t(noticeKey)}</p> : null}
    </div>
  );
}

/** Resend's own counts, shown as a quiet footer. Observed numbers are never a guaranteed balance. */
function ObservedUsage({ observed }: { observed: OrgObservedUsageView | null }) {
  const t = useTr();
  const now = useClockMs();
  const freshness = now === null ? null : freshnessFor(observed?.observedAt ?? null, now);
  return (
    <div className="mt-4 space-y-2 border-t border-[var(--color-border-subtle)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("emailOrg.allowance.observed.title")}</h3>
        {freshness ? <Pill>{t(FRESHNESS_LABEL_KEYS[freshness])}</Pill> : null}
      </div>
      {observed ? (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums">
          {observed.dailyUsed !== null ? (
            <span>{t("emailOrg.allowance.observed.daily", { count: observed.dailyUsed })}</span>
          ) : null}
          {observed.monthlyUsed !== null ? (
            <span>{t("emailOrg.allowance.observed.monthly", { count: observed.monthlyUsed })}</span>
          ) : null}
          {observed.observedAt && now !== null ? (
            <span className="text-xs text-muted-foreground">
              {t("emailOrg.allowance.observed.observedAt", { time: formatActivityTime(observed.observedAt) })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function AllowanceCard({
  allowance,
  observed,
}: {
  allowance: OrgAllowanceView;
  observed: OrgObservedUsageView | null;
}) {
  const t = useTr();
  const mode = allowanceModeKeys(allowance.mode);
  const resetTime = formatResetTime(allowance.resetsAt, allowance.timezone);

  return (
    <EmailSectionCard
      id="email-allowance"
      title={t("emailOrg.allowance.title")}
      badge={<Pill tone={allowance.mode === "enforce" ? "active" : "muted"}>{t(mode.label)}</Pill>}
      action={
        <>
          {allowance.configurationRequired ? (
            <Pill tone="muted">
              <AlertTriangle className="me-1 size-3.5" aria-hidden />
              {t("emailOrg.allowance.configurationRequired")}
            </Pill>
          ) : null}
          <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
            {t("emailOrg.allowance.resets", { time: resetTime, timezone: allowance.timezone })}
          </span>
        </>
      }
    >
      <div className="space-y-4">
        {allowance.configurationRequired ? (
          <InlineNotice tone="info">{t("emailOrg.allowance.configurationRequiredHint")}</InlineNotice>
        ) : null}

        <div className="min-w-0 space-y-4 rounded-xl bg-[var(--color-field)] p-4 md:p-5">
          {/* Merged: one pool shared by every send, so no per-lane meters. */}
          {allowance.pooled ? (
            <UsageMeter lane={allowance.pooled} label={t("emailOrg.allowance.pooled")} emphasized />
          ) : (
            <div className="grid min-w-0 gap-4 md:grid-cols-2 md:gap-7">
              {allowance.lanes.map((lane) => (
                <UsageMeter key={lane.lane} lane={lane} label={t(laneLabelKey(lane.lane))} />
              ))}
            </div>
          )}
        </div>

        <ObservedUsage observed={observed} />
      </div>
    </EmailSectionCard>
  );
}
