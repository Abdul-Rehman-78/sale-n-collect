"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { loadInsightsWidgetDetail } from "@/actions/insights-hub";
import { AppLink } from "@/components/loading/app-link";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { EmailProviderTile } from "@/components/email-center/ui/email-provider-tile";
import {
  activityProviderKey,
  activityStatusTone,
  failureMessageFor,
  formatActivityClock,
} from "@/components/email-center/org/view-model";
import { nf, STATUS_PILL } from "@/components/collections/whatsapp-billing/history-status";
import { CompositionBar, StorageCategoryList, UsageBar, LEVEL_META, levelKeyOf } from "@/components/superadmin/analytics/storage-ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatActiveDuration } from "@/lib/activity/format";
import { WHATSAPP_STATUS_LABEL } from "@/lib/collections/whatsapp-billing/types";
import { pkr } from "@/lib/format";
import { INSIGHTS_WIDGET_REGISTRY } from "@/lib/insights-hub/registry";
import type { InsightsInspectDetail, InsightsRangePreset, InsightsWidgetId } from "@/lib/insights-hub/types";
import { formatStorageBytes } from "@/lib/storage-quota/evaluate";
import { cn } from "@/lib/utils";

type LoadState = {
  key: string;
  loading: boolean;
  error: string | null;
  detail: InsightsInspectDetail | null;
};

