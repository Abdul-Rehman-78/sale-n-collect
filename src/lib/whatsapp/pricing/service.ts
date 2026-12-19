import "server-only";

import { db } from "@/lib/db";
import { decryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { runUnscoped } from "@/lib/tenant-scope";
import { loadCompanyWhatsAppConnection } from "@/lib/whatsapp/company-connection";
import { zonedParts } from "@/lib/collections/whatsapp-billing/schedule";
import {
  fetchMetaWabaPricingAnalytics,
  type MetaPricingDataPoint,
} from "./meta-analytics";
import {
  buildDailyAndCumulativeSeries,
  clampSelectableMonth,
  computeDeltaPct,
  computeMonthProjection,
  formatMonthLabel,
  listSelectableMonths,
  monthBoundsZoned,
  previousMonthKey,
  round4,
  WHATSAPP_PRICING_TIME_ZONE,
  type DayBucket,
} from "./projection";
import {
  categoryForTemplateName,
  countryFromPhone,
  countryNameForIso,
  DEFAULT_INTL_TXN_TAX_PCT,
  DEFAULT_USD_TO_PKR_RATE,
  FREE_SERVICE_MESSAGES_PER_MONTH,
  normalizeMetaCategory,
  rateForMessage,
  WHATSAPP_CATEGORY_META,
  WHATSAPP_COST_EXCHANGE_RATE_SETTING_KEY,
  WHATSAPP_COST_INTL_TAX_PCT_SETTING_KEY,
  WHATSAPP_RATE_CARD_EFFECTIVE_DATE,
} from "./rate-card";
import type {
  WhatsAppCategoryBreakdown,
  WhatsAppCountryBreakdown,
  WhatsAppCountryCategoryBreakdown,
  WhatsAppCostSource,
  WhatsAppMonthlyCostReport,
  WhatsAppPricingCategory,
} from "./types";
import { isMissingPricingSchemaError } from "./usage-events";

const CATEGORY_ORDER: WhatsAppPricingCategory[] = [
  "utility",
  "marketing",
  "authentication",
  "service",
];

const STATUS_PRIORITY: Record<string, number> = {
  failed: 1,
  queued: 2,
  sending: 2,
  unconfirmed: 2,
  sent: 3,
  delivered: 4,
  read: 5,
};

const MAX_LOCAL_SCAN_ROWS = 20_000;
const PAGE_BATCH = 1000;

function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
      (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
  );
}

async function upsertTenantAppSetting(
  tenantId: string,
  key: string,
  value: string,
): Promise<void> {
  const existing = await db.appSetting.findFirst({ where: { tenantId, key } });
  if (existing) {
    await db.appSetting.update({ where: { id: existing.id }, data: { value } });
  } else {
    await db.appSetting.create({ data: { tenantId, key, value } });
  }
}

export async function loadTenantPricingSettings(tenantId: string): Promise<{
  rate: number;
  rateSource: "company" | "default";
  intlTaxPct: number;
  intlTaxSource: "company" | "default";
}> {
  let rate = DEFAULT_USD_TO_PKR_RATE;
  let rateSource: "company" | "default" = "default";
  let intlTaxPct = DEFAULT_INTL_TXN_TAX_PCT;
  let intlTaxSource: "company" | "default" = "default";
  try {
    const rows = await runUnscoped(() =>
      db.appSetting.findMany({
        where: {
          tenantId,
          key: { in: [WHATSAPP_COST_EXCHANGE_RATE_SETTING_KEY, WHATSAPP_COST_INTL_TAX_PCT_SETTING_KEY] },
        },
      }),
    );
    const rateRow = rows.find((r) => r.key === WHATSAPP_COST_EXCHANGE_RATE_SETTING_KEY);
    const parsedRate = rateRow?.value ? Number(rateRow.value) : NaN;
    if (Number.isFinite(parsedRate) && parsedRate >= 50 && parsedRate <= 2000) {
      rate = Math.round(parsedRate * 100) / 100;
      rateSource = "company";
    }
    const taxRow = rows.find((r) => r.key === WHATSAPP_COST_INTL_TAX_PCT_SETTING_KEY);
    const parsedTax = taxRow?.value ? Number(taxRow.value) : NaN;
    if (Number.isFinite(parsedTax) && parsedTax >= 0 && parsedTax <= 50) {
      intlTaxPct = Math.round(parsedTax * 100) / 100;
      intlTaxSource = "company";
    }
  } catch {
    // Fall back to defaults if AppSetting lookup fails.
  }
  return { rate, rateSource, intlTaxPct, intlTaxSource };
}

export async function loadTenantExchangeRate(tenantId: string): Promise<{
  rate: number;
  source: "company" | "default";
}> {
  const settings = await loadTenantPricingSettings(tenantId);
  return { rate: settings.rate, source: settings.rateSource };
}

