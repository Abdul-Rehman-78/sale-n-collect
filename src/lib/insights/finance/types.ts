import type { FinancialYear } from "@/types/database";

export type FinancePeriodKind = "month" | "quarter" | "ytd" | "custom";
export type FinanceCompareMode = "prior_period" | "prior_year";
export type FinanceTrendType = "sales" | "purchases";
export type FinanceDetailTab = "pos" | "invoices" | "payments";

export type FinanceFilters = {
  vendorId: string | null;
  fyId: string | null;
  period: FinancePeriodKind;
  month: string | null;
  from: string | null;
  to: string | null;
  compare: FinanceCompareMode;
  trendType: FinanceTrendType;
  selectedMonth: string | null;
  agingBucket: string | null;
  detailTab: FinanceDetailTab;
};

export type VendorRailItem = {
  id: string;
  name: string;
  ytdSpend: number;
  ytdSpendLabel: string;
  deltaPct: number | null;
  openPoCount: number;
  overdueAmount: number;
  overdueLabel: string;
};

export type FinanceKpiKey =
  | "purchases"
  | "openPos"
  | "payable"
  | "overdue"
  | "sales"
  | "fiscalization"
  | "fbrAwaiting"
  | "fbrFailed";

/** Comparison against the prior period (or same period last year). */
export type FinanceDelta = {
  direction: "up" | "down" | "flat" | "new" | "none";
  pct: number | null;
  unit: "%" | " pts";
  comparedTo: string;
};

export type FinanceKpi = {
  key: FinanceKpiKey;
  title: string;
  value: number;
  valueLabel: string;
  deltaPct: number | null;
  deltaLabel: string;
  sparkline: number[];
  tone: "lime" | "violet" | "white" | "ink";
  /** Structured comparison for the UI (arrow, colour, basis). */
  delta?: FinanceDelta;
  /** period = counted for the selected FY/period; queue = open work across all periods. */
  scope?: "period" | "queue";
  /** Drill-down destination for queue KPIs (sale invoice list with matching filter). */
  href?: string;
  /** Short explanation of what the number includes. */
  footnote?: string;
};

export type FinanceInsightItem = {
  id: string;
  rule: string;
  severity: "info" | "warning" | "danger";
  headline: string;
  sparkline?: number[];
  ctaLabel: string;
  ctaHref: string;
};

export type MonthlyPoint = {
  month: string;
  monthLabel: string;
  amount: number;
  payments: number;
  docCount: number;
  /** Same month last year (only populated when compare = vs last year). */
  compareAmount?: number;
  /** Month has not started yet: render as placeholder, not as a zero bar. */
  future?: boolean;
  /**
   * Rate for the month, in percent (0–100+). Sales: fiscalized ÷ posted eligible.
   * Purchases: payments ÷ net purchases. Null when there is nothing to divide.
   */
  rate?: number | null;
  /** Sales only: posted eligible invoices in the month. */
  fiscalEligible?: number;
  /** Sales only: fiscalized invoices in the month. */
  fiscalized?: number;
};

export type FinanceCoverage = {
  fyName: string;
  periodLabel: string;
  periodFrom: string;
  periodTo: string;
  isCurrentFy: boolean;
  postedInvoicesInPeriod: number;
  postedInvoicesAllTime: number;
  latestPostedSaleDate: string | null;
};

export type AgingBucket = {
  bucket: string;
  label: string;
  amount: number;
  count: number;
};

export type FbrFunnelData = {
  posted: number;
  fiscalized: number;
  awaiting: number;
  failed: number;
  topErrors: { code: string; count: number; sampleMessage: string }[];
};

export type FbrQueueInvoiceRow = {
  id: string;
  number: string;
  date: string;
  partyName: string;
  href: string;
};

export type FbrQueueCodeItem = {
  code: string;
  title: string;
  meaning: string;
  nextStep: string;
  invoiceCount: number;
  sampleMessage: string;
  invoices: FbrQueueInvoiceRow[];
  moreCount: number;
};

/** Open FBR failures grouped by the PRAL code in each invoice's latest attempt. */
export type FbrQueue = {
  failed: number;
  codes: FbrQueueCodeItem[];
  noCode: {
    title: string;
    meaning: string;
    nextStep: string;
    invoiceCount: number;
    invoices: FbrQueueInvoiceRow[];
    moreCount: number;
    retryable: boolean;
  } | null;
};

export type PoPipelineStage = {
  stage: string;
  label: string;
  count: number;
  value: number;
};

export type FinanceTableRow = {
  id: string;
  type: string;
  number: string;
  date: string;
  partyName: string;
  amount: number;
  amountLabel: string;
  status: string;
  href: string;
};

export type PartyFilterOption = { id: string; name: string };

export type FinanceOverviewResponse = {
  asOf: string;
  currency: "PKR";
  filters: FinanceFilters;
  fy: Pick<FinancialYear, "id" | "name" | "startDate" | "endDate"> | null;
  /** Dropdown options for vendor (purchases) or customer (sales) filter */
  partyFilterOptions: PartyFilterOption[];
  vendors: VendorRailItem[];
  kpis: FinanceKpi[];
  insights: FinanceInsightItem[];
  monthly: MonthlyPoint[];
  topVendors: { vendorId: string; name: string; amount: number; amountLabel: string }[];
  /** Sum of every ranked party (net of returns for purchases). Supplier shares are measured against this. */
  topPartyTotal: number;
  /** Number of parties in the full ranking; `topVendors` is only the first slice. */
  topPartyCount: number;
  aging: AgingBucket[];
  fbr: FbrFunnelData | null;
  /** Open FBR queue (all periods) for the FBR queue card. */
  fbrQueue?: FbrQueue | null;
  poPipeline: PoPipelineStage[];
  releasedNotReceived: { number: string; vendor: string; ageDays: number; valueLabel: string; href: string }[];
  tableRows: FinanceTableRow[];
  dataNote: string;
  mock: boolean;
  /** What the selected period covers and how many posted sales it contains. */
  coverage?: FinanceCoverage | null;
};

export type SavedFinanceView = {
  id: string;
  name: string;
  filters: Partial<FinanceFilters>;
  createdAt: string;
};
