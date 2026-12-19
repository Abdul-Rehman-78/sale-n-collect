export type DateFormatPref = "text" | "numeric" | "iso";
export type NumberGroupingPref = "international" | "lakh";

export type RegionPrefs = {
  dateFormat: DateFormatPref;
  numberGrouping: NumberGroupingPref;
};

export const DEFAULT_REGION_PREFS: RegionPrefs = { dateFormat: "text", numberGrouping: "international" };
export const REGION_COOKIE = "jadeedx-region";

export function normalizeRegionPrefs(value: Partial<RegionPrefs> | null | undefined): RegionPrefs {
  const d = value?.dateFormat;
  const n = value?.numberGrouping;
  return {
    dateFormat: d === "numeric" || d === "iso" || d === "text" ? d : DEFAULT_REGION_PREFS.dateFormat,
    numberGrouping: n === "lakh" || n === "international" ? n : DEFAULT_REGION_PREFS.numberGrouping,
  };
}

export function serializeRegionPrefs(p: RegionPrefs) {
  return `${p.dateFormat}.${p.numberGrouping}`;
}

export function parseRegionPrefs(raw: string | null | undefined): RegionPrefs {
  const [dateFormat, numberGrouping] = (raw ?? "").split(".");
  return normalizeRegionPrefs({ dateFormat: dateFormat as DateFormatPref, numberGrouping: numberGrouping as NumberGroupingPref });
}

/** Whole or decimal amount with Western digits; lakh/crore groups the last three, then pairs. */
export function formatGroupedNumber(value: number, grouping: NumberGroupingPref, maxFraction = 0): string {
  if (!Number.isFinite(value)) return "";
  const fixed = Math.abs(value).toFixed(maxFraction);
  const [whole, fraction] = fixed.split(".");
  let grouped: string;
  if (grouping === "lakh" && whole.length > 3) {
    grouped = `${whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${whole.slice(-3)}`;
  } else {
    grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  const sign = value < 0 ? "-" : "";
  return `${sign}${grouped}${fraction ? `.${fraction}` : ""}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `iso` is YYYY-MM-DD. Unparseable input is returned unchanged. */
export function formatDateByPref(iso: string, format: DateFormatPref, monthNames: readonly string[] = MONTHS): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d] = m;
  if (format === "iso") return `${y}-${mo}-${d}`;
  if (format === "numeric") return `${d}/${mo}/${y}`;
  return `${Number(d)} ${monthNames[Number(mo) - 1] ?? mo} ${y}`;
}