export async function saveTenantPricingSettings(
  tenantId: string,
  rawRate: number,
  rawIntlTaxPct?: number,
): Promise<{ rate: number; intlTaxPct: number }> {
  const rate = Math.round(Number(rawRate) * 100) / 100;
  if (!Number.isFinite(rate) || rate < 50 || rate > 2000) {
    throw new Error("Enter a USD to PKR rate between 50 and 2,000.");
  }
  let nextTaxPct: number | undefined;
  if (rawIntlTaxPct !== undefined) {
    const parsed = Math.round(Number(rawIntlTaxPct) * 100) / 100;
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) {
      throw new Error("Enter an international transaction tax between 0% and 50%.");
    }
    nextTaxPct = parsed;
  }

  await runUnscoped(async () => {
    await upsertTenantAppSetting(tenantId, WHATSAPP_COST_EXCHANGE_RATE_SETTING_KEY, String(rate));
    if (nextTaxPct !== undefined) {
      await upsertTenantAppSetting(tenantId, WHATSAPP_COST_INTL_TAX_PCT_SETTING_KEY, String(nextTaxPct));
    }
  });

  if (nextTaxPct === undefined) {
    const current = await loadTenantPricingSettings(tenantId);
    return { rate, intlTaxPct: current.intlTaxPct };
  }
  return { rate, intlTaxPct: nextTaxPct };
}

export async function saveTenantExchangeRate(
  tenantId: string,
  rawRate: number,
): Promise<number> {
  const saved = await saveTenantPricingSettings(tenantId, rawRate);
  return saved.rate;
}

type CategoryAccumulator = {
  billableCount: number;
  freeCount: number;
  cost: number;
  unitRateMin: number | null;
  unitRateMax: number | null;
};

type CountryAccumulator = {
  countryCode: string;
  countryName: string;
  billableCount: number;
  freeCount: number;
  cost: number;
};

type CountryCategoryAccumulator = CountryAccumulator & {
  category: WhatsAppPricingCategory;
};

type MonthAggregate = {
  currency: string;
  totalCost: number;
  billableCount: number;
  freeCount: number;
  failedCount: number;
  unconfirmedSent: number;
  freeServiceUsed: number;
  byDay: Map<number, DayBucket>;
  byCategory: Map<WhatsAppPricingCategory, CategoryAccumulator>;
  byCountry: Map<string, CountryAccumulator>;
  byCountryCategory: Map<string, CountryCategoryAccumulator>;
};

function createEmptyAggregate(currency = "USD"): MonthAggregate {
  const byCategory = new Map<WhatsAppPricingCategory, CategoryAccumulator>();
  for (const cat of CATEGORY_ORDER) {
    byCategory.set(cat, {
      billableCount: 0,
      freeCount: 0,
      cost: 0,
      unitRateMin: null,
      unitRateMax: null,
    });
  }
  return {
    currency,
    totalCost: 0,
    billableCount: 0,
    freeCount: 0,
    failedCount: 0,
    unconfirmedSent: 0,
    freeServiceUsed: 0,
    byDay: new Map(),
    byCategory,
    byCountry: new Map(),
    byCountryCategory: new Map(),
  };
}

function recordBucketEntry(
  agg: MonthAggregate,
  args: {
    dayOfMonth: number;
    category: WhatsAppPricingCategory;
    countryCode: string;
    countryName: string;
    count: number;
    free: boolean;
    cost: number;
    unitRate?: number | null;
  },
) {
  const day = agg.byDay.get(args.dayOfMonth) ?? {
    cost: 0,
    billableCount: 0,
    freeCount: 0,
    failedCount: 0,
  };
  day.cost = round4(day.cost + args.cost);
  if (args.free) {
    day.freeCount += args.count;
    agg.freeCount += args.count;
  } else {
    day.billableCount += args.count;
    agg.billableCount += args.count;
  }
  agg.byDay.set(args.dayOfMonth, day);
  agg.totalCost = round4(agg.totalCost + args.cost);

  const cat = agg.byCategory.get(args.category)!;
  if (args.free) {
    cat.freeCount += args.count;
  } else {
    cat.billableCount += args.count;
    if (args.unitRate !== null && args.unitRate !== undefined && Number.isFinite(args.unitRate)) {
      cat.unitRateMin =
        cat.unitRateMin === null ? args.unitRate : Math.min(cat.unitRateMin, args.unitRate);
      cat.unitRateMax =
        cat.unitRateMax === null ? args.unitRate : Math.max(cat.unitRateMax, args.unitRate);
    }
  }
  cat.cost = round4(cat.cost + args.cost);

  const cKey = args.countryCode || "OTHER";
  const country = agg.byCountry.get(cKey) ?? {
    countryCode: cKey,
    countryName: args.countryName,
    billableCount: 0,
    freeCount: 0,
    cost: 0,
  };
  if (args.free) country.freeCount += args.count;
  else country.billableCount += args.count;
  country.cost = round4(country.cost + args.cost);
  agg.byCountry.set(cKey, country);

  const ccKey = `${cKey}|${args.category}`;
  const countryCategory = agg.byCountryCategory.get(ccKey) ?? {
    countryCode: cKey,
    countryName: args.countryName,
    category: args.category,
    billableCount: 0,
    freeCount: 0,
    cost: 0,
  };
  if (args.free) countryCategory.freeCount += args.count;
  else countryCategory.billableCount += args.count;
  countryCategory.cost = round4(countryCategory.cost + args.cost);
  agg.byCountryCategory.set(ccKey, countryCategory);
}

