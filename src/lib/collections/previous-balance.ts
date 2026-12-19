/**
 * Itemized previous balances per month for Collections receivables and recurring plans.
 *
 * Each entry targets a specific past month (`YYYY-MM`, strictly earlier than the
 * invoice/billing month). The summed `previousBalance` column remains on Receivable,
 * CollectionInvoice, and RecurringPlan so totals, boards, and reports stay fast and
 * backward compatible; `previousBalanceItems` stores the per-month breakdown.
 */

export type PreviousBalanceItem = {
  /** Billing month in `YYYY-MM` format, strictly before the current/invoice month. */
  month: string;
  /** Positive PKR amount owed for that month. */
  amount: number;
  /**
   * Service billed for that month. Empty or absent means the same service as the current charge.
   * Stored inside the JSONB breakdown, so no column change is needed.
   */
  service?: string;
};

/** Longest service name accepted for one previous-balance month. */
export const PREVIOUS_BALANCE_SERVICE_MAX = 160;

/** Trimmed service text (capped), or "" when blank or not a string. */
export function cleanPreviousBalanceService(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, PREVIOUS_BALANCE_SERVICE_MAX) : "";
}

const YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function roundPkr(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Shifts a `YYYY-MM` string by `deltaMonths` (positive or negative). */
export function shiftYearMonth(ym: string, deltaMonths: number): string {
  if (!YM_RE.test(ym)) return ym;
  const year = Number(ym.slice(0, 4));
  const monthIndex = Number(ym.slice(5, 7)) - 1;
  const total = year * 12 + monthIndex + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth + 1).padStart(2, "0")}`;
}

/** True when `month` is a valid `YYYY-MM` strictly earlier than `referenceMonth`. */
export function isValidPreviousBalanceMonth(month: string, referenceMonth: string): boolean {
  if (!YM_RE.test(month) || !YM_RE.test(referenceMonth)) return false;
  return month < referenceMonth;
}

/** Formats `YYYY-MM` as `"December 2026"` (long) or `"Dec 2026"` (short). */
export function formatPreviousBalanceMonth(month: string, style: "long" | "short" = "long"): string {
  if (!YM_RE.test(month)) return month;
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  return new Intl.DateTimeFormat("en-US", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndex, 1)));
}

/**
 * Returns `count` selectable past months strictly before `referenceMonth`, newest first.
 * Excludes `referenceMonth` itself and all future months.
 */
export function previousMonthOptions(
  referenceMonth: string,
  count = 24,
): Array<{ value: string; label: string; shortLabel: string }> {
  if (!YM_RE.test(referenceMonth)) return [];
  const options: Array<{ value: string; label: string; shortLabel: string }> = [];
  for (let i = 1; i <= count; i += 1) {
    const value = shiftYearMonth(referenceMonth, -i);
    options.push({
      value,
      label: formatPreviousBalanceMonth(value, "long"),
      shortLabel: formatPreviousBalanceMonth(value, "short"),
    });
  }
  return options;
}

/**
 * Parses and normalizes an untrusted JSONB / input array into sorted, deduplicated
 * `PreviousBalanceItem[]` (newest month first, positive amounts only).
 */
export function normalizePreviousBalanceItems(raw: unknown): PreviousBalanceItem[] {
  if (!Array.isArray(raw)) return [];
  const byMonth = new Map<string, { amount: number; service: string }>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const month = typeof rec.month === "string" ? rec.month.trim() : "";
    const amount = roundPkr(Number(rec.amount));
    if (!YM_RE.test(month) || !Number.isFinite(amount) || amount <= 0) continue;
    const service = cleanPreviousBalanceService(rec.service);
    const prev = byMonth.get(month);
    byMonth.set(month, {
      amount: roundPkr((prev?.amount ?? 0) + amount),
      service: prev?.service || service,
    });
  }
  return Array.from(byMonth.entries())
    .map(([month, { amount, service }]) => (service ? { month, amount, service } : { month, amount }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

export function sumPreviousBalanceItems(items: PreviousBalanceItem[]): number {
  return roundPkr(items.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0));
}

/**
 * Validates raw user-submitted previous balance rows against `referenceMonth`.
 * Rejects current/future months, invalid months, non-positive amounts, and duplicate months.
 */
export function validatePreviousBalanceItems(
  raw: unknown,
  referenceMonth: string,
): { ok: true; items: PreviousBalanceItem[]; total: number } | { ok: false; message: string } {
  if (raw == null) return { ok: true, items: [], total: 0 };
  if (!Array.isArray(raw)) {
    return { ok: false, message: "Previous balance breakdown must be a list." };
  }
  const seen = new Set<string>();
  const items: PreviousBalanceItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") {
      return { ok: false, message: "Each previous balance entry must include a month and amount." };
    }
    const rec = entry as Record<string, unknown>;
    const month = typeof rec.month === "string" ? rec.month.trim() : "";
    const amount = roundPkr(Number(rec.amount));
    if (!YM_RE.test(month)) {
      return { ok: false, message: "Select a valid month for each previous balance." };
    }
    if (YM_RE.test(referenceMonth) && !isValidPreviousBalanceMonth(month, referenceMonth)) {
      return {
        ok: false,
        message: `Previous balance month must be before ${formatPreviousBalanceMonth(referenceMonth, "long")}.`,
      };
    }
    if (seen.has(month)) {
      return {
        ok: false,
        message: `${formatPreviousBalanceMonth(month, "long")} is listed more than once.`,
      };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        ok: false,
        message: `Enter an amount greater than 0 for ${formatPreviousBalanceMonth(month, "long")}.`,
      };
    }
    if (typeof rec.service === "string" && rec.service.trim().length > PREVIOUS_BALANCE_SERVICE_MAX) {
      return {
        ok: false,
        message: `Service for ${formatPreviousBalanceMonth(month, "long")} must be ${PREVIOUS_BALANCE_SERVICE_MAX} characters or fewer.`,
      };
    }
    const service = cleanPreviousBalanceService(rec.service);
    seen.add(month);
    items.push(service ? { month, amount, service } : { month, amount });
  }
  items.sort((a, b) => b.month.localeCompare(a.month));
  return { ok: true, items, total: sumPreviousBalanceItems(items) };
}

/** Keeps the breakdown only when it adds up to `total`; otherwise drops it so the invoice shows the single total. */
export function fitPreviousBalanceItems(items: PreviousBalanceItem[], total: number): PreviousBalanceItem[] {
  return Math.abs(sumPreviousBalanceItems(items) - roundPkr(total)) < 0.005 ? items : [];
}

function fmtPkrNum(n: number): string {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(Number(n) || 0);
}

/**
 * Builds the human-readable invoice note explaining previous month balance(s).
 * Returns empty string when there is no previous balance.
 */
export function formatPreviousBalanceNote(
  items: PreviousBalanceItem[] | undefined | null,
  fallbackTotal = 0,
): string {
  const normalized = normalizePreviousBalanceItems(items);
  if (normalized.length === 1) {
    const only = normalized[0]!;
    return `This invoice includes a previous balance for ${formatPreviousBalanceMonth(only.month, "long")} (PKR ${fmtPkrNum(only.amount)}).`;
  }
  if (normalized.length > 1) {
    const parts = normalized.map(
      (item) => `${formatPreviousBalanceMonth(item.month, "long")} (PKR ${fmtPkrNum(item.amount)})`,
    );
    const joined =
      parts.length === 2
        ? `${parts[0]} and ${parts[1]}`
        : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
    return `This invoice includes previous balances for ${joined}.`;
  }
  const total = Math.max(0, Number(fallbackTotal) || 0);
  if (total > 0) {
    return `This invoice includes a previous balance of PKR ${fmtPkrNum(total)}.`;
  }
  return "";
}

/**
 * Short summary for compact invoice banners (e.g. `"Includes previous balance for Dec 2026, Nov 2026 (PKR 15,000)"`).
 */
export function formatPreviousBalanceBanner(
  items: PreviousBalanceItem[] | undefined | null,
  total: number,
): string {
  const normalized = normalizePreviousBalanceItems(items);
  if (normalized.length > 0) {
    const months = normalized.map((i) => formatPreviousBalanceMonth(i.month, "short")).join(", ");
    return `Includes previous balance for ${months} (PKR ${fmtPkrNum(total)})`;
  }
  return `Includes previous balance PKR ${fmtPkrNum(total)}`;
}

/**
 * Builds the line-item description for a previous-month balance row in the invoice table, e.g.
 * `"Retainership Fee (Service period: October 2026)"`. The row's own service wins; when it is blank
 * the current charge's service is used. The renderer groups these rows under a "Previous balances" header.
 */
export function previousBalanceLineDescription(baseDescription: string, month: string, service?: string): string {
  const cleanedBase = baseDescription
    .replace(/\s*\(Service period:[^)]*\)\s*$/i, "")
    .trim();
  const title = cleanPreviousBalanceService(service) || cleanedBase;
  const period = formatPreviousBalanceMonth(month, "long");
  return `${title || "Previous balance"} (Service period: ${period})`;
}

/**
 * Formats previous balance months joined with ` + ` for the totals summary subtitle
 * (e.g. `"November + October + September + August"`, or `"Jan 2027 + Dec 2026"` when spanning years).
 */
export function formatPreviousBalanceMonthsSum(items: PreviousBalanceItem[] | undefined | null): string {
  const normalized = normalizePreviousBalanceItems(items);
  if (normalized.length === 0) return "";
  const years = new Set(normalized.map((i) => i.month.slice(0, 4)));
  if (years.size === 1) {
    return normalized
      .map((i) => {
        const year = Number(i.month.slice(0, 4));
        const monthIndex = Number(i.month.slice(5, 7)) - 1;
        return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
          new Date(Date.UTC(year, monthIndex, 1)),
        );
      })
      .join(" + ");
  }
  return normalized.map((i) => formatPreviousBalanceMonth(i.month, "short")).join(" + ");
}
