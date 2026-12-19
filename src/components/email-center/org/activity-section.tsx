"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import { listActivityAction } from "@/actions/email-center/org";
import type { ActivityRow } from "@/lib/email-center/activity/list";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import {
  EmailProviderTile,
  EmailSectionCard,
} from "@/components/email-center/ui";

import { InlineNotice, TOUCH_BUTTON, useTr, type Tr } from "./org-primitives";
import { EmailActivityRowsSkeleton } from "./email-settings-skeletons";
import {
  ACTIVITY_FILTERS,
  type ActivityFilter,
  activityDirectionKey,
  activityFilterCounts,
  activityMatchesFilter,
  activityProviderKey,
  activityRouteKey,
  activityStatusKey,
  activityStatusTone,
  failureMessageFor,
  formatActivityClock,
  groupActivityByDay,
  isRetryEligible,
} from "./view-model";
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { presetForHost } from "@/lib/email-center/smtp-presets";

type Page = { rows: ActivityRow[]; nextCursor: string | null };

const FILTER_LABEL_KEYS: Record<ActivityFilter, string> = {
  all: "emailOrg.activity.filter.all",
  outbound: "emailOrg.activity.filter.outbound",
  inbound: "emailOrg.activity.filter.inbound",
  failed: "emailOrg.activity.filter.failed",
};

/** Who the message went to (outbound) or came from (inbound). */
function counterpartOf(row: ActivityRow, t: Tr): string {
  if (row.direction === "outbound")
    return `${t("emailOrg.activity.toLabel")} ${row.toEmails.join(", ")}`;
  return `${t("emailOrg.activity.fromLabel")} ${row.fromEmail}`;
}

/** The send route a message went out on. Outbound only; inbound rows have no route. */
function routeOf(row: ActivityRow, t: Tr, host: string | null): string | null {
  if (row.direction !== "outbound") return null;
  // An SMTP mailbox is named after its provider, the same as in the sending list.
  const preset = isSmtpInstanceKey(row.connectionKey) && host ? presetForHost(host) : undefined;
  if (preset) return t("emailOrg.testSend.mailboxName", { provider: preset.label });
  return t(activityRouteKey(row.connectionKey, row.usedPlatformFallback));
}

function StatusBadge({ status, t }: { status: string; t: Tr }) {
  const tone = activityStatusTone(status);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        tone === "success" &&
          "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]",
        tone === "warning" &&
          "bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
        tone === "danger" && "bg-destructive/10 text-destructive",
        tone === "muted" && "bg-[var(--color-field)] text-muted-foreground",
      )}
    >
      {t(activityStatusKey(status))}
    </span>
  );
}

function RetryControl({ row, t }: { row: ActivityRow; t: Tr }) {
  if (!isRetryEligible(row)) return null;
  // The ledger stores no message body, so a retry cannot be replayed yet. The reason is visible text.
  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={TOUCH_BUTTON}
        disabled
        aria-describedby={`retry-${row.id}`}
      >
        {t("emailOrg.common.retry")}
      </Button>
      <p
        id={`retry-${row.id}`}
        className="max-w-md text-xs text-muted-foreground"
      >
        {t("emailOrg.common.retryUnavailable")}
      </p>
    </div>
  );
}

