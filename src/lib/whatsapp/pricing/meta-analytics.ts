import "server-only";

import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";

export const WHATSAPP_PRICING_GRAPH_API_BASE = "https://graph.facebook.com/v23.0";

const ACTIVE_MONTH_CACHE_TTL_MS = 10 * 60 * 1000;
const PAST_MONTH_CACHE_TTL_MS = 60 * 60 * 1000;
const FORCE_REFRESH_COOLDOWN_MS = 15 * 1000;

export type MetaPricingDataPoint = {
  start: number;
  end: number;
  country: string;
  pricingCategory: string;
  pricingType: string;
  phoneNumber: string;
  tier: string;
  volume: number;
  cost: number | null;
};

export type MetaWabaPricingSuccess = {
  ok: true;
  mode: "meta_actual" | "meta_volume_estimated";
  currency: string;
  dataPoints: MetaPricingDataPoint[];
  wabaScope: "phone_filtered" | "waba_wide";
  cached: boolean;
  fallbackNote: string | null;
};

export type MetaWabaPricingFailure = {
  ok: false;
  fallbackReason: string;
  code: string;
};

export type MetaWabaPricingResult = MetaWabaPricingSuccess | MetaWabaPricingFailure;

const activeMonthCache = createTtlCache<MetaWabaPricingSuccess>(
  ACTIVE_MONTH_CACHE_TTL_MS,
  200,
  Date.now,
  cacheMeterHooks("wa-pricing-meta-active"),
);

const pastMonthCache = createTtlCache<MetaWabaPricingSuccess>(
  PAST_MONTH_CACHE_TTL_MS,
  400,
  Date.now,
  cacheMeterHooks("wa-pricing-meta-past"),
);

const lastForcedAt = new Map<string, number>();

export function clearMetaPricingAnalyticsCache(): void {
  activeMonthCache.invalidate();
  pastMonthCache.invalidate();
  lastForcedAt.clear();
}

type RawDataPoint = {
  start?: number;
  end?: number;
  country?: string;
  pricing_category?: string;
  pricing_type?: string;
  phone_number?: string;
  tier?: string;
  volume?: number | string;
  cost?: number | string;
};

type MetaGraphResponse = {
  currency?: string;
  pricing_analytics?: {
    data?: Array<{ data_points?: RawDataPoint[] }>;
  };
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
  };
};

function isPartnerBilledError(err: MetaGraphResponse["error"]): boolean {
  if (!err) return false;
  if (err.code === 10 && err.error_subcode === 2388184) return true;
  return /bill through a partner|cost is not shown/i.test(err.message ?? "");
}

function mapMetaPricingError(status: number, err: MetaGraphResponse["error"]): { code: string; reason: string } {
  const code = String(err?.code ?? status);
  if (err?.code === 190 || status === 401) {
    return {
      code,
      reason: "Meta access token expired or invalid. Showing estimated cost from ERP activity.",
    };
  }
  if (err?.code === 10 || err?.code === 200 || status === 403) {
    return {
      code,
      reason:
        "Grant whatsapp_business_management permission on your Meta token to pull live Meta billing. Showing estimated cost from ERP activity.",
    };
  }
  return {
    code,
    reason: "Could not reach Meta Pricing Analytics right now. Showing estimated cost from ERP activity.",
  };
}

function normalizeDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

function phoneMatches(dpPhone: string, companyDigits: string): boolean {
  const digits = normalizeDigits(dpPhone);
  if (!digits || !companyDigits) return false;
  if (digits === companyDigits) return true;
  if (digits.length >= 10 && companyDigits.length >= 10) {
    return digits.slice(-10) === companyDigits.slice(-10);
  }
  return false;
}