function resolveDayInMonth(
  timestampMs: number,
  year: number,
  monthNum: number,
  totalDays: number,
  startMs: number,
): number {
  const parts = zonedParts(new Date(timestampMs), WHATSAPP_PRICING_TIME_ZONE);
  if (parts.y === year && parts.m === monthNum) {
    return Math.min(totalDays, Math.max(1, parts.d));
  }
  return timestampMs < startMs ? 1 : totalDays;
}

function aggregateMetaPoints(args: {
  month: string;
  currency: string;
  mode: "meta_actual" | "meta_volume_estimated";
  dataPoints: MetaPricingDataPoint[];
}): MonthAggregate {
  const bounds = monthBoundsZoned(args.month, WHATSAPP_PRICING_TIME_ZONE);
  const agg = createEmptyAggregate(args.currency);

  for (const dp of args.dataPoints) {
    if (dp.volume <= 0 && (!dp.cost || dp.cost <= 0)) continue;
    const dayOfMonth = resolveDayInMonth(
      dp.start * 1000,
      bounds.year,
      bounds.monthNum,
      bounds.totalDays,
      bounds.startMs,
    );
    const category = normalizeMetaCategory(dp.pricingCategory);
    const isFree =
      dp.pricingType === "FREE_CUSTOMER_SERVICE" ||
      dp.pricingType === "FREE_ENTRY_POINT" ||
      (args.mode === "meta_actual" && dp.cost === 0 && dp.pricingType !== "REGULAR");

    if (category === "service" && dp.pricingType === "FREE_CUSTOMER_SERVICE") {
      agg.freeServiceUsed += dp.volume;
    }

    const countryCode = dp.country || "OTHER";
    const countryName = countryNameForIso(countryCode);
    const cost = isFree
      ? 0
      : args.mode === "meta_actual"
        ? Number(dp.cost ?? 0)
        : dp.volume * rateForMessage(countryCode, category);
    const unitRate =
      !isFree && dp.volume > 0
        ? cost / dp.volume
        : null;

    recordBucketEntry(agg, {
      dayOfMonth,
      category,
      countryCode,
      countryName,
      count: dp.volume,
      free: isFree,
      cost,
      unitRate,
    });
  }

  return agg;
}

type BillingMsgQueryRow = {
  id: string;
  phone?: string | null;
  status?: string | null;
  providerMessageId?: string | null;
  templateId?: string | null;
  documentKind?: string | null;
  trigger?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  pricingBillable?: boolean | null;
  pricingCategory?: string | null;
  pricingModel?: string | null;
};

type InboxMsgQueryRow = {
  id: string;
  conversationId: string;
  providerMessageId?: string | null;
  status?: string | null;
  payload?: {
    type?: string;
    template?: { name?: string };
  } | null;
  createdAt: string;
};

type UsageEventQueryRow = {
  id: string;
  providerMessageId?: string | null;
  recipient?: string | null;
  templateName?: string | null;
  category?: string | null;
  status?: string | null;
  pricingBillable?: boolean | null;
  pricingCategory?: string | null;
  pricingModel?: string | null;
  createdAt: string;
};

type NormalizedLocalMessage = {
  dedupeKey: string;
  timestampMs: number;
  phone: string;
  status: string;
  category: WhatsAppPricingCategory;
  isFreeFormInbox: boolean;
  pricingBillable: boolean | null;
  pricingCategory: string | null;
};

async function fetchPaged<T>(
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { code?: string; message?: string } | null }>,
): Promise<{ rows: T[]; error: { code?: string; message?: string } | null }> {
  const all: T[] = [];
  for (let offset = 0; offset < MAX_LOCAL_SCAN_ROWS; offset += PAGE_BATCH) {
    const { data, error } = await fetchPage(offset, offset + PAGE_BATCH - 1);
    if (error) return { rows: all, error };
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < PAGE_BATCH) break;
  }
  return { rows: all, error: null };
}

