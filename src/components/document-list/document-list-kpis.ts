import type { DocumentListRow } from "@/actions/documents";
import { addDaysIso, pkr, todayIso } from "@/lib/format";

export type SparkPoint = { value: number };

const SPARK_POINTS = 28;
const PERIOD_DAYS = 28;

export type KpiSeries = {
  label: string;
  /** Optional shorter label for mobile stacked cards only (desktop uses `label`) */
  mobileLabel?: string;
  value: string;
  /** Raw amount for money cards, so the UI can format it with the shared "Rs" prefix */
  amount?: number;
  series: SparkPoint[];
};

export type DocListKpis = {
  hero: KpiSeries;
  count: KpiSeries;
  posted: KpiSeries;
  fourth: KpiSeries;
  /** Mobile stacked third card when it should differ from desktop `fourth` (e.g. non-fiscal sales docs). */
  mobileFourth?: KpiSeries;
};

export type DocListKpiOptions = {
  /** Sales docs that fiscalize show FBR in the third card; others show drafts. Default: sale → FBR. */
  fbr?: boolean;
  /** Mobile-only count card label (desktop keeps `count.label`). */
  mobileCountLabel?: string;
};

function lastDays(count: number): string[] {
  const today = todayIso();
  return Array.from({ length: count }, (_, i) => addDaysIso(today, -(count - 1 - i)));
}

function countSeries(rows: DocumentListRow[], days: string[], pred: (row: DocumentListRow) => boolean): SparkPoint[] {
  return days.map((day) => ({
    value: rows.filter((row) => row.date === day && pred(row)).length,
  }));
}

export function buildDocumentKpis(
  rows: DocumentListRow[],
  kind: "sale" | "purchase" | "register",
  options?: DocListKpiOptions,
): DocListKpis {
  const showFbr = kind === "sale" && options?.fbr !== false;
  const active = rows.filter((row) => !row.cancelled);
  const days = lastDays(SPARK_POINTS);
  const posted = active.filter((row) => row.status === "posted");
  const postedValue = posted.reduce((sum, row) => sum + row.grandTotal, 0);
  const valueSeries: SparkPoint[] = days.map((day) => ({
    value: posted.filter((row) => row.date === day).reduce((sum, row) => sum + row.grandTotal, 0),
  }));

  const heroLabel = kind === "sale" ? "Total sales" : kind === "purchase" ? "Total purchases" : "Total value";
  const countLabel = kind === "sale" ? "Total invoices" : "Documents";
  const draftsKpi = {
    label: "Drafts",
    value: rows.filter((row) => row.status === "draft").length.toLocaleString("en-PK"),
    series: countSeries(rows, days, (row) => row.status === "draft"),
  };
  const fourth =
    showFbr
      ? {
          label: "FBR fiscalized",
          mobileLabel: "FBR",
          value: active.filter((row) => row.fbrStatus === "fiscalized").length.toLocaleString("en-PK"),
          series: countSeries(active, days, (row) => row.fbrStatus === "fiscalized"),
        }
      : {
          label: "Drafts",
          value: rows.filter((row) => row.status === "draft").length.toLocaleString("en-PK"),
          series: countSeries(rows, days, (row) => row.status === "draft"),
        };

  return {
    hero: {
      label: heroLabel,
      value: pkr(postedValue),
      amount: postedValue,
      series: valueSeries,
    },
    count: {
      label: countLabel,
      mobileLabel: options?.mobileCountLabel ?? (kind === "sale" ? "Invoices" : undefined),
      value: rows.length.toLocaleString("en-PK"),
      series: countSeries(active, days, () => true),
    },
    posted: {
      label: "Posted",
      value: posted.length.toLocaleString("en-PK"),
      series: countSeries(active, days, (row) => row.status === "posted"),
    },
    fourth,
    // Non-fiscal sales docs: keep desktop `fourth` (FBR) but show drafts on mobile.
    mobileFourth: kind === "sale" && !showFbr ? draftsKpi : undefined,
  };
}

export const DOCUMENT_KPI_PERIOD = `Last ${PERIOD_DAYS} days`;