function ActivityItem({
  row,
  host,
  t,
}: {
  row: ActivityRow;
  host: string | null;
  t: Tr;
}) {
  const counterpart = counterpartOf(row, t);
  const sender =
    row.direction === "outbound" && row.fromEmail ? row.fromEmail : "";
  const meta = [formatActivityClock(row.createdAt), routeOf(row, t, host)]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="border-b border-[var(--color-border-subtle)] px-4 py-3.5 last:border-b-0 md:px-6 md:py-4">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-3 md:gap-x-4">
        <EmailProviderTile provider={activityProviderKey(row)} host={host} />

        <div className="min-w-0">
          <span className="sr-only">
            {t(activityDirectionKey(row.direction))}
          </span>
          <p className="line-clamp-2 text-sm leading-snug font-semibold break-words text-foreground">
            {row.subject || counterpart}
          </p>
          <p className="truncate pt-0.5 text-xs text-muted-foreground">
            {counterpart}
            {row.purpose ? ` · ${row.purpose}` : ""}
          </p>
          {sender ? (
            <p className="truncate pt-0.5 text-xs text-muted-foreground">
              {t("emailOrg.activity.from")} {sender}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <StatusBadge status={row.status} t={t} />
          <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {meta}
          </p>
        </div>
      </div>

      {row.errorCode ? (
        <div className="mt-3 ms-[3.25rem] space-y-2.5 rounded-xl bg-destructive/10 px-3.5 py-3 md:ms-14">
          <p className="text-xs leading-relaxed text-destructive break-words">
            {failureMessageFor(row.errorCode)}
          </p>
          <RetryControl row={row} t={t} />
        </div>
      ) : null}
    </li>
  );
}

export function ActivitySection({
  initial,
  hosts = {},
}: {
  initial: Page;
  hosts?: Record<string, string>;
}) {
  const t = useTr();
  const [page, setPage] = useState<Page>(initial);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [nowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Reloads only the activity list (first page). The rest of the email view is not refetched. */
  async function refresh() {
    setRefreshing(true);
    setError(null);
    try {
      const result = await listActivityAction({});
      if (result.ok) setPage(result.page);
      else setError(result.message);
    } catch {
      setError(t("emailOrg.activity.loadError"));
    } finally {
      setRefreshing(false);
    }
  }

  async function loadMore() {
    if (!page.nextCursor) return;
    setLoading(true);
    setError(null);
    try {
      const result = await listActivityAction({ cursor: page.nextCursor });
      if (result.ok) {
        setPage((current) => ({
          rows: [...current.rows, ...result.page.rows],
          nextCursor: result.page.nextCursor,
        }));
      } else {
        setError(result.message);
      }
    } catch {
      setError(t("emailOrg.activity.loadError"));
    } finally {
      setLoading(false);
    }
  }

  const counts = activityFilterCounts(page.rows);
  const visible = page.rows.filter((row) => activityMatchesFilter(row, filter));
  const groups = groupActivityByDay(visible, nowMs);
  const hasRows = page.rows.length > 0;

  return (
    <EmailSectionCard id="email-activity" title={null}>
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {/* The filter pills and Refresh share one row; Refresh stays on the right on every width. */}
      <div className="flex min-w-0 items-center gap-3">
        {hasRows ? (
          <div
            role="group"
            aria-label={t("emailOrg.activity.filterLabel")}
            className="scrollbar-hide flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-full bg-[var(--color-field)] p-1"
          >
            {ACTIVITY_FILTERS.map((key) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors md:min-h-8",
                    active
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(FILTER_LABEL_KEYS[key])}
                  <span className="text-xs tabular-nums opacity-70">
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className={cn("shrink-0", TOUCH_BUTTON)}
          onClick={refresh}
          disabled={refreshing || loading}
          aria-busy={refreshing}
        >
          {refreshing ? (
            <Loader2 aria-hidden className="size-4 animate-spin" />
          ) : (
            <RefreshCw aria-hidden className="size-4" />
          )}
          {t(
            refreshing
              ? "emailOrg.activity.refreshing"
              : "emailOrg.activity.refresh",
          )}
        </Button>
      </div>

      {!hasRows ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {t("emailOrg.activity.noMessages")}
        </p>
      ) : groups.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {t("emailOrg.activity.noMatch")}
        </p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)]">
          {groups.map((group) => (
            <div key={group.key}>
              <h3 className="flex items-center justify-between bg-[var(--color-field)] px-4 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase md:px-6">
                <span>
                  {group.labelKey ? t(group.labelKey) : group.dateLabel}
                </span>
                <span className="tabular-nums">{group.rows.length}</span>
              </h3>
              <ul>
                {group.rows.map((row) => (
                  <ActivityItem
                    key={row.id}
                    row={row}
                    host={hosts[row.connectionKey] ?? null}
                    t={t}
                  />
                ))}
              </ul>
            </div>
          ))}
          {loading ? <EmailActivityRowsSkeleton count={3} /> : null}
        </div>
      )}

      {hasRows ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("emailOrg.activity.showing", {
              shown: visible.length,
              total: page.rows.length,
            })}
          </p>
          {page.nextCursor ? (
            <Button
              type="button"
              variant="outline"
              className={TOUCH_BUTTON}
              disabled={loading || refreshing}
              onClick={loadMore}
            >
              {t("emailOrg.common.loadMore")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </EmailSectionCard>
  );
}