function DetailBody({ detail }: { detail: InsightsInspectDetail }) {
  switch (detail.widgetId) {
    case "sales-fbr":
      return (
        <div className="flex flex-col gap-5">
          {detail.failedInvoices.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-destructive">Failed FBR submissions ({detail.failedInvoices.length})</h3>
              <ul className="flex flex-col gap-2">
                {detail.failedInvoices.map((inv) => (
                  <li key={inv.id} className="rounded-2xl border border-destructive/20 bg-destructive/[0.05] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <AppLink href={inv.href} className="font-semibold text-foreground hover:underline">
                        {inv.number} · {inv.partyName}
                      </AppLink>
                      <span className="rounded-full bg-destructive/15 px-2 py-0.5 font-semibold text-destructive">
                        {inv.code || "ERR"}
                      </span>
                    </div>
                    {inv.message ? <p className="mt-1 text-muted-foreground">{inv.message}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Recent sale invoices</h3>
            <ul className="flex flex-col gap-2">
              {detail.recentInvoices.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <AppLink href={inv.href} className="block truncate font-semibold text-foreground hover:underline">
                      {inv.number} · {inv.partyName}
                    </AppLink>
                    <span className="text-[11px] text-muted-foreground">
                      {inv.date} · {inv.status} · FBR: {inv.fbrStatus || "not sent"}
                    </span>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums">{pkr(inv.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      );

    case "purchases":
      return (
        <div className="flex flex-col gap-5">
          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Procure-to-pay chain</h3>
            <div className="grid grid-cols-3 gap-2">
              {detail.pipeline.map((step) => (
                <div key={step.stage} className="rounded-2xl bg-[var(--color-field)] p-3 text-xs">
                  <span className="font-semibold text-foreground">{step.label}</span>
                  <p className="mt-1 text-sm font-bold tabular-nums">{pkr(step.value)}</p>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{step.count} docs</span>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Top suppliers ({detail.topVendors.length})</h3>
            <ul className="flex flex-col gap-2">
              {detail.topVendors.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{v.name}</p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {v.sharePct}% of spend{v.openPos > 0 ? ` · ${v.openPos} open POs` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums">{pkr(v.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      );

    case "collections":
      return (
        <div className="flex flex-col gap-5">
          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Ageing schedule</h3>
            <ul className="flex flex-col gap-2">
              {detail.ageing.map((a) => (
                <li key={a.bucket} className="flex items-center justify-between rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-foreground">{a.label}</span>
                  <span className="font-bold tabular-nums">
                    {pkr(a.amount)} <span className="font-normal text-muted-foreground">({a.count})</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Priority receivables</h3>
            <ul className="flex flex-col gap-2">
              {detail.priorityReceivables.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{r.partyName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {r.referenceNo} · {r.daysOverdue > 0 ? `${r.daysOverdue}d overdue` : r.dueDate ?? "No due date"}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-destructive">{pkr(r.outstanding)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      );

    case "bank-rec":
      return (
        <div className="flex flex-col gap-5">
          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Recent bank statements</h3>
            <ul className="flex flex-col gap-2">
              {detail.statements.map((st) => (
                <li key={st.id} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <AppLink href={`/collections/bank-statements/${st.slug}`} className="block truncate font-semibold text-foreground hover:underline">
                      {st.fileName}
                    </AppLink>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {st.rowCount} rows · Cr {pkr(st.totalCredits)} · Dr {pkr(st.totalDebits)}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-card px-2.5 py-0.5 text-[11px] font-semibold capitalize">
                    {st.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {detail.topClients.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Top depositing clients</h3>
              <ul className="flex flex-col gap-2">
                {detail.topClients.map((c) => (
                  <li key={c.name} className="flex items-center justify-between rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                    <span className="truncate font-medium text-foreground">{c.name}</span>
                    <span className="font-bold tabular-nums">
                      {pkr(c.amount)} ({c.count})
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      );

    case "whatsapp":
      return (
        <div className="flex flex-col gap-5">
          <section className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-[var(--color-field)] p-3 text-xs">
              <span className="text-muted-foreground">Total sent</span>
              <p className="mt-1 text-lg font-bold tabular-nums">{nf(detail.stats.summary.total)}</p>
            </div>
            <div className="rounded-2xl bg-[var(--color-field)] p-3 text-xs">
              <span className="text-muted-foreground">Read</span>
              <p className="mt-1 text-lg font-bold tabular-nums text-[var(--color-success-ink)]">{nf(detail.stats.summary.read)}</p>
            </div>
            <div className="rounded-2xl bg-[var(--color-field)] p-3 text-xs">
              <span className="text-muted-foreground">Failed</span>
              <p className="mt-1 text-lg font-bold tabular-nums text-destructive">{nf(detail.stats.summary.failed)}</p>
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Recent delivery log ({detail.logs.length})</h3>
            <ul className="flex flex-col gap-2">
              {detail.logs.map((log) => (
                <li key={log.id} className="rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-foreground">
                      {log.partyName || log.phone} {log.invoiceNo ? `· ${log.invoiceNo}` : ""}
                    </span>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold", STATUS_PILL[log.status])}>
                      {WHATSAPP_STATUS_LABEL[log.status]}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {log.templateName} {log.error ? `· ${log.error}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      );

    case "email":
      return (
        <div className="flex flex-col gap-5">
          <section>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Email center ledger ({detail.activity.length})</h3>
            {detail.activity.length === 0 ? (
              <p className="rounded-2xl bg-[var(--color-field)] p-3.5 text-xs text-muted-foreground">No email center activity recorded.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {detail.activity.map((row) => {
                  const tone = activityStatusTone(row.status);
                  const prov = activityProviderKey(row);
                  const err = row.errorCode ? failureMessageFor(row.errorCode) : "";
                  return (
                    <li key={row.id} className="flex items-start justify-between gap-2.5 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <EmailProviderTile provider={prov} className="mt-0.5 size-7 rounded-lg" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{row.subject || "(No subject)"}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {row.direction === "inbound" ? row.fromEmail : row.toEmails.join(", ")} · {formatActivityClock(row.createdAt)}
                          </p>
                          {err ? <p className="mt-0.5 text-[11px] text-destructive">{err}</p> : null}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize",
                          tone === "success"
                            ? "bg-[var(--color-success-tint)] text-[#244A1B]"
                            : tone === "danger"
                              ? "bg-destructive/12 text-destructive"
                              : "bg-card text-muted-foreground"
                        )}
                      >
                        {row.status}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {detail.billingLogs.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Collections billing emails ({detail.billingLogs.length})</h3>
              <ul className="flex flex-col gap-2">
                {detail.billingLogs.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{b.partyName} · {b.invoiceNo}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{b.email}</p>
                    </div>
                    <span className="shrink-0 font-semibold capitalize">{b.status}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      );

    case "storage": {
      const s = detail.summary;
      const lvl = levelKeyOf(s.level, s.effectiveLimitBytes);
      return (
        <div className="flex flex-col gap-5">
          <section className="rounded-2xl bg-[var(--color-field)] p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xl font-bold tabular-nums">{formatStorageBytes(s.totalBytes)}</span>
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", LEVEL_META[lvl].pill)}>
                {LEVEL_META[lvl].label}
              </span>
            </div>
            <UsageBar percent={s.percentUsed} level={lvl} className="mt-3" />
            <CompositionBar fileBytes={s.fileBytes} dbBytes={s.dbBytes} className="mt-3" />
          </section>

          <StorageCategoryList summary={s} />

          {s.breakdown.topTables.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Database table breakdown</h3>
              <ul className="flex flex-col gap-1.5">
                {s.breakdown.topTables.map((t) => (
                  <li key={t.table} className="flex items-center justify-between rounded-xl bg-[var(--color-field)] px-3 py-2 text-xs">
                    <span className="font-mono">{t.table}</span>
                    <span className="font-semibold tabular-nums">{formatStorageBytes(t.bytes)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      );
    }

    case "activity":
      return (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-muted-foreground">
            Active time tracked from {detail.fromDay} to {detail.toDay} (PKT)
          </p>
          <ul className="flex flex-col gap-2">
            {detail.users.map((u) => (
              <li key={u.userId} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <DicebearAvatar
                    userId={u.userId}
                    avatarStyle={u.avatarStyle}
                    size={32}
                    fallbackInitial={u.userName || u.userEmail}
                    choice={u.avatar ?? null}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{u.userName || u.userEmail}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {u.userRole} · {u.activeDays}d · {u.sessionCount} sessions
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-bold tabular-nums">{formatActiveDuration(u.totalActiveSeconds)}</span>
              </li>
            ))}
          </ul>
        </div>
      );

    case "operations":
      return (
        <div className="flex flex-col gap-5">
          {detail.inventoryAlerts.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Low / Out-of-stock SKUs</h3>
              <ul className="flex flex-col gap-2">
                {detail.inventoryAlerts.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{item.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.sku || "No SKU"}{item.hsCode ? ` · HS ${item.hsCode}` : ""}
                      </p>
                    </div>
                    <span className={cn("shrink-0 font-bold tabular-nums", item.qty <= 0 ? "text-destructive" : "text-[var(--color-warning-ink)]")}>
                      {item.qty <= 0 ? "Out of stock" : `${item.qty} left`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {detail.pendingImports.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Pending document imports</h3>
              <ul className="flex flex-col gap-2">
                {detail.pendingImports.map((imp) => (
                  <li key={imp.id} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs">
                    <AppLink href={imp.href} className="min-w-0 truncate font-semibold text-foreground hover:underline">
                      {imp.fileName}
                    </AppLink>
                    <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold">
                      {imp.status}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      );
  }
}

export function InsightInspectSheet({
  widgetId,
  rangePreset,
  onClose,
}: {
  widgetId: InsightsWidgetId | null;
  rangePreset: InsightsRangePreset;
  onClose: () => void;
}) {
  const cacheRef = useRef<Map<string, InsightsInspectDetail>>(new Map());
  const [state, setState] = useState<LoadState>({ key: "", loading: false, error: null, detail: null });

  const fetchDetail = useCallback(async (id: InsightsWidgetId, preset: InsightsRangePreset, bypassCache: boolean) => {
    const key = `${id}:${preset}`;
    if (!bypassCache) {
      const hit = cacheRef.current.get(key);
      if (hit) {
        setState({ key, loading: false, error: null, detail: hit });
        return;
      }
    }
    setState({ key, loading: true, error: null, detail: null });
    const res = await loadInsightsWidgetDetail(id, preset);
    if (!res.ok) {
      setState({ key, loading: false, error: res.message, detail: null });
      return;
    }
    cacheRef.current.set(key, res.detail);
    setState({ key, loading: false, error: null, detail: res.detail });
  }, []);

  useEffect(() => {
    if (!widgetId) return;
    void fetchDetail(widgetId, rangePreset, false);
  }, [widgetId, rangePreset, fetchDetail]);

  const meta = widgetId ? INSIGHTS_WIDGET_REGISTRY[widgetId] : null;
  const activeKey = widgetId ? `${widgetId}:${rangePreset}` : "";
  const isReady = state.key === activeKey && state.detail !== null;

  return (
    <Sheet open={Boolean(widgetId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 max-md:w-full max-md:max-w-none sm:max-w-xl"
        showCloseButton
      >
        {meta ? (
          <>
            <SheetHeader className="border-b border-[var(--color-border-subtle)] px-6 py-5 pe-12">
              <SheetTitle className="text-lg font-bold tracking-tight">{meta.title}</SheetTitle>
              <SheetDescription className="text-xs">{meta.subtitle}</SheetDescription>
            </SheetHeader>

            <div className="scrollbar-hide flex-1 overflow-y-auto px-6 py-5">
              {state.loading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                  <span>Loading full breakdown…</span>
                </div>
              ) : state.error ? (
                <div className="flex flex-col items-start gap-3 rounded-2xl border border-destructive/20 bg-destructive/[0.05] p-4 text-xs">
                  <p className="font-medium text-destructive">{state.error}</p>
                  {widgetId ? (
                    <button
                      type="button"
                      onClick={() => void fetchDetail(widgetId, rangePreset, true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-3.5 font-semibold"
                    >
                      <RefreshCw className="size-3.5" aria-hidden />
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : isReady && state.detail ? (
                <DetailBody detail={state.detail} />
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] px-6 py-4">
              {widgetId ? (
                <button
                  type="button"
                  onClick={() => void fetchDetail(widgetId, rangePreset, true)}
                  disabled={state.loading}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] px-4 text-xs font-semibold hover:bg-[var(--color-field)] disabled:opacity-50"
                >
                  <RefreshCw className="size-3.5" aria-hidden />
                  Refresh
                </button>
              ) : <span />}
              <AppLink
                href={meta.sourceHref}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--color-forest)] px-5 text-xs font-semibold text-white hover:opacity-95"
              >
                <span>Open {meta.sourceLabel}</span>
                <ArrowUpRight className="size-3.5" aria-hidden />
              </AppLink>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