async function fetchBillingMessagesForMonth(
  tenantId: string,
  startIso: string,
  endIso: string,
): Promise<BillingMsgQueryRow[]> {
  if (!hasSupabaseConfig()) {
    const rows = await runUnscoped(() =>
      db.whatsAppBillingMessage.findMany({
        where: {
          tenantId,
          createdAt: { gte: startIso, lte: endIso },
        },
        take: MAX_LOCAL_SCAN_ROWS,
      }),
    );
    return rows.filter((r) => r.createdAt >= startIso && r.createdAt < endIso) as BillingMsgQueryRow[];
  }

  const sb = getSupabaseServiceRole();
  const fullSelect =
    "id,phone,status,providerMessageId,templateId,documentKind,trigger,sentAt,deliveredAt,createdAt,pricingBillable,pricingCategory,pricingModel";
  const baseSelect =
    "id,phone,status,providerMessageId,templateId,documentKind,trigger,sentAt,deliveredAt,createdAt";

  const first = await fetchPaged<BillingMsgQueryRow>(async (from, to) => {
    const res = await sb
      .from("WhatsAppBillingMessage")
      .select(fullSelect)
      .eq("tenantId", tenantId)
      .gte("createdAt", startIso)
      .lt("createdAt", endIso)
      .order("createdAt", { ascending: true })
      .range(from, to);
    return { data: res.data as BillingMsgQueryRow[] | null, error: res.error };
  });

  if (!first.error) return first.rows;
  if (!isMissingPricingSchemaError(first.error)) {
    throw new Error(first.error.message || "Could not load WhatsApp billing messages.");
  }

  const fallback = await fetchPaged<BillingMsgQueryRow>(async (from, to) => {
    const res = await sb
      .from("WhatsAppBillingMessage")
      .select(baseSelect)
      .eq("tenantId", tenantId)
      .gte("createdAt", startIso)
      .lt("createdAt", endIso)
      .order("createdAt", { ascending: true })
      .range(from, to);
    return { data: res.data as BillingMsgQueryRow[] | null, error: res.error };
  });
  if (fallback.error) {
    if (isMissingPricingSchemaError(fallback.error)) return [];
    throw new Error(fallback.error.message || "Could not load WhatsApp billing messages.");
  }
  return fallback.rows;
}

async function fetchBillingTemplatesMap(tenantId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const templates = await runUnscoped(() =>
      db.whatsAppBillingTemplate.findMany({ where: { tenantId }, select: "id,name,metaTemplateName" }),
    );
    for (const tpl of templates) {
      map.set(tpl.id, tpl.metaTemplateName || tpl.name);
    }
  } catch {
    // Non-blocking fallback when templates table is unavailable.
  }
  return map;
}

async function fetchInboxMessagesForMonth(
  tenantId: string,
  startIso: string,
  endIso: string,
): Promise<{
  messages: InboxMsgQueryRow[];
  phonesByConversation: Map<string, string>;
  receiptsByProviderId: Map<string, { status?: string | null; pricingBillable?: boolean | null; pricingCategory?: string | null }>;
}> {
  const empty = {
    messages: [] as InboxMsgQueryRow[],
    phonesByConversation: new Map<string, string>(),
    receiptsByProviderId: new Map<
      string,
      { status?: string | null; pricingBillable?: boolean | null; pricingCategory?: string | null }
    >(),
  };
  if (!hasSupabaseConfig()) return empty;

  const sb = getSupabaseServiceRole();
  const msgRes = await fetchPaged<InboxMsgQueryRow>(async (from, to) => {
    const res = await sb
      .from("WhatsAppInboxMessage")
      .select("id,conversationId,providerMessageId,status,payload,createdAt")
      .eq("tenantId", tenantId)
      .eq("direction", "outbound")
      .gte("createdAt", startIso)
      .lt("createdAt", endIso)
      .order("createdAt", { ascending: true })
      .range(from, to);
    return { data: res.data as InboxMsgQueryRow[] | null, error: res.error };
  });

  if (msgRes.error) {
    if (isMissingPricingSchemaError(msgRes.error)) return empty;
    throw new Error(msgRes.error.message || "Could not load WhatsApp inbox messages.");
  }
  const messages = msgRes.rows;
  if (!messages.length) return empty;

  const conversationIds = [...new Set(messages.map((m) => m.conversationId).filter(Boolean))];
  const providerIds = [
    ...new Set(
      messages
        .map((m) => (m.providerMessageId ?? "").trim())
        .filter((id) => Boolean(id) && !id.startsWith("dryrun_")),
    ),
  ];

  const phonesByConversation = new Map<string, string>();
  for (let i = 0; i < conversationIds.length; i += 200) {
    const chunk = conversationIds.slice(i, i + 200);
    const convRes = await sb
      .from("WhatsAppConversation")
      .select("id,recipient")
      .eq("tenantId", tenantId)
      .in("id", chunk);
    if (!convRes.error && Array.isArray(convRes.data)) {
      for (const row of convRes.data as Array<{ id: string; recipient: string }>) {
        phonesByConversation.set(row.id, row.recipient ?? "");
      }
    }
  }

  const receiptsByProviderId = new Map<
    string,
    { status?: string | null; pricingBillable?: boolean | null; pricingCategory?: string | null }
  >();
  for (let i = 0; i < providerIds.length; i += 200) {
    const chunk = providerIds.slice(i, i + 200);
    const full = await sb
      .from("WhatsAppInboxReceipt")
      .select("providerMessageId,status,pricingBillable,pricingCategory")
      .eq("tenantId", tenantId)
      .in("providerMessageId", chunk);
    if (!full.error && Array.isArray(full.data)) {
      for (const row of full.data as Array<{
        providerMessageId: string;
        status?: string | null;
        pricingBillable?: boolean | null;
        pricingCategory?: string | null;
      }>) {
        receiptsByProviderId.set(row.providerMessageId, row);
      }
      continue;
    }
    if (isMissingPricingSchemaError(full.error)) {
      const base = await sb
        .from("WhatsAppInboxReceipt")
        .select("providerMessageId,status")
        .eq("tenantId", tenantId)
        .in("providerMessageId", chunk);
      if (!base.error && Array.isArray(base.data)) {
        for (const row of base.data as Array<{ providerMessageId: string; status?: string | null }>) {
          receiptsByProviderId.set(row.providerMessageId, row);
        }
      }
    }
  }

  return { messages, phonesByConversation, receiptsByProviderId };
}