function parseDataPoints(body: MetaGraphResponse, includeCost: boolean): MetaPricingDataPoint[] {
  const raw = body.pricing_analytics?.data?.flatMap((entry) => entry.data_points ?? []) ?? [];
  const out: MetaPricingDataPoint[] = [];
  for (const item of raw) {
    const start = Number(item.start ?? 0);
    const end = Number(item.end ?? 0);
    const volume = Number(item.volume ?? 0);
    const rawCost = includeCost && item.cost !== undefined && item.cost !== null ? Number(item.cost) : null;
    if (!Number.isFinite(start) || !Number.isFinite(volume)) continue;
    out.push({
      start,
      end: Number.isFinite(end) ? end : start + 86_400,
      country: (item.country ?? "").trim().toUpperCase() || "OTHER",
      pricingCategory: (item.pricing_category ?? "").trim().toUpperCase() || "UTILITY",
      pricingType: (item.pricing_type ?? "").trim().toUpperCase() || "REGULAR",
      phoneNumber: (item.phone_number ?? "").trim(),
      tier: (item.tier ?? "").trim(),
      volume: Math.max(0, volume),
      cost: rawCost !== null && Number.isFinite(rawCost) ? Math.max(0, rawCost) : null,
    });
  }
  return out;
}

function filterByCompanyPhone(
  points: MetaPricingDataPoint[],
  displayPhoneNumber: string,
): { points: MetaPricingDataPoint[]; wabaScope: "phone_filtered" | "waba_wide" } {
  const companyDigits = normalizeDigits(displayPhoneNumber);
  if (!companyDigits) return { points, wabaScope: "waba_wide" };
  const distinctPhones = new Set(points.map((p) => normalizeDigits(p.phoneNumber)).filter(Boolean));
  if (distinctPhones.size <= 1) {
    return { points, wabaScope: distinctPhones.size === 1 && phoneMatches([...distinctPhones][0], companyDigits) ? "phone_filtered" : "waba_wide" };
  }
  const matched = points.filter((p) => phoneMatches(p.phoneNumber, companyDigits));
  if (matched.length > 0) {
    return { points: matched, wabaScope: "phone_filtered" };
  }
  return { points, wabaScope: "waba_wide" };
}

