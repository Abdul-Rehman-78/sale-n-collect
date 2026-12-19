import { addDaysIso, todayIso } from "@/lib/format";
import {
  countPostedFbrBacklog,
  countFailedFbr,
  isPostedDocument,
  isPurchasePoType,
} from "@/lib/analytics/cohorts";
import { buildPurchaseChainIndex, isGrnWithoutPostedPi, isOpenPostedPo } from "@/lib/analytics/document-chain";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import type { Document } from "@/types/database";

export type InsightsAlert = {
  id: string;
  severity: "info" | "warning" | "danger";
  message: string;
  href?: string;
};

const MAX_ALERTS = 7;

export function buildInsightsAlerts({
  sales,
  purchases,
  perms,
  today = todayIso(),
}: {
  sales: Document[];
  purchases: Document[];
  perms: InsightsPermissionSnapshot;
  today?: string;
}): InsightsAlert[] {
  const alerts: InsightsAlert[] = [];
  const chain = buildPurchaseChainIndex(purchases);
  const staleCutoff = addDaysIso(today, -30);

  if (perms.canViewSales) {
    const backlog = countPostedFbrBacklog(sales);
    const failed = countFailedFbr(sales);
    const awaiting = Math.max(0, backlog - failed);
    if (failed > 0 || awaiting > 0) {
      const parts: string[] = [];
      if (failed > 0) {
        parts.push(`${failed} failed FBR`);
      }
      if (awaiting > 0) {
        parts.push(`${awaiting} awaiting fiscalization`);
      }
      alerts.push({
        id: "fbr-queue",
        severity: failed > 0 ? "danger" : "info",
        message: `FBR (all open): ${parts.join(" · ")}.`,
        href: failed > 0 ? "/docs/sale_invoice?fbr=failed" : "/docs/sale_invoice",
      });
    }
    const agingBacklog = sales.filter(
      (d) => d.status === "posted" && d.fbrStatus !== "fiscalized" && d.fbrStatus !== "cancelled" && d.date <= staleCutoff
    );
    if (agingBacklog.length > 0 && backlog > 0) {
      alerts.push({
        id: "fbr-aging",
        severity: "warning",
        message: `${agingBacklog.length} posted invoice${agingBacklog.length === 1 ? "" : "s"} older than 30 days still awaiting FBR.`,
        href: "/docs/sale_invoice",
      });
    }
  }

  if (perms.canViewPurchases) {
    const openPos = purchases.filter((d) => isOpenPostedPo(d, chain));
    const oldOpenPos = openPos.filter((d) => d.date <= staleCutoff);
    if (oldOpenPos.length > 0) {
      alerts.push({
        id: "po-stale",
        severity: "warning",
        message: `${oldOpenPos.length} posted purchase order${oldOpenPos.length === 1 ? "" : "s"} open more than 30 days without a GRN.`,
        href: perms.canViewPurchases ? "/docs/purchase_order" : undefined,
      });
    }

    const draftPos = purchases.filter((d) => isPurchasePoType(d.type) && d.status === "draft" && d.date <= staleCutoff);
    if (draftPos.length > 0) {
      alerts.push({
        id: "po-draft-aging",
        severity: "info",
        message: `${draftPos.length} draft purchase order${draftPos.length === 1 ? "" : "s"} older than 30 days.`,
        href: "/docs/purchase_order",
      });
    }

    const grnNoPi = purchases.filter((d) => isGrnWithoutPostedPi(d, chain));
    const staleGrn = grnNoPi.filter((d) => isPostedDocument(d) && d.date <= addDaysIso(today, -14));
    if (staleGrn.length > 0) {
      alerts.push({
        id: "grn-no-pi",
        severity: "warning",
        message: `${staleGrn.length} posted GRN${staleGrn.length === 1 ? "" : "s"} without a posted purchase invoice (14+ days).`,
        href: "/docs/goods_receipt",
      });
    }
  }

  return alerts.slice(0, MAX_ALERTS);
}