async function fetchUsageEventsForMonth(
  tenantId: string,
  startIso: string,
  endIso: string,
): Promise<UsageEventQueryRow[]> {
  if (!hasSupabaseConfig()) return [];
  const sb = getSupabaseServiceRole();
  const res = await fetchPaged<UsageEventQueryRow>(async (from, to) => {
    const q = await sb
      .from("WhatsAppApiUsageEvent")
      .select(
        "id,providerMessageId,recipient,templateName,category,status,pricingBillable,pricingCategory,pricingModel,createdAt",
      )
      .eq("tenantId", tenantId)
      .gte("createdAt", startIso)
      .lt("createdAt", endIso)
      .order("createdAt", { ascending: true })
      .range(from, to);
    return { data: q.data as UsageEventQueryRow[] | null, error: q.error };
  });
  if (res.error) {
    if (isMissingPricingSchemaError(res.error)) return [];
    throw new Error(res.error.message || "Could not load WhatsApp usage events.");
  }
  return res.rows;
}

function higherStatus(left: string, right: string): string {
  const l = STATUS_PRIORITY[left] ?? 0;
  const r = STATUS_PRIORITY[right] ?? 0;
  if (left === "failed" && r >= STATUS_PRIORITY.delivered) return right;
  if (right === "failed" && l >= STATUS_PRIORITY.delivered) return left;
  return r > l ? right : left;
}

function billingMessageCategory(
  row: BillingMsgQueryRow,
  templateNameById: Map<string, string>,
): WhatsAppPricingCategory {
  const tplName = row.templateId ? templateNameById.get(row.templateId) : undefined;
  if (tplName) return categoryForTemplateName(tplName);
  return "utility";
}

function parseTimestampMs(iso: string | null | undefined, fallbackMs: number): number {
  if (!iso) return fallbackMs;
  const parsed = new Date(iso).getTime();
  return Number.isFinite(parsed) ? parsed : fallbackMs;
}

