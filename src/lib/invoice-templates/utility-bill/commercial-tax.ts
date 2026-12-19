/**
 * Taxes on a commercial electricity / backup-generation bill, in the order they print:
 * GST, Extra Tax, Further Tax, Income Tax. Pure, shared by the form preview, the save and the print.
 *
 * Commercial consumers only. Industrial and domestic rules are not modelled.
 * Electricity duty, PTV fee and fuel-price adjustment are not modelled either; they count as
 * ordinary non-tax charges inside N.
 */

/** GST rate on the non-tax charges, in percent. */
export const COMMERCIAL_GST_PERCENT = 18;
/** Further tax rate for unregistered customers, in percent. */
export const COMMERCIAL_FURTHER_TAX_PERCENT = 4;

/**
 * Extra Tax slabs for UNREGISTERED customers. The slab N falls in sets one rate for the whole
 * base (not marginal). Upper bounds are inclusive.
 * TODO: verify against current FBR notification (source: 2021 FBR notification, SRO 1222).
 */
export const EXTRA_TAX_SLABS: readonly { upTo: number; percent: number }[] = [
  { upTo: 10_000, percent: 5 },
  { upTo: 20_000, percent: 7 },
  { upTo: 30_000, percent: 10 },
  { upTo: 40_000, percent: 12 },
  { upTo: 50_000, percent: 15 },
  { upTo: Infinity, percent: 17 },
];

/**
 * Income tax (advance tax, Section 235) on the gross bill G, as a fixed-plus-percentage schedule.
 * The 10% slab is 10% of the amount ABOVE 500 (not 10% of the whole bill).
 */
export const INCOME_TAX_SLABS = {
  exemptUpTo: 500,
  middleUpTo: 20_000,
  middlePercent: 10,
  /** 10% x (20,000 - 500), so the slabs join without a jump at 20,000. */
  fixedAbove: 1_950,
  topPercent: 12,
} as const;

/** Rounds to the nearest whole rupee, halves up (amounts here are never negative). */
export function roundHalfUp(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value + 0.5 + 1e-9);
}

/** Extra tax rate (percent) for a base amount N. */
export function extraTaxPercentFor(nonTaxCharges: number): number {
  const n = Math.max(nonTaxCharges, 0);
  return (EXTRA_TAX_SLABS.find((slab) => n <= slab.upTo) ?? EXTRA_TAX_SLABS[EXTRA_TAX_SLABS.length - 1]).percent;
}

/** Unrounded income tax on the gross bill G. */
export function incomeTaxOnGross(gross: number): number {
  const g = Math.max(gross, 0);
  const s = INCOME_TAX_SLABS;
  if (g <= s.exemptUpTo) return 0;
  if (g <= s.middleUpTo) return ((g - s.exemptUpTo) * s.middlePercent) / 100;
  return s.fixedAbove + ((g - s.middleUpTo) * s.topPercent) / 100;
}

export type CommercialTaxInput = {
  /** N: energy charges plus any other non-tax charges. */
  nonTaxCharges: number;
  /** Not sales-tax registered and not on the FBR Active Taxpayer List. */
  unregistered: boolean;
  /** GST percent of N. Defaults to 18. */
  gstPercent?: number;
  /** Further tax percent of N for unregistered customers. Defaults to 4. */
  furtherTaxPercent?: number;
  /** Amounts typed on the bill (whole rupees) replace the computed ones. Income tax is then taken on the resulting gross. */
  overrides?: { extraTax?: number; furtherTax?: number; incomeTax?: number };
};

export type CommercialTaxResult = {
  nonTaxCharges: number;
  gst: number;
  extraTax: number;
  furtherTax: number;
  /** G = N + GST + Extra Tax + Further Tax. */
  gross: number;
  incomeTax: number;
  currentBill: number;
  /** Extra tax slab rate that applied (0 for registered customers). */
  extraTaxPercent: number;
};

/**
 * Order: GST, Extra Tax and Further Tax are rounded to whole rupees, then Income Tax is taken
 * on the gross and rounded. The printed lines add up exactly to the current bill.
 */
export function computeCommercialTaxes(input: CommercialTaxInput): CommercialTaxResult {
  const n = Math.max(Number.isFinite(input.nonTaxCharges) ? input.nonTaxCharges : 0, 0);
  const gstPercent = input.gstPercent ?? COMMERCIAL_GST_PERCENT;
  const furtherPercent = input.furtherTaxPercent ?? COMMERCIAL_FURTHER_TAX_PERCENT;
  const o = input.overrides ?? {};

  const extraTaxPercent = input.unregistered ? extraTaxPercentFor(n) : 0;
  const gst = roundHalfUp((n * gstPercent) / 100);
  const extraTax = o.extraTax ?? (input.unregistered ? roundHalfUp((n * extraTaxPercent) / 100) : 0);
  const furtherTax = o.furtherTax ?? (input.unregistered ? roundHalfUp((n * furtherPercent) / 100) : 0);
  const gross = n + gst + extraTax + furtherTax;
  const incomeTax = o.incomeTax ?? roundHalfUp(incomeTaxOnGross(gross));

  return {
    nonTaxCharges: n,
    gst,
    extraTax,
    furtherTax,
    gross,
    incomeTax,
    currentBill: gross + incomeTax,
    extraTaxPercent,
  };
}
