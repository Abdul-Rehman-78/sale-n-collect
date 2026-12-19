import type { WhatsAppPricingCategory, WhatsAppRateCardRow } from "./types";

export const WHATSAPP_RATE_CARD_EFFECTIVE_DATE = "2026-10-01";
export const FREE_SERVICE_MESSAGES_PER_MONTH = 1000;
export const DEFAULT_USD_TO_PKR_RATE = 278;
export const DEFAULT_INTL_TXN_TAX_PCT = 8;
export const WHATSAPP_COST_EXCHANGE_RATE_SETTING_KEY = "whatsapp_cost_usd_pkr_rate";
export const WHATSAPP_COST_INTL_TAX_PCT_SETTING_KEY = "whatsapp_cost_intl_tax_pct";

export const WHATSAPP_CATEGORY_META: Record<
  WhatsAppPricingCategory,
  { label: string; description: string }
> = {
  utility: {
    label: "Utility",
    description: "Invoices, payment reminders, receipts, and ERP alerts",
  },
  marketing: {
    label: "Marketing",
    description: "Promotional templates and referral thank-you templates",
  },
  authentication: {
    label: "Authentication",
    description: "One-time passcodes and verification templates",
  },
  service: {
    label: "Service",
    description: "Free-form inbox and AI replies inside 24h window (1,000/mo free)",
  },
};

