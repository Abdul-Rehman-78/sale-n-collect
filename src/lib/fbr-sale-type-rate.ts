import type { LineInput } from "@/actions/documents";
import {
  isSro297SaleType,
  normalizeFbrSaleType,
  SRO_297_SALE_TYPE,
} from "@/lib/fbr-constants";
import { getScenarioFixture, uniqueScenarioSaleTypes } from "@/lib/fbr-scenarios";

export type SaleTypeRate = { saleType: string; rateId: string; rateDesc: string };

function defaultRateDescForSaleType(saleType: string) {
  if (saleType === "Exempt Goods") return "Exempt";
  if (saleType === "Goods at zero-rate") return "0%";
  if (saleType === "Goods at Reduced Rate") return "5%";
  if (saleType === SRO_297_SALE_TYPE || isSro297SaleType(saleType)) return "25%";
  if (saleType === "Services") return "5%";
  if (saleType === "Goods (FED in ST Mode)" || saleType === "Services (FED in ST Mode)") return "8%";
  return "18%";
}

/** DI / scenario defaults when PRAL SaleTypeToRate sync is missing or wrong (e.g. FED-in-ST only 18%). */
export function mergeSaleTypeRatesWithDefaults(apiRows: SaleTypeRate[]): SaleTypeRate[] {
  const merged = [...apiRows];
  const defaults = uniqueScenarioSaleTypes().map((saleType, index) => ({
    saleType,
    rateId: `di-default-${index + 1}`,
    rateDesc: defaultRateDescForSaleType(saleType),
  }));

  for (const d of defaults) {
    const norm = normalizeFbrSaleType(d.saleType);
    const matches = merged.filter((r) => normalizeFbrSaleType(r.saleType) === norm);
    if (!matches.length) {
      merged.push(d);
      continue;
    }
    const expectedDesc = d.rateDesc;
    const hasExpected = matches.some(
      (r) => r.rateDesc.trim() === expectedDesc || parseRateDescPercent(r.rateDesc) === parseRateDescPercent(expectedDesc)
    );
    if (!hasExpected) {
      merged.push({
        saleType: d.saleType,
        rateId: `di-${norm.replace(/\W+/g, "-").slice(0, 40)}-${expectedDesc.replace("%", "pct")}`,
        rateDesc: expectedDesc,
      });
    }
  }

  const sn017 = getScenarioFixture("SN017");
  if (sn017?.pralRateDesc?.trim()) {
    const norm = normalizeFbrSaleType(sn017.saleType);
    const hasComposite = merged.some(
      (r) => normalizeFbrSaleType(r.saleType) === norm && r.rateDesc.trim() === sn017.pralRateDesc!.trim()
    );
    if (!hasComposite) {
      merged.push({
        saleType: sn017.saleType,
        rateId: "di-sn017-pral-rate",
        rateDesc: sn017.pralRateDesc.trim(),
      });
    }
  }

  return merged;
}

function pickDefaultRateForSaleType(saleType: string, rates: SaleTypeRate[]) {
  if (!rates.length) return undefined;
  const norm = normalizeFbrSaleType(saleType);
  if (norm === "Goods (FED in ST Mode)") {
    const sn017 = getScenarioFixture("SN017");
    const composite = sn017?.pralRateDesc?.trim();
    if (composite) {
      const compositeRate = rates.find((r) => r.rateDesc.trim() === composite);
      if (compositeRate) return compositeRate;
    }
  }
  const expected = defaultRateDescForSaleType(norm);
  const exact = rates.find((r) => r.rateDesc.trim() === expected);
  if (exact) return exact;
  const expectedPct = parseRateDescPercent(expected);
  if (expectedPct !== null) {
    const byPct = rates.find((r) => parseRateDescPercent(r.rateDesc) === expectedPct);
    if (byPct) return byPct;
  }
  return rates[0];
}

export function isExemptSaleType(saleType?: string) {
  return saleType === "Exempt Goods";
}

export function isZeroRatedSaleType(saleType?: string) {
  return saleType === "Goods at zero-rate";
}

