"use client";

import { ArrowDownLeft, ArrowUpRight, Mail } from "lucide-react";
import { EmailProviderTile } from "@/components/email-center/ui/email-provider-tile";
import {
  activityProviderKey,
  activityStatusTone,
  failureMessageFor,
  formatActivityClock,
  lanePercent,
  providerForSendRoute,
} from "@/components/email-center/org/view-model";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import type { EmailInsightData, InsightsWidgetSize } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

const STATUS_BADGE: Record<"success" | "warning" | "danger" | "muted", string> = {
  success: "bg-[var(--color-success-tint)] text-[#244A1B] dark:bg-emerald-950/70 dark:text-emerald-300",
  warning: "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)] dark:bg-amber-950/70 dark:text-amber-300",
  danger: "bg-destructive/12 text-destructive",
  muted: "bg-[var(--color-field)] text-muted-foreground",
};

const ROUTE_HEALTH_LABEL: Record<string, string> = {
  managed_ready: "Ready",
  ready: "Connected & Ready",
  verifying: "Verifying",
  needs_verification: "Needs Verification",
  pending_approval: "Pending Approval",
  degraded: "Degraded",
  blocked: "Blocked",
  expired: "Expired",
  not_configured: "Not Configured",
};

function formatSendRouteName(key: string): string {
  if (!key) return "No send route";
  if (key === "managed_send") return "Amekit Sales and Collect Managed";
  if (key === "resend_send") return "Resend";
  if (key === "gmail_send") return "Gmail";
  if (key === "outlook_send") return "Outlook";
  if (key === "smtp_send" || key.startsWith("smtp_send:")) return "Custom SMTP";
  return key.replace(/_/g, " ");
}

export function EmailDeliveryWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: EmailInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const providerKey = data.activeSendKey ? (providerForSendRoute(data.activeSendKey) ?? "platform") : "platform";
  const routeReady = data.activeRouteHealth === "ready" || data.activeRouteHealth === "managed_ready";
  const quotaLanes = data.allowance
    ? data.allowance.pooled
      ? [{ label: "Shared daily pool", lane: data.allowance.pooled }]
      : data.allowance.lanes.map((lane) => ({
          label: lane.lane === "manual" ? "Manual send lane" : "Automation lane",
          lane,
        }))
    : [];

  const rowsLimit = size === "compact" ? 3 : 5;
  const recentRows = data.recentActivity.slice(0, rowsLimit);
  const recentBilling = recentRows.length === 0 ? data.recentBillingLogs.slice(0, rowsLimit) : [];
  const isWide = size === "wide";

  return (
    <div className={cn("grid items-start gap-3", isWide ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
      {/* Summary Zone: Active Route + 3-up Totals + Daily Quotas grouped tightly */}
      <div className={cn("flex flex-col gap-2.5", isWide ? "@2xl:col-span-5" : "")}>
        <div className="flex items-center justify-between gap-2.5 rounded-2xl bg-[var(--color-field)] p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <EmailProviderTile provider={providerKey} className="size-9" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-muted-foreground">Active send route</span>
              <p className="truncate text-[13px] font-semibold text-foreground">
                {formatSendRouteName(data.activeSendKey)}
              </p>
            </div>
          </div>
          <span
            className={cn(
              "inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold",
              routeReady ? STATUS_BADGE.success : STATUS_BADGE.warning
            )}
          >
            {ROUTE_HEALTH_LABEL[data.activeRouteHealth] ?? data.activeRouteHealth}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-[var(--color-field)] p-2.5">
            <span className="text-[11px] text-muted-foreground">Sent</span>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--color-ink)]">{data.totals.deliveredOrSent}</p>
          </div>
          <div className="rounded-2xl bg-[var(--color-field)] p-2.5">
            <span className="text-[11px] text-muted-foreground">Inbound</span>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--color-ink)]">{data.totals.inbound}</p>
            {data.totals.queued > 0 ? (
              <p className="text-[10.5px] text-muted-foreground tabular-nums">{data.totals.queued} queued</p>
            ) : null}
          </div>
          <div className={cn("rounded-2xl p-2.5", data.totals.failed > 0 ? "bg-destructive/[0.08]" : "bg-[var(--color-field)]")}>
            <span className="text-[11px] text-muted-foreground">Failed</span>
            <p className={cn("mt-0.5 text-lg font-bold tabular-nums", data.totals.failed > 0 ? "text-destructive" : "text-[var(--color-ink)]")}>
              {data.totals.failed}
            </p>
          </div>
        </div>

        {quotaLanes.length > 0 ? (
          <div className={cn("grid gap-2", !isWide && quotaLanes.length > 1 ? "@sm:grid-cols-2" : "grid-cols-1")}>
            {quotaLanes.map(({ label, lane }) => {
              const pct = lanePercent(lane);
              const used = lane.used + lane.reserved;
              return (
                <div key={label} className="rounded-2xl border border-[var(--color-border-subtle)] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground">{label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {lane.unlimited || lane.limit === null ? `${used} used` : `${used} / ${lane.limit}`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-field)]">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        pct !== null && pct >= 90 ? "bg-destructive" : "bg-[#5B38C8]"
                      )}
                      style={{ width: `${pct === null ? 15 : Math.max(used > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Ledger Zone */}
      <div className={cn(isWide ? "@2xl:col-span-7" : "")}>
        {recentRows.length > 0 ? (
          <div className="rounded-2xl bg-[var(--color-field)] p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">Recent email activity</span>
              <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                Full ledger →
              </button>
            </div>
            <ul className="flex flex-col gap-1.5">
              {recentRows.map((row) => {
                const tone = activityStatusTone(row.status);
                const prov = activityProviderKey(row);
                const errMsg = row.errorCode ? failureMessageFor(row.errorCode) : "";
                return (
                  <li key={row.id} className="flex items-center justify-between gap-2 rounded-xl bg-card px-2.5 py-1.5 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <EmailProviderTile provider={prov} className="size-7 rounded-lg" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate font-medium text-foreground">
                          {row.direction === "inbound" ? (
                            <ArrowDownLeft className="size-3 shrink-0 text-[#5B38C8]" aria-hidden />
                          ) : (
                            <ArrowUpRight className="size-3 shrink-0 text-[var(--color-forest)]" aria-hidden />
                          )}
                          <HighlightedText text={row.subject || "(No subject)"} query={searchQuery} />
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          <HighlightedText text={row.direction === "inbound" ? row.fromEmail : row.toEmails.join(", ")} query={searchQuery} />
                          {errMsg ? ` · ${errMsg}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="hidden text-[11px] tabular-nums text-muted-foreground @xs:inline">
                        {formatActivityClock(row.createdAt)}
                      </span>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize", STATUS_BADGE[tone])}>
                        {row.status}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : recentBilling.length > 0 ? (
          <div className="rounded-2xl bg-[var(--color-field)] p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">Recent collection emails</span>
              <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                Billing logs →
              </button>
            </div>
            <ul className="flex flex-col gap-1.5">
              {recentBilling.map((log) => (
                <li key={log.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-medium text-foreground">
                    <HighlightedText text={`${log.partyName} · ${log.subject || log.invoiceNo}`} query={searchQuery} />
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize",
                      log.status === "sent" ? STATUS_BADGE.success : log.status === "failed" ? STATUS_BADGE.danger : STATUS_BADGE.warning
                    )}
                  >
                    {log.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-2xl bg-[var(--color-field)] px-3.5 py-3 text-xs text-muted-foreground">
            <Mail className="size-4 shrink-0" aria-hidden />
            <span>No recent emails logged in this window.</span>
          </div>
        )}
      </div>
    </div>
  );
}