export async function aggregateLocalTenantMonth(args: {
  tenantId: string;
  month: string;
}): Promise<MonthAggregate> {
  const bounds = monthBoundsZoned(args.month, WHATSAPP_PRICING_TIME_ZONE);
  const [billingRows, templateMap, inboxData, usageEvents] = await Promise.all([
    fetchBillingMessagesForMonth(args.tenantId, bounds.startUtcIso, bounds.endUtcIso),
    fetchBillingTemplatesMap(args.tenantId),
    fetchInboxMessagesForMonth(args.tenantId, bounds.startUtcIso, bounds.endUtcIso),
    fetchUsageEventsForMonth(args.tenantId, bounds.startUtcIso, bounds.endUtcIso),
  ]);

  const deduped = new Map<string, NormalizedLocalMessage>();

  function mergeEntry(entry: NormalizedLocalMessage) {
    const existing = deduped.get(entry.dedupeKey);
    if (!existing) {
      deduped.set(entry.dedupeKey, entry);
      return;
    }
    const isFreeFormInbox = existing.isFreeFormInbox || entry.isFreeFormInbox;
    const category = isFreeFormInbox ? "service" : entry.category || existing.category;
    deduped.set(entry.dedupeKey, {
      dedupeKey: entry.dedupeKey,
      timestampMs: Math.min(existing.timestampMs, entry.timestampMs),
      phone: existing.phone || entry.phone,
      status: higherStatus(existing.status, entry.status),
      category,
      isFreeFormInbox,
      pricingBillable: existing.pricingBillable ?? entry.pricingBillable,
      pricingCategory: existing.pricingCategory ?? entry.pricingCategory,
    });
  }

  for (const row of billingRows) {
    const providerId = (row.providerMessageId ?? "").trim();
    if (providerId.startsWith("dryrun_")) continue;
    const dedupeKey = providerId ? `wamid:${providerId}` : `billing:${row.id}`;
    const createdMs = parseTimestampMs(row.createdAt, bounds.startMs);
    const tsMs = parseTimestampMs(row.deliveredAt ?? row.sentAt, createdMs);
    mergeEntry({
      dedupeKey,
      timestampMs: tsMs,
      phone: (row.phone ?? "").trim(),
      status: (row.status ?? "queued").toLowerCase(),
      category: billingMessageCategory(row, templateMap),
      isFreeFormInbox: false,
      pricingBillable: typeof row.pricingBillable === "boolean" ? row.pricingBillable : null,
      pricingCategory: row.pricingCategory ?? null,
    });
  }

  for (const row of inboxData.messages) {
    const providerId = (row.providerMessageId ?? "").trim();
    if (providerId.startsWith("dryrun_")) continue;
    const dedupeKey = providerId ? `wamid:${providerId}` : `inbox:${row.id}`;
    const receipt = providerId ? inboxData.receiptsByProviderId.get(providerId) : undefined;
    const payloadType = (row.payload?.type ?? "").toLowerCase();
    const isTemplate = payloadType === "template";
    const category = isTemplate
      ? (row.payload?.template?.name ? categoryForTemplateName(row.payload.template.name) : "utility")
      : "service";
    const status = higherStatus(
      (row.status ?? "sent").toLowerCase(),
      (receipt?.status ?? "sent").toLowerCase(),
    );
    mergeEntry({
      dedupeKey,
      timestampMs: parseTimestampMs(row.createdAt, bounds.startMs),
      phone: inboxData.phonesByConversation.get(row.conversationId) ?? "",
      status,
      category,
      isFreeFormInbox: !isTemplate,
      pricingBillable:
        typeof receipt?.pricingBillable === "boolean" ? receipt.pricingBillable : null,
      pricingCategory: receipt?.pricingCategory ?? null,
    });
  }

  for (const row of usageEvents) {
    const providerId = (row.providerMessageId ?? "").trim();
    if (providerId.startsWith("dryrun_")) continue;
    const dedupeKey = providerId ? `wamid:${providerId}` : `usage:${row.id}`;
    const category = row.templateName
      ? categoryForTemplateName(row.templateName)
      : normalizeMetaCategory(row.category);
    mergeEntry({
      dedupeKey,
      timestampMs: parseTimestampMs(row.createdAt, bounds.startMs),
      phone: (row.recipient ?? "").trim(),
      status: (row.status ?? "sent").toLowerCase(),
      category,
      isFreeFormInbox: false,
      pricingBillable:
        typeof row.pricingBillable === "boolean" ? row.pricingBillable : null,
      pricingCategory: row.pricingCategory ?? null,
    });
  }

  const ordered = [...deduped.values()].sort((a, b) => a.timestampMs - b.timestampMs);
  const agg = createEmptyAggregate("USD");

  for (const item of ordered) {
    const dayOfMonth = resolveDayInMonth(
      item.timestampMs,
      bounds.year,
      bounds.monthNum,
      bounds.totalDays,
      bounds.startMs,
    );

    if (item.status === "failed") {
      agg.failedCount += 1;
      const day = agg.byDay.get(dayOfMonth) ?? {
        cost: 0,
        billableCount: 0,
        freeCount: 0,
        failedCount: 0,
      };
      day.failedCount += 1;
      agg.byDay.set(dayOfMonth, day);
      continue;
    }

    if (item.status === "queued" || item.status === "sending" || item.status === "unconfirmed") {
      continue;
    }

    const category = item.pricingCategory
      ? normalizeMetaCategory(item.pricingCategory)
      : item.category;
    const { countryCode, countryName } = countryFromPhone(item.phone);

    let isFree = false;
    if (item.pricingBillable === false) {
      isFree = true;
      if (category === "service") agg.freeServiceUsed += 1;
    } else if (category === "service" && item.pricingBillable !== true) {
      if (agg.freeServiceUsed < FREE_SERVICE_MESSAGES_PER_MONTH) {
        isFree = true;
      }
      agg.freeServiceUsed += 1;
    } else if (category === "service" && item.pricingBillable === true) {
      agg.freeServiceUsed += 1;
    }

    if (item.status === "sent" && !isFree) {
      agg.unconfirmedSent += 1;
    }

    const unitRate = isFree ? null : rateForMessage(countryCode, category);
    const cost = isFree ? 0 : (unitRate ?? 0);

    recordBucketEntry(agg, {
      dayOfMonth,
      category,
      countryCode,
      countryName,
      count: 1,
      free: isFree,
      cost,
      unitRate,
    });
  }

  return agg;
}