export const WHATSAPP_RATE_CARD_ROWS: WhatsAppRateCardRow[] = [
  { countryCode: "PK", countryName: "Pakistan", prefix: "+92", marketing: 0.0473, utility: 0.015, authentication: 0.015, service: 0.015 },
  { countryCode: "SA", countryName: "Saudi Arabia", prefix: "+966", marketing: 0.0576, utility: 0.0107, authentication: 0.0107, service: 0.0107 },
  { countryCode: "AE", countryName: "United Arab Emirates", prefix: "+971", marketing: 0.0576, utility: 0.0157, authentication: 0.0157, service: 0.0157 },
  { countryCode: "GB", countryName: "United Kingdom", prefix: "+44", marketing: 0.0635, utility: 0.022, authentication: 0.022, service: 0.022 },
  { countryCode: "US", countryName: "United States & Canada", prefix: "+1", marketing: 0.025, utility: 0.0034, authentication: 0.0034, service: 0.0034 },
  { countryCode: "IN", countryName: "India", prefix: "+91", marketing: 0.0107, utility: 0.0014, authentication: 0.0014, service: 0.0014 },
  { countryCode: "APAC", countryName: "Rest of Asia Pacific", prefix: "+60/+61/+65", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  { countryCode: "OTHER", countryName: "Rest of World", prefix: "Other", marketing: 0.0604, utility: 0.015, authentication: 0.015, service: 0.015 },
];

type CountryRateEntry = {
  countryName: string;
  marketing: number;
  utility: number;
  authentication: number;
  service: number;
};

export const META_USD_RATE_CARD: Record<string, CountryRateEntry> = {
  PK: { countryName: "Pakistan", marketing: 0.0473, utility: 0.015, authentication: 0.015, service: 0.015 },
  SA: { countryName: "Saudi Arabia", marketing: 0.0576, utility: 0.0107, authentication: 0.0107, service: 0.0107 },
  AE: { countryName: "United Arab Emirates", marketing: 0.0576, utility: 0.0157, authentication: 0.0157, service: 0.0157 },
  QA: { countryName: "Qatar", marketing: 0.0576, utility: 0.0157, authentication: 0.0157, service: 0.0157 },
  KW: { countryName: "Kuwait", marketing: 0.0576, utility: 0.0157, authentication: 0.0157, service: 0.0157 },
  OM: { countryName: "Oman", marketing: 0.0576, utility: 0.0157, authentication: 0.0157, service: 0.0157 },
  BH: { countryName: "Bahrain", marketing: 0.0576, utility: 0.0157, authentication: 0.0157, service: 0.0157 },
  GB: { countryName: "United Kingdom", marketing: 0.0635, utility: 0.022, authentication: 0.022, service: 0.022 },
  US: { countryName: "United States", marketing: 0.025, utility: 0.0034, authentication: 0.0034, service: 0.0034 },
  CA: { countryName: "Canada", marketing: 0.025, utility: 0.0034, authentication: 0.0034, service: 0.0034 },
  IN: { countryName: "India", marketing: 0.0107, utility: 0.0014, authentication: 0.0014, service: 0.0014 },
  AU: { countryName: "Australia", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  SG: { countryName: "Singapore", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  MY: { countryName: "Malaysia", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  PH: { countryName: "Philippines", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  TH: { countryName: "Thailand", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  VN: { countryName: "Vietnam", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  NZ: { countryName: "New Zealand", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  APAC: { countryName: "Rest of Asia Pacific", marketing: 0.0842, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
  DE: { countryName: "Germany", marketing: 0.1365, utility: 0.055, authentication: 0.055, service: 0.055 },
  FR: { countryName: "France", marketing: 0.1365, utility: 0.055, authentication: 0.055, service: 0.055 },
  TR: { countryName: "Turkey", marketing: 0.0109, utility: 0.0053, authentication: 0.0053, service: 0.0053 },
  EG: { countryName: "Egypt", marketing: 0.0644, utility: 0.0036, authentication: 0.0036, service: 0.0036 },
  OTHER: { countryName: "Other markets", marketing: 0.0604, utility: 0.015, authentication: 0.015, service: 0.015 },
};

const CALLING_PREFIXES: Array<{ prefix: string; countryCode: string }> = [
  { prefix: "966", countryCode: "SA" },
  { prefix: "971", countryCode: "AE" },
  { prefix: "974", countryCode: "QA" },
  { prefix: "965", countryCode: "KW" },
  { prefix: "968", countryCode: "OM" },
  { prefix: "973", countryCode: "BH" },
  { prefix: "92", countryCode: "PK" },
  { prefix: "44", countryCode: "GB" },
  { prefix: "91", countryCode: "IN" },
  { prefix: "61", countryCode: "AU" },
  { prefix: "65", countryCode: "SG" },
  { prefix: "60", countryCode: "MY" },
  { prefix: "63", countryCode: "PH" },
  { prefix: "66", countryCode: "TH" },
  { prefix: "84", countryCode: "VN" },
  { prefix: "64", countryCode: "NZ" },
  { prefix: "49", countryCode: "DE" },
  { prefix: "33", countryCode: "FR" },
  { prefix: "90", countryCode: "TR" },
  { prefix: "20", countryCode: "EG" },
];

const regionNames =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function countryNameForIso(rawCode: string | null | undefined): string {
  const code = (rawCode ?? "").trim().toUpperCase();
  if (!code) return META_USD_RATE_CARD.OTHER.countryName;
  if (META_USD_RATE_CARD[code]) return META_USD_RATE_CARD[code].countryName;
  if (/^[A-Z]{2}$/.test(code) && regionNames) {
    return regionNames.of(code) ?? code;
  }
  return code;
}

export function countryFromPhone(phone: string | null | undefined): {
  countryCode: string;
  countryName: string;
} {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) {
    return { countryCode: "OTHER", countryName: META_USD_RATE_CARD.OTHER.countryName };
  }
  if (digits.startsWith("00") && digits.length > 4) {
    digits = digits.slice(2);
  }
  // Local Pakistani mobile number (03XXXXXXXXX)
  if (/^03\d{9}$/.test(digits)) {
    return { countryCode: "PK", countryName: META_USD_RATE_CARD.PK.countryName };
  }
  for (const item of CALLING_PREFIXES) {
    if (digits.startsWith(item.prefix)) {
      return {
        countryCode: item.countryCode,
        countryName: META_USD_RATE_CARD[item.countryCode]?.countryName ?? item.countryCode,
      };
    }
  }
  if (digits.startsWith("1") && digits.length === 11) {
    return { countryCode: "US", countryName: META_USD_RATE_CARD.US.countryName };
  }
  return { countryCode: "OTHER", countryName: META_USD_RATE_CARD.OTHER.countryName };
}

export function normalizeMetaCategory(raw: string | null | undefined): WhatsAppPricingCategory {
  const value = (raw ?? "").trim().toUpperCase();
  if (value.includes("MARKETING")) return "marketing";
  if (value.includes("AUTHENTICATION")) return "authentication";
  if (value.includes("SERVICE") || value.includes("REFERRAL")) return "service";
  return "utility";
}

export function categoryForTemplateName(
  templateName: string | null | undefined,
): WhatsAppPricingCategory {
  const name = (templateName ?? "").trim().toLowerCase();
  if (!name) return "service";
  if (name.includes("marketing") || name.includes("promo")) {
    return "marketing";
  }
  if (name.includes("auth") || name.includes("otp") || name.includes("verify")) {
    return "authentication";
  }
  return "utility";
}

export function rateForMessage(
  countryCode: string,
  category: WhatsAppPricingCategory,
): number {
  const code = (countryCode || "OTHER").toUpperCase();
  const entry = META_USD_RATE_CARD[code] ?? META_USD_RATE_CARD.OTHER;
  return entry[category];
}

export function formatUsdCost(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatUsdUnitRate(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(safe);
}

export function formatPkrCost(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  if (abs > 0 && abs < 10) {
    return `PKR ${safe.toLocaleString("en-PK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `PKR ${Math.round(safe).toLocaleString("en-PK")}`;
}

export function formatGenericCurrency(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency || "USD"} ${safe.toFixed(2)}`;
  }
}

export function convertCostAmounts(
  amount: number,
  currency: string,
  usdToPkrRate: number,
  intlTaxPct = 0,
): {
  primaryFormatted: string;
  secondaryFormatted: string | null;
  usdAmount: number | null;
  pkrAmount: number | null;
  pkrTaxAmount: number | null;
} {
  const code = (currency || "USD").trim().toUpperCase();
  const rate = Number.isFinite(usdToPkrRate) && usdToPkrRate > 0 ? usdToPkrRate : DEFAULT_USD_TO_PKR_RATE;
  const safeTaxPct = Number.isFinite(intlTaxPct) ? Math.max(0, intlTaxPct) : 0;
  const safe = Number.isFinite(amount) ? amount : 0;

  if (code === "USD") {
    const basePkrAmount = safe * rate;
    const pkrAmount = basePkrAmount * (1 + safeTaxPct / 100);
    const pkrTaxAmount = pkrAmount - basePkrAmount;
    return {
      primaryFormatted: formatUsdCost(safe),
      secondaryFormatted: formatPkrCost(pkrAmount),
      usdAmount: safe,
      pkrAmount,
      pkrTaxAmount,
    };
  }
  if (code === "PKR") {
    const usdAmount = safe / rate;
    return {
      primaryFormatted: formatPkrCost(safe),
      secondaryFormatted: formatUsdCost(usdAmount),
      usdAmount,
      pkrAmount: safe,
      pkrTaxAmount: 0,
    };
  }
  return {
    primaryFormatted: formatGenericCurrency(safe, code),
    secondaryFormatted: null,
    usdAmount: null,
    pkrAmount: null,
    pkrTaxAmount: null,
  };
}
