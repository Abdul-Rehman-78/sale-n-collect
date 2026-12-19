import type { DocumentListRow } from "@/actions/documents";
import { buildDocumentKpis, type SparkPoint } from "@/components/document-list/document-list-kpis";

export type { SparkPoint };

export type SaleInvoiceKpiMetric = {
  display: string;
  series: SparkPoint[];
};

export type SaleInvoiceKpiMetrics = {
  periodLabel: string;
  total: SaleInvoiceKpiMetric;
  posted: SaleInvoiceKpiMetric;
  fiscalized: SaleInvoiceKpiMetric;
  salesValue: SaleInvoiceKpiMetric;
};

export function buildSaleInvoiceKpiMetrics(rows: DocumentListRow[]): SaleInvoiceKpiMetrics {
  const kpis = buildDocumentKpis(rows, "sale");
  return {
    periodLabel: "Last 28 days",
    total: { display: kpis.count.value, series: kpis.count.series },
    posted: { display: kpis.posted.value, series: kpis.posted.series },
    fiscalized: { display: kpis.fourth.value, series: kpis.fourth.series },
    salesValue: { display: kpis.hero.value, series: kpis.hero.series },
  };
}