function buildCategoryBreakdown(agg: MonthAggregate): WhatsAppCategoryBreakdown[] {
  const totalCost = agg.totalCost;
  return CATEGORY_ORDER.map((category) => {
    const meta = WHATSAPP_CATEGORY_META[category];
    const row = agg.byCategory.get(category)!;
    const sharePct =
      totalCost > 0.0001 ? Math.round((row.cost / totalCost) * 100) : 0;
    return {
      category,
      label: meta.label,
      description: meta.description,
      billableCount: row.billableCount,
      freeCount: row.freeCount,
      unitRateMin: row.unitRateMin !== null ? round4(row.unitRateMin) : null,
      unitRateMax: row.unitRateMax !== null ? round4(row.unitRateMax) : null,
      cost: round4(row.cost),
      sharePct,
    };
  });
}

function buildCountryBreakdown(agg: MonthAggregate): WhatsAppCountryBreakdown[] {
  const totalCost = agg.totalCost;
  return [...agg.byCountry.values()]
    .sort((a, b) => b.cost - a.cost || b.billableCount + b.freeCount - (a.billableCount + a.freeCount))
    .map((row) => ({
      countryCode: row.countryCode,
      countryName: row.countryName,
      billableCount: row.billableCount,
      freeCount: row.freeCount,
      cost: round4(row.cost),
      sharePct:
        totalCost > 0.0001 ? Math.round((row.cost / totalCost) * 100) : 0,
    }));
}

function buildCountryCategoryBreakdown(agg: MonthAggregate): WhatsAppCountryCategoryBreakdown[] {
  const totalCost = agg.totalCost;
  return [...agg.byCountryCategory.values()]
    .sort((a, b) => b.cost - a.cost || b.billableCount + b.freeCount - (a.billableCount + a.freeCount))
    .map((row) => ({
      countryCode: row.countryCode,
      countryName: row.countryName,
      category: row.category,
      label: WHATSAPP_CATEGORY_META[row.category].label,
      billableCount: row.billableCount,
      freeCount: row.freeCount,
      cost: round4(row.cost),
      sharePct: totalCost > 0.0001 ? Math.round((row.cost / totalCost) * 100) : 0,
    }));
}