export function parseRateDescPercent(rateDesc?: string): number | null {
  if (!rateDesc?.trim() || /exempt/i.test(rateDesc)) return null;
  const m = rateDesc.match(/(\d+(?:\.\d+)?)\s*%/);
  if (m) {
    const pct = parseFloat(m[1]);
    return Number.isFinite(pct) ? pct : null;
  }
  const pct = parseFloat(rateDesc.replace("%", "").trim());
  return Number.isFinite(pct) ? pct : null;
}

/** e.g. `"18% and Rs. 80 per Liter"` → `80` */
export function parseRsPerUnitFromRateDesc(rateDesc?: string): number | null {
  if (!rateDesc?.trim()) return null;
  const m = rateDesc.match(/Rs\.?\s*(\d+(?:\.\d+)?)\s*per/i);
  if (!m) return null;
  const value = parseFloat(m[1]);
  return Number.isFinite(value) ? value : null;
}

/** PRAL FED-in-ST lines — `fedPayable` stays 0; tax goes in `salesTaxApplicable`. */
export function salesTaxApplicableForPralLine(input: {
  saleType?: string;
  taxRate: number;
  rateDesc?: string;
  valueSalesExcludingST: number;
  quantity: number;
  fedStRsPerUnit?: number | null;
  /** When set (SN017), mirror Sep 2026 sandbox: `value × (1 + ST%)` e.g. 100 → 118. */
  sandboxScenarioId?: string | null;
}): number {
  if (input.saleType === "Exempt Goods" || input.saleType === "Goods at zero-rate") return 0;
  const rsPerUnit = input.fedStRsPerUnit ?? parseRsPerUnitFromRateDesc(input.rateDesc) ?? 0;
  const pct = parseRateDescPercent(input.rateDesc ?? "") ?? input.taxRate;
  const hasComposite =
    rsPerUnit > 0 || (input.rateDesc && /Rs\.?\s*\d+/i.test(input.rateDesc) && /per/i.test(input.rateDesc));
  const fedStGoods = normalizeFbrSaleType(input.saleType || "") === "Goods (FED in ST Mode)";

  if (fedStGoods && hasComposite && input.sandboxScenarioId?.trim() === "SN017") {
    return Math.round(input.valueSalesExcludingST * (1 + pct / 100) * 100) / 100;
  }

  if (hasComposite) {
    const tax = input.valueSalesExcludingST * (pct / 100) + rsPerUnit * input.quantity;
    return Math.round(tax * 100) / 100;
  }
  return Math.round(input.valueSalesExcludingST * (input.taxRate / 100) * 100) / 100;
}

export function taxRateForSaleType(saleType: string, rateDesc?: string): number | null {
  if (isExemptSaleType(saleType) || isZeroRatedSaleType(saleType) || /exempt/i.test(rateDesc || "")) {
    return 0;
  }
  return parseRateDescPercent(rateDesc);
}

export function ratesForSaleType(saleTypeRates: SaleTypeRate[], saleType: string) {
  const norm = normalizeFbrSaleType(saleType);
  return saleTypeRates.filter((r) => normalizeFbrSaleType(r.saleType) === norm);
}

/** Apply FBR rate for a sale type and sync line tax % (0 for exempt/zero-rated per FBR). */
export function buildSaleTypeChangePatch(
  saleType: string,
  saleTypeRates: SaleTypeRate[],
  _line: Pick<LineInput, "taxRate">
): Partial<LineInput> {
  const rate = pickDefaultRateForSaleType(saleType, ratesForSaleType(saleTypeRates, saleType));
  const patch: Partial<LineInput> = {
    saleType,
    rateId: rate?.rateId ?? "",
    rateDesc: rate?.rateDesc ?? "",
  };
  const pct = taxRateForSaleType(saleType, rate?.rateDesc);
  if (pct !== null) patch.taxRate = pct;
  return patch;
}

export function buildRateIdChangePatch(
  rateId: string,
  rates: SaleTypeRate[],
  line: Pick<LineInput, "taxRate" | "saleType">
): Partial<LineInput> {
  const rate = rates.find((r) => r.rateId === rateId);
  const patch: Partial<LineInput> = {
    rateId: rate?.rateId || "",
    rateDesc: rate?.rateDesc || "",
  };
  const pct = taxRateForSaleType(line.saleType || "", rate?.rateDesc);
  if (pct !== null) patch.taxRate = pct;
  return patch;
}
