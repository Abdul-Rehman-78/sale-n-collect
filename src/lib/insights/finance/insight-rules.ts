import { documentHref } from "@/lib/document-routes";
import { pkr } from "@/lib/format";
import { countFailedFbr, isPostedDocument, isPurchaseSpendType } from "@/lib/analytics/cohorts";
import { buildPurchaseChainIndex, listOpenPostedPos } from "@/lib/analytics/document-chain";
import { aggregateFbrErrorCodes } from "@/lib/analytics/fbr-log-parse";
import type { Document, FbrSubmissionLog, Party } from "@/types/database";
import type { FinanceInsightItem, MonthlyPoint } from "./types";

export type InsightRuleContext = {
  purchases: Document[];
  sales: Document[];
  parties: Party[];
  fbrLogs: FbrSubmissionLog[];
  monthlyPurchases: MonthlyPoint[];
  vendorId: string | null;
  windowFrom: string;
  windowTo: string;
  cashBalance: number;
  payablesDue14: number;
};

function partyName(parties: Party[], id: string | null) {
  if (!id) return "Unknown";
  return parties.find((p) => p.id === id)?.name ?? "Vendor";
}

export function buildFinanceInsightItems(ctx: InsightRuleContext): FinanceInsightItem[] {
  const items: FinanceInsightItem[] = [];
  const chain = buildPurchaseChainIndex(ctx.purchases);
  const scopedPurchases = ctx.vendorId
    ? ctx.purchases.filter((d) => d.partyId === ctx.vendorId)
    : ctx.purchases;

  const months = ctx.monthlyPurchases;
  if (months.length >= 4) {
    const last = months[months.length - 1];
    const trail = months.slice(-4, -1);
    const avg = trail.reduce((s, m) => s + m.amount, 0) / trail.length;
    if (avg > 0 && last.amount > avg * 1.5) {
      const pct = Math.round(((last.amount - avg) / avg) * 100);
      items.push({
        id: "spend-spike",
        rule: "spend_spike",
        severity: "warning",
        headline: `${last.monthLabel} spend is ${pct}% above your trailing 3-month average (${pkr(last.amount)} vs avg ${pkr(avg)}).`,
        sparkline: months.map((m) => m.amount),
        ctaLabel: "View invoices",
        ctaHref: "/docs/purchase_invoice",
      });
    }
  }

  const vendorTotals = new Map<string, number>();
  let totalSpend = 0;
  for (const doc of scopedPurchases) {
    if (!isPostedDocument(doc) || !isPurchaseSpendType(doc.type)) continue;
    const key = doc.partyId || "unknown";
    vendorTotals.set(key, (vendorTotals.get(key) || 0) + doc.grandTotal);
    totalSpend += doc.grandTotal;
  }
  if (totalSpend > 0) {
    const top = [...vendorTotals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] / totalSpend > 0.4) {
      const pct = Math.round((top[1] / totalSpend) * 100);
      items.push({
        id: `concentration-${top[0]}`,
        rule: "concentration",
        severity: "info",
        headline: `${partyName(ctx.parties, top[0])} is ${pct}% of purchases in this view (${pkr(top[1])} of ${pkr(totalSpend)}).`,
        ctaLabel: "View vendor",
        ctaHref: `/ai?vendor=${encodeURIComponent(top[0])}`,
      });
    }
  }

  const openPos = listOpenPostedPos(scopedPurchases, chain);
  const stalePo = openPos
    .filter((po) => {
      const expected = po.date;
      const age =
        (Date.now() - new Date(`${expected}T00:00:00`).getTime()) / 86400000;
      return age > 14;
    })
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (stalePo) {
    const ageDays = Math.max(
      0,
      Math.round((Date.now() - new Date(`${stalePo.date}T00:00:00`).getTime()) / 86400000)
    );
    items.push({
      id: `late-po-${stalePo.id}`,
      rule: "late_po",
      severity: "warning",
      headline: `${stalePo.number} is ${ageDays} days past order date without a posted GRN (${pkr(stalePo.grandTotal)}).`,
      ctaLabel: "View POs",
      ctaHref: documentHref("purchase_order", stalePo),
    });
  }

  const overduePi = scopedPurchases.filter((d) => {
    if (!isPostedDocument(d) || !isPurchaseSpendType(d.type)) return false;
    const due = addDays(d.date, 30);
    return due < ctx.windowTo && d.date <= ctx.windowTo;
  });
  const overdueTotal = overduePi.reduce((s, d) => s + d.grandTotal, 0);
  if (overdueTotal > 0) {
    const topVendor = overduePi[0]?.partyId;
    items.push({
      id: "overdue-payables",
      rule: "overdue",
      severity: "danger",
      headline: `${pkr(overdueTotal)} in posted bills older than 30 days${topVendor ? ` (incl. ${partyName(ctx.parties, topVendor)})` : ""}.`,
      ctaLabel: "Fix now",
      ctaHref: "/docs/purchase_invoice",
    });
  }

  if (ctx.payablesDue14 > ctx.cashBalance && ctx.payablesDue14 > 0) {
    items.push({
      id: "cash-crunch",
      rule: "cash_crunch",
      severity: "warning",
      headline: `Payables due in the next 14 days (${pkr(ctx.payablesDue14)}) exceed recorded cash (${pkr(ctx.cashBalance)}).`,
      ctaLabel: "Schedule",
      ctaHref: "/cash/payments",
    });
  }

  const failed = countFailedFbr(ctx.sales);
  if (failed > 0) {
    const failedIds = new Set(ctx.sales.filter((d) => d.fbrStatus === "failed").map((d) => d.id));
    const errors = aggregateFbrErrorCodes(ctx.fbrLogs, failedIds);
    const code = errors[0]?.code ?? "—";
    items.push({
      id: "fbr-failure",
      rule: "fbr_failure",
      severity: "danger",
      headline: `${failed} invoice${failed === 1 ? "" : "s"} failed FBR${code !== "—" ? ` (code ${code})` : ""}.`,
      ctaLabel: "Fix now",
      ctaHref: "/docs/sale_invoice?fbr=failed",
    });
  }

  return items.slice(0, 8);
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