export async function loadOrganizationWhatsAppCost(args: {
  tenantId: string;
  month?: string;
  forceRefresh?: boolean;
  now?: Date;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppMonthlyCostReport> {
  const now = args.now ?? new Date();
  const selectableMonths = listSelectableMonths(now, 12, WHATSAPP_PRICING_TIME_ZONE);
  const selectedMonth = clampSelectableMonth(args.month, now, 12, WHATSAPP_PRICING_TIME_ZONE);
  const prevMonth = previousMonthKey(selectedMonth);
  const bounds = monthBoundsZoned(selectedMonth, WHATSAPP_PRICING_TIME_ZONE);
  const prevBounds = monthBoundsZoned(prevMonth, WHATSAPP_PRICING_TIME_ZONE);

  const [connection, pricingSettings] = await Promise.all([
    loadCompanyWhatsAppConnection(args.tenantId),
    loadTenantPricingSettings(args.tenantId),
  ]);

  const isOwnReady =
    connection?.accountSource === "own" &&
    connection.health === "ready" &&
    Boolean(connection.wabaId.trim()) &&
    Boolean(connection.accessTokenEncrypted);

  let source: WhatsAppCostSource = "erp_estimated";
  let wabaScope: WhatsAppMonthlyCostReport["wabaScope"] = "tenant_local";
  let metaFallbackReason: string | null = null;
  let cached = false;
  let selectedAgg: MonthAggregate | null = null;
  let prevAgg: MonthAggregate | null = null;

  if (isOwnReady && connection) {
    let decryptedToken = "";
    try {
      decryptedToken = decryptLlmSecret(connection.accessTokenEncrypted).trim();
    } catch {
      decryptedToken = "";
      metaFallbackReason =
        "Could not decrypt this company's Meta token. Showing estimated cost from ERP activity.";
    }

    if (decryptedToken) {
      const proj = computeMonthProjection({
        costToDate: 0,
        month: selectedMonth,
        now,
        timeZone: WHATSAPP_PRICING_TIME_ZONE,
      });
      const [metaCurrent, metaPrev] = await Promise.all([
        fetchMetaWabaPricingAnalytics({
          tenantId: args.tenantId,
          wabaId: connection.wabaId,
          accessToken: decryptedToken,
          displayPhoneNumber: connection.displayPhoneNumber,
          startUnix: bounds.startUnix,
          endUnix: bounds.endUnix,
          isCurrentMonth: proj.isCurrentMonth,
          forceRefresh: args.forceRefresh,
          nowMs: now.getTime(),
          fetchImpl: args.fetchImpl,
        }),
        fetchMetaWabaPricingAnalytics({
          tenantId: args.tenantId,
          wabaId: connection.wabaId,
          accessToken: decryptedToken,
          displayPhoneNumber: connection.displayPhoneNumber,
          startUnix: prevBounds.startUnix,
          endUnix: prevBounds.endUnix,
          isCurrentMonth: false,
          forceRefresh: false,
          nowMs: now.getTime(),
          fetchImpl: args.fetchImpl,
        }),
      ]);

      if (metaCurrent.ok) {
        source = metaCurrent.mode;
        wabaScope = metaCurrent.wabaScope;
        cached = metaCurrent.cached;
        metaFallbackReason = metaCurrent.fallbackNote;
        selectedAgg = aggregateMetaPoints({
          month: selectedMonth,
          currency: metaCurrent.currency,
          mode: metaCurrent.mode,
          dataPoints: metaCurrent.dataPoints,
        });
        if (metaPrev.ok) {
          prevAgg = aggregateMetaPoints({
            month: prevMonth,
            currency: metaPrev.currency,
            mode: metaPrev.mode,
            dataPoints: metaPrev.dataPoints,
          });
        }
      } else {
        metaFallbackReason = metaCurrent.fallbackReason;
      }
    }
  }

  if (!selectedAgg) {
    source = "erp_estimated";
    wabaScope = "tenant_local";
    const [localCurrent, localPrev] = await Promise.all([
      aggregateLocalTenantMonth({ tenantId: args.tenantId, month: selectedMonth }),
      prevAgg
        ? Promise.resolve(prevAgg)
        : aggregateLocalTenantMonth({ tenantId: args.tenantId, month: prevMonth }),
    ]);
    selectedAgg = localCurrent;
    prevAgg = localPrev;
  } else if (!prevAgg) {
    prevAgg = await aggregateLocalTenantMonth({
      tenantId: args.tenantId,
      month: prevMonth,
    });
  }

  const projection = computeMonthProjection({
    costToDate: selectedAgg.totalCost,
    month: selectedMonth,
    now,
    timeZone: WHATSAPP_PRICING_TIME_ZONE,
  });

  const dailySeries = buildDailyAndCumulativeSeries({
    month: selectedMonth,
    totalDays: projection.totalDaysInMonth,
    dayOfMonth: projection.dayOfMonth,
    isCurrentMonth: projection.isCurrentMonth,
    actualByDay: selectedAgg.byDay,
    dailyRunRate: projection.dailyRunRate,
  });

  const deltaReference = projection.isCurrentMonth
    ? projection.projectedMonthTotal
    : selectedAgg.totalCost;
  const previousMonth = prevAgg
    ? {
        month: prevMonth,
        monthLabel: formatMonthLabel(prevMonth),
        totalCost: round4(prevAgg.totalCost),
        billableCount: prevAgg.billableCount,
        deltaPct: computeDeltaPct(deltaReference, prevAgg.totalCost),
      }
    : null;

  return {
    month: selectedMonth,
    monthLabel: bounds.monthLabel,
    isCurrentMonth: projection.isCurrentMonth,
    timeZone: WHATSAPP_PRICING_TIME_ZONE,
    selectableMonths,
    currency: selectedAgg.currency,
    usdToPkrRate: pricingSettings.rate,
    exchangeRateSource: pricingSettings.rateSource,
    intlTaxPct: pricingSettings.intlTaxPct,
    intlTaxSource: pricingSettings.intlTaxSource,
    source,
    accountSource: connection?.accountSource === "own" ? "own" : "platform",
    displayPhoneNumber: connection?.displayPhoneNumber ?? "",
    wabaScope,
    metaFallbackReason,
    costToDate: round4(selectedAgg.totalCost),
    projectedMonthTotal: projection.projectedMonthTotal,
    projectedRemaining: projection.projectedRemaining,
    dailyRunRate: projection.dailyRunRate,
    previousMonth,
    elapsedDays: projection.elapsedDays,
    totalDaysInMonth: projection.totalDaysInMonth,
    dayOfMonth: projection.dayOfMonth,
    earlyMonthEstimate: projection.earlyMonthEstimate,
    totals: {
      billable: selectedAgg.billableCount,
      free: selectedAgg.freeCount,
      failed: selectedAgg.failedCount,
      unconfirmedSent: selectedAgg.unconfirmedSent,
      totalSent: selectedAgg.billableCount + selectedAgg.freeCount,
    },
    freeServiceAllowance: {
      used: Math.min(FREE_SERVICE_MESSAGES_PER_MONTH, selectedAgg.freeServiceUsed),
      limit: FREE_SERVICE_MESSAGES_PER_MONTH,
    },
    dailySeries,
    byCategory: buildCategoryBreakdown(selectedAgg),
    byCountry: buildCountryBreakdown(selectedAgg),
    byCountryCategory: buildCountryCategoryBreakdown(selectedAgg),
    rateCardEffectiveDate: WHATSAPP_RATE_CARD_EFFECTIVE_DATE,
    fetchedAt: now.toISOString(),
    cached,
  };
}
