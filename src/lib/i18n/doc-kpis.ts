import type { DocListKpis, KpiSeries } from "@/components/document-list/document-list-kpis";
import type { TFunction } from "@/lib/i18n/types";

const LABEL_KEYS: Record<string, string> = {
  "Total sales": "kpi.totalSales",
  "Total purchases": "kpi.totalPurchases",
  "Total value": "kpi.totalValue",
  "Total invoices": "kpi.totalInvoices",
  Documents: "kpi.documents",
  Drafts: "kpi.drafts",
  "FBR fiscalized": "kpi.fbrFiscalized",
  Posted: "kpi.postedLabel",
  Total: "kpi.total",
  Invoices: "kpi.invoicesShort",
  Quotes: "kpi.quotesShort",
  Orders: "kpi.ordersShort",
  Challans: "kpi.challansShort",
  FBR: "kpi.fbrShort",
};

function localizeSeries(series: KpiSeries, t: TFunction): KpiSeries {
  const labelKey = LABEL_KEYS[series.label];
  const mobileKey = series.mobileLabel ? LABEL_KEYS[series.mobileLabel] : undefined;
  return {
    ...series,
    label: labelKey ? t(labelKey as import("@/lib/i18n/message-keys").MessageKey) : series.label,
    mobileLabel: mobileKey
      ? t(mobileKey as import("@/lib/i18n/message-keys").MessageKey)
      : series.mobileLabel,
  };
}

export function localizeDocListKpis(kpis: DocListKpis, t: TFunction): DocListKpis {
  return {
    hero: localizeSeries(kpis.hero, t),
    count: localizeSeries(kpis.count, t),
    posted: localizeSeries(kpis.posted, t),
    fourth: localizeSeries(kpis.fourth, t),
    mobileFourth: kpis.mobileFourth ? localizeSeries(kpis.mobileFourth, t) : undefined,
  };
}
