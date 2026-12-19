/** Period filter for the Collections overview. Dates are Asia/Karachi business dates (YYYY-MM-DD). */
export const OVERVIEW_PERIODS = ["all", "weekly", "monthly", "quarterly", "yearly", "custom"] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

export const OVERVIEW_PERIOD_LABEL: Record<OverviewPeriod, string> = {
  all: "All",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
  custom: "Custom",
};

export type OverviewRange = { from: string; to: string };
export type OverviewPeriodState = { period: OverviewPeriod; from: string; to: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
const iso = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const validDate = (value: string) => ISO.test(value) && Number.isFinite(day(value)) && iso(day(value)) === value;

export function parseOverviewPeriod(params: { period?: string; from?: string; to?: string }): OverviewPeriodState {
  const period = (OVERVIEW_PERIODS as readonly string[]).includes(params.period ?? "") ? (params.period as OverviewPeriod) : "all";
  const from = params.from && validDate(params.from) ? params.from : "";
  const to = params.to && validDate(params.to) ? params.to : "";
  // A custom range needs both ends. Anything else falls back to all time.
  if (period === "custom" && (!from || !to || from > to)) return { period: "all", from: "", to: "" };
  return { period, from: period === "custom" ? from : "", to: period === "custom" ? to : "" };
}

/** The calendar week (Monday to Sunday), month, quarter, or year that contains `today`. */
export function overviewRange(state: OverviewPeriodState, today: string): OverviewRange | null {
  if (state.period === "all") return null;
  if (state.period === "custom") return { from: state.from, to: state.to };
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  if (state.period === "weekly") {
    const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    return { from: iso(day(today) - weekday), to: iso(day(today) - weekday + 6) };
  }
  if (state.period === "monthly") {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${y}-${String(m).padStart(2, "0")}-01`, to: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
  }
  if (state.period === "quarterly") {
    const startMonth = Math.floor((m - 1) / 3) * 3 + 1;
    const last = new Date(Date.UTC(y, startMonth + 2, 0)).getUTCDate();
    const end = startMonth + 2;
    return { from: `${y}-${String(startMonth).padStart(2, "0")}-01`, to: `${y}-${String(end).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
  }
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

const fmt = (value: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));

export function overviewRangeLabel(state: OverviewPeriodState, range: OverviewRange | null): string {
  if (!range) return "All time";
  if (state.period === "monthly") return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${range.from}T00:00:00Z`));
  if (state.period === "yearly") return range.from.slice(0, 4);
  if (state.period === "quarterly") return `Q${Math.floor((Number(range.from.slice(5, 7)) - 1) / 3) + 1} ${range.from.slice(0, 4)}`;
  return `${fmt(range.from)} – ${fmt(range.to)}`;
}

export function overviewPeriodQuery(state: OverviewPeriodState): string {
  if (state.period === "all") return "";
  const params = new URLSearchParams({ period: state.period });
  if (state.period === "custom") { params.set("from", state.from); params.set("to", state.to); }
  return `?${params.toString()}`;
}