async function queryPricingAnalytics(args: {
  wabaId: string;
  accessToken: string;
  startUnix: number;
  endUnix: number;
  metricTypes: Array<"VOLUME" | "COST">;
  fetchImpl: typeof fetch;
}): Promise<{ ok: true; body: MetaGraphResponse } | { ok: false; status: number; body: MetaGraphResponse }> {
  const metrics = JSON.stringify(args.metricTypes);
  const dimensions = JSON.stringify(["PRICING_CATEGORY", "PRICING_TYPE", "COUNTRY", "PHONE"]);
  const fields = `currency,pricing_analytics.start(${args.startUnix}).end(${args.endUnix}).granularity(DAILY).metric_types(${metrics}).dimensions(${dimensions})`;
  const url = `${WHATSAPP_PRICING_GRAPH_API_BASE}/${encodeURIComponent(args.wabaId)}?fields=${encodeURIComponent(fields)}`;
  const response = await args.fetchImpl(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${args.accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  let body: MetaGraphResponse = {};
  try {
    body = (await response.json()) as MetaGraphResponse;
  } catch {
    body = {};
  }
  if (!response.ok || body.error) {
    return { ok: false, status: response.status, body };
  }
  return { ok: true, body };
}

export async function fetchMetaWabaPricingAnalytics(args: {
  tenantId: string;
  wabaId: string;
  accessToken: string;
  displayPhoneNumber: string;
  startUnix: number;
  endUnix: number;
  isCurrentMonth: boolean;
  forceRefresh?: boolean;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<MetaWabaPricingResult> {
  const wabaId = args.wabaId.trim();
  const accessToken = args.accessToken.trim();
  if (!wabaId || !accessToken) {
    return { ok: false, code: "unconfigured", fallbackReason: "WhatsApp Business Account credentials are incomplete." };
  }

  const nowSec = Math.floor((args.nowMs ?? Date.now()) / 1000);
  const effectiveEndUnix = Math.min(args.endUnix, nowSec);
  if (effectiveEndUnix <= args.startUnix) {
    return {
      ok: true,
      mode: "meta_actual",
      currency: "USD",
      dataPoints: [],
      wabaScope: "waba_wide",
      cached: false,
      fallbackNote: null,
    };
  }

  const cache = args.isCurrentMonth ? activeMonthCache : pastMonthCache;
  const cacheKey = `${args.tenantId}|${wabaId}|${args.startUnix}|${args.endUnix}`;
  const useCache = !args.fetchImpl;

  if (useCache && args.forceRefresh) {
    const last = lastForcedAt.get(args.tenantId) ?? 0;
    const elapsed = (args.nowMs ?? Date.now()) - last;
    if (elapsed >= FORCE_REFRESH_COOLDOWN_MS) {
      cache.invalidate(cacheKey);
      lastForcedAt.set(args.tenantId, args.nowMs ?? Date.now());
    }
  }

  let cacheHit = true;
  const runFetch = async (): Promise<MetaWabaPricingResult> => {
    cacheHit = false;
    const fetchImpl = args.fetchImpl ?? fetch;
    try {
      const primary = await queryPricingAnalytics({
        wabaId,
        accessToken,
        startUnix: args.startUnix,
        endUnix: effectiveEndUnix,
        metricTypes: ["VOLUME", "COST"],
        fetchImpl,
      });

      if (primary.ok) {
        const currency = (primary.body.currency ?? "USD").trim().toUpperCase() || "USD";
        const parsed = parseDataPoints(primary.body, true);
        const filtered = filterByCompanyPhone(parsed, args.displayPhoneNumber);
        return {
          ok: true,
          mode: "meta_actual",
          currency,
          dataPoints: filtered.points,
          wabaScope: filtered.wabaScope,
          cached: false,
          fallbackNote: null,
        };
      }

      if (isPartnerBilledError(primary.body.error)) {
        const volumeOnly = await queryPricingAnalytics({
          wabaId,
          accessToken,
          startUnix: args.startUnix,
          endUnix: effectiveEndUnix,
          metricTypes: ["VOLUME"],
          fetchImpl,
        });
        if (volumeOnly.ok) {
          const currency = (volumeOnly.body.currency ?? "USD").trim().toUpperCase() || "USD";
          const parsed = parseDataPoints(volumeOnly.body, false);
          const filtered = filterByCompanyPhone(parsed, args.displayPhoneNumber);
          return {
            ok: true,
            mode: "meta_volume_estimated",
            currency,
            dataPoints: filtered.points,
            wabaScope: filtered.wabaScope,
            cached: false,
            fallbackNote:
              "This WABA bills through a Meta partner credit line, so Meta omits prices. Cost is estimated from Meta's exact delivered volumes and published rates.",
          };
        }
        const mapped = mapMetaPricingError(volumeOnly.status, volumeOnly.body.error);
        console.warn(JSON.stringify({ event: "whatsapp_pricing_meta_failed", tenantId: args.tenantId, code: mapped.code }));
        return { ok: false, code: mapped.code, fallbackReason: mapped.reason };
      }

      const mapped = mapMetaPricingError(primary.status, primary.body.error);
      console.warn(JSON.stringify({ event: "whatsapp_pricing_meta_failed", tenantId: args.tenantId, code: mapped.code }));
      return { ok: false, code: mapped.code, fallbackReason: mapped.reason };
    } catch {
      console.warn(JSON.stringify({ event: "whatsapp_pricing_meta_failed", tenantId: args.tenantId, code: "exception" }));
      return {
        ok: false,
        code: "exception",
        fallbackReason: "Meta Pricing Analytics timed out. Showing estimated cost from ERP activity.",
      };
    }
  };

  if (!useCache) {
    return runFetch();
  }

  let failedResult: MetaWabaPricingFailure | null = null;
  try {
    const result = await cache.get(cacheKey, async () => {
      const fetched = await runFetch();
      if (!fetched.ok) {
        failedResult = fetched;
        throw new Error(fetched.code);
      }
      return fetched;
    });
    return cacheHit ? { ...result, cached: true } : result;
  } catch {
    return (
      failedResult ?? {
        ok: false,
        code: "exception",
        fallbackReason: "Could not reach Meta Pricing Analytics right now. Showing estimated cost from ERP activity.",
      }
    );
  }
}
