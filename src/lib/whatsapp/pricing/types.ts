export type WhatsAppCostSource = "meta_actual" | "meta_volume_estimated" | "erp_estimated";

export type WhatsAppPricingCategory = "utility" | "marketing" | "authentication" | "service";

export type WhatsAppDailyCostPoint = {
  day: number;
  date: string;
  label: string;
  actualCost: number | null;
  projectedCost: number | null;
  cumulativeActual: number | null;
  cumulativeProjected: number | null;
  billableCount: number;
  freeCount: number;
  failedCount: number;
  isProjected: boolean;
  isToday: boolean;
};

export type WhatsAppCategoryBreakdown = {
  category: WhatsAppPricingCategory;
  label: string;
  description: string;
  billableCount: number;
  freeCount: number;
  unitRateMin: number | null;
  unitRateMax: number | null;
  cost: number;
  sharePct: number;
};

export type WhatsAppCountryBreakdown = {
  countryCode: string;
  countryName: string;
  billableCount: number;
  freeCount: number;
  cost: number;
  sharePct: number;
};

export type WhatsAppCountryCategoryBreakdown = {
  countryCode: string;
  countryName: string;
  category: WhatsAppPricingCategory;
  label: string;
  billableCount: number;
  freeCount: number;
  cost: number;
  sharePct: number;
};

export type WhatsAppRateCardRow = {
  countryCode: string;
  countryName: string;
  prefix: string;
  marketing: number;
  utility: number;
  authentication: number;
  service: number;
};

export type WhatsAppMonthlyCostReport = {
  month: string;
  monthLabel: string;
  isCurrentMonth: boolean;
  timeZone: "Asia/Karachi";
  selectableMonths: Array<{ value: string; label: string; isCurrent: boolean }>;
  currency: string;
  usdToPkrRate: number;
  exchangeRateSource: "company" | "default";
  intlTaxPct: number;
  intlTaxSource: "company" | "default";
  source: WhatsAppCostSource;
  accountSource: "own" | "platform";
  displayPhoneNumber: string;
  wabaScope: "phone_filtered" | "waba_wide" | "tenant_local";
  metaFallbackReason: string | null;
  costToDate: number;
  projectedMonthTotal: number;
  projectedRemaining: number;
  dailyRunRate: number;
  previousMonth: {
    month: string;
    monthLabel: string;
    totalCost: number;
    billableCount: number;
    deltaPct: number | null;
  } | null;
  elapsedDays: number;
  totalDaysInMonth: number;
  dayOfMonth: number;
  earlyMonthEstimate: boolean;
  totals: {
    billable: number;
    free: number;
    failed: number;
    unconfirmedSent: number;
    totalSent: number;
  };
  freeServiceAllowance: {
    used: number;
    limit: number;
  };
  dailySeries: WhatsAppDailyCostPoint[];
  byCategory: WhatsAppCategoryBreakdown[];
  byCountry: WhatsAppCountryBreakdown[];
  byCountryCategory: WhatsAppCountryCategoryBreakdown[];
  rateCardEffectiveDate: string;
  fetchedAt: string;
  cached: boolean;
};
