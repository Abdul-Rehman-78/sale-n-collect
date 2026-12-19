"use client";

import { Wallet } from "lucide-react";
import { Kpi, KpiRow } from "@/components/ui/kpi";

export type BillingSummary = { outstanding: number; readyCount: number; overdueCount: number; blockedCount: number };

const n = (v: number) => v.toLocaleString("en-PK");
const money = (v: number) => v.toLocaleString("en-PK", { maximumFractionDigits: 0 });

/**
 * The four To-remind cards shared by WhatsApp and Email billing. Counts that describe the list stay
 * plain; only Overdue and Needs attention carry a tone, and only while above zero.
 */
export function BillingMetrics({
  summary,
  loading,
  monthly,
  readyLabel,
  readyCaption,
  blockedCaption,
}: {
  summary?: BillingSummary;
  loading: boolean;
  monthly?: boolean;
  readyLabel: string;
  readyCaption: string;
  blockedCaption: string;
}) {
  const state = loading && !summary ? "loading" : "default";
  const outstanding = <Kpi tone="hero" icon={Wallet} label="Outstanding" prefix="Rs" value={summary ? money(summary.outstanding) : "—"} caption={monthly ? "Monthly invoices" : "One-off invoices"} state={state} />;
  return (
    <div aria-busy={loading}>
      <KpiRow className="max-md:hidden">
        {outstanding}
        <Kpi tone="neutral" label={readyLabel} value={summary ? n(summary.readyCount) : "—"} caption={readyCaption} state={state} />
        <Kpi tone="risk" litWhen={summary?.overdueCount} label="Overdue invoices" value={summary ? n(summary.overdueCount) : "—"} caption="Past due" state={state} />
        <Kpi tone="warn" litWhen={summary?.blockedCount} label="Needs attention" value={summary ? n(summary.blockedCount) : "—"} caption={blockedCaption} state={state} />
      </KpiRow>
      <div className="flex flex-col gap-3 md:hidden">
        {outstanding}
        <div className="grid grid-cols-3 gap-3">
          <Kpi size="sm" align="center" tone="neutral" label="Ready" value={summary ? n(summary.readyCount) : "—"} state={state} />
          <Kpi size="sm" align="center" tone="risk" litWhen={summary?.overdueCount} label="Overdue" value={summary ? n(summary.overdueCount) : "—"} state={state} />
          <Kpi size="sm" align="center" tone="warn" litWhen={summary?.blockedCount} label="Attention" value={summary ? n(summary.blockedCount) : "—"} state={state} />
        </div>
      </div>
    </div>
  );
}
