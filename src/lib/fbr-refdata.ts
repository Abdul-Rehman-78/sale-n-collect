import { db } from "@/lib/db";
import { FBR_ENDPOINTS, isSro297SaleType, SRO_297_SALE_TYPE } from "@/lib/fbr-constants";
import { uniqueScenarioSaleTypes } from "@/lib/fbr-scenarios";
import { getActiveFbrToken } from "@/lib/fbr-config";
import { fbrOutboundFetch } from "@/lib/fbr-http";
import { nowIso } from "@/lib/format";

/**
 * FBR code lists (provinces, UoMs, HS codes, SRO schedules) are public reference
 * data shared by every company, so they live under one fixed tenant rather than
 * being copied per company.
 */
const TENANT = "demo";

async function fbrFetch(url: string, init?: RequestInit) {
  const token = await getActiveFbrToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init?.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fbrOutboundFetch(url, { ...init, headers });
  const text = await res.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  return { ok: res.ok, status: res.status, body };
}

export async function syncFbrProvinces() {
  const fetchedAt = nowIso();
  const { ok, body } = await fbrFetch(FBR_ENDPOINTS.provinces);
  if (!ok) {
    await db.fbrRefProvince.deleteMany({ where: { tenantId: TENANT } });
    await seedDefaultProvinces(fetchedAt);
    return 7;
  }

  const rows = Array.isArray(body) ? body : (body as { data?: unknown[] }).data || [];
  await db.fbrRefProvince.deleteMany({ where: { tenantId: TENANT } });
  if (rows.length) {
    await db.fbrRefProvince.createMany({
      data: rows.map((r: Record<string, unknown>) => ({
        code: String(r.stateProvinceCode ?? r.code ?? r.id ?? ""),
        name: String(r.stateProvinceDesc ?? r.name ?? r.description ?? ""),
        fetchedAt,
      })),
    });
  } else {
    await seedDefaultProvinces(fetchedAt);
  }
  return rows.length || 7;
}

async function seedDefaultProvinces(fetchedAt: string) {
  const defaults = [
    { code: "1", name: "Punjab" },
    { code: "2", name: "Sindh" },
    { code: "3", name: "Khyber Pakhtunkhwa" },
    { code: "4", name: "Balochistan" },
    { code: "5", name: "Islamabad Capital Territory" },
    { code: "6", name: "Azad Jammu and Kashmir" },
    { code: "7", name: "Gilgit Baltistan" },
  ];
  await db.fbrRefProvince.createMany({
    data: defaults.map((d) => ({ ...d, fetchedAt })),
  });
}

export async function syncFbrUoms() {
  const fetchedAt = nowIso();
  const { ok, body } = await fbrFetch(FBR_ENDPOINTS.uom);
  const rows = ok
    ? Array.isArray(body)
      ? body
      : (body as { data?: unknown[] }).data || []
    : [];

  await db.fbrRefUom.deleteMany({ where: { tenantId: TENANT } });
  if (rows.length) {
    await db.fbrRefUom.createMany({
      data: rows.map((r: Record<string, unknown>) => ({
        code: String(r.uoM_ID ?? r.code ?? r.id ?? ""),
        name: String(r.description ?? r.name ?? r.uoM ?? ""),
        fetchedAt,
      })),
    });
  } else {
    await db.fbrRefUom.createMany({
      data: [
        { code: "PCS", name: "Numbers, pieces, units", fetchedAt },
        { code: "KGS", name: "Kilogram", fetchedAt },
        { code: "MTS", name: "Metric Ton", fetchedAt },
      ],
    });
  }
  return rows.length || 3;
}

export async function syncFbrHsCodes() {
  const fetchedAt = nowIso();
  const { ok, body } = await fbrFetch(FBR_ENDPOINTS.itemdesccode);
  const rows = ok
    ? Array.isArray(body)
      ? body
      : (body as { data?: unknown[] }).data || []
    : [];

  await db.fbrRefHsCode.deleteMany({ where: { tenantId: TENANT } });
  const slice = rows.slice(0, 500);
  if (slice.length) {
    await db.fbrRefHsCode.createMany({
      data: slice.map((r: Record<string, unknown>) => ({
        hsCode: String(r.hsCode ?? r.hS_CODE ?? ""),
        description: String(r.description ?? r.itemDescription ?? ""),
        fetchedAt,
      })),
    });
  }
  return slice.length;
}

export async function syncFbrTransTypes() {
  const fetchedAt = nowIso();
  const { ok, body } = await fbrFetch(FBR_ENDPOINTS.transtypecode);
  const rows = ok
    ? Array.isArray(body)
      ? body
      : (body as { data?: unknown[] }).data || []
    : [];

  await db.fbrRefTransType.deleteMany({ where: { tenantId: TENANT } });
  if (rows.length) {
    await db.fbrRefTransType.createMany({
      data: rows.map((r: Record<string, unknown>) => ({
        transTypeId: String(r.transactioN_TYPE_ID ?? r.id ?? ""),
        name: String(r.transactioN_DESC ?? r.name ?? ""),
        fetchedAt,
      })),
    });
  }
  return rows.length;
}

export async function syncFbrSaleTypeRates(date?: string) {
  const fetchedAt = nowIso();
  const effectiveDate = date || new Date().toISOString().slice(0, 10);
  const url = `${FBR_ENDPOINTS.saleTypeToRate}?date=${effectiveDate}&transTypeId=18&originationSupplier=1`;
  const { ok, body } = await fbrFetch(url);
  const rows = ok
    ? Array.isArray(body)
      ? body
      : (body as { data?: unknown[] }).data || []
    : [];

  await db.fbrRefSaleTypeRate.deleteMany({ where: { tenantId: TENANT } });
  if (rows.length) {
    await db.fbrRefSaleTypeRate.createMany({
      data: rows.map((r: Record<string, unknown>) => ({
        saleType: String(r.saleType ?? r.saleTypeDesc ?? ""),
        rateId: String(r.rateId ?? r.ratE_ID ?? ""),
        rateDesc: String(r.rateDesc ?? r.ratE_DESC ?? ""),
        transTypeId: String(r.transTypeId ?? "18"),
        originationSupplier: String(r.originationSupplier ?? "1"),
        effectiveDate,
        fetchedAt,
      })),
    });
  } else {
    await seedDefaultSaleTypeRates(fetchedAt, effectiveDate);
  }
  return rows.length || 4;
}

async function seedDefaultSaleTypeRates(fetchedAt: string, effectiveDate: string) {
  const saleTypes = uniqueScenarioSaleTypes();
  const defaults = saleTypes.map((saleType, index) => {
    let rateDesc = "18%";
    if (saleType === "Exempt Goods") rateDesc = "Exempt";
    else if (saleType === "Goods at zero-rate") rateDesc = "0%";
    else if (saleType === "Goods at Reduced Rate") rateDesc = "5%";
    else if (saleType === SRO_297_SALE_TYPE || isSro297SaleType(saleType)) rateDesc = "25%";
    else if (saleType === "Services") rateDesc = "5%";
    else if (saleType === "Goods (FED in ST Mode)") rateDesc = "8%";
    else if (saleType === "Services (FED in ST Mode)") rateDesc = "8%";
    else if (saleType.includes("FED in ST")) rateDesc = "18%";
    return { saleType, rateId: String(index + 1), rateDesc };
  });

  await db.fbrRefSaleTypeRate.createMany({
    data: defaults.map((d) => ({
      ...d,
      transTypeId: "18",
      originationSupplier: "1",
      effectiveDate,
      fetchedAt,
    })),
  });
}

export async function syncFbrSroSchedules(rateId = "1", date?: string) {
  const fetchedAt = nowIso();
  const effectiveDate = date || new Date().toISOString().slice(0, 10);
  const url = `${FBR_ENDPOINTS.sroSchedule}?rate_id=${rateId}&date=${effectiveDate}&origination_supplier_csv=1`;
  const { ok, body } = await fbrFetch(url);
  const rows = ok
    ? Array.isArray(body)
      ? body
      : (body as { data?: unknown[] }).data || []
    : [];

  await db.fbrRefSroSchedule.deleteMany({ where: { tenantId: TENANT } });
  if (rows.length) {
    await db.fbrRefSroSchedule.createMany({
      data: rows.map((r: Record<string, unknown>) => ({
        sroId: String(r.sroId ?? r.srO_ID ?? ""),
        scheduleNo: String(r.scheduleNo ?? r.srO_SCHEDULE_NO ?? ""),
        rateId,
        fetchedAt,
      })),
    });
  }
  return rows.length;
}

export async function syncFbrSroItems(sroId: string, date?: string) {
  const fetchedAt = nowIso();
  const effectiveDate = date || new Date().toISOString().slice(0, 10);
  const url = `${FBR_ENDPOINTS.sroItem}?date=${effectiveDate}&sro_id=${sroId}`;
  const { ok, body } = await fbrFetch(url);
  const rows = ok
    ? Array.isArray(body)
      ? body
      : (body as { data?: unknown[] }).data || []
    : [];

  if (rows.length) {
    await db.fbrRefSroItem.createMany({
      data: rows.map((r: Record<string, unknown>) => ({
        sroId,
        itemSerialNo: String(r.itemSerialNo ?? r.srO_ITEM_ID ?? ""),
        description: String(r.description ?? ""),
        fetchedAt,
      })),
    });
  }
  return rows.length;
}

const REFERENCE_CACHE_TTL_MS = 5 * 60_000;
let referenceCache: { at: number; value: ReturnType<typeof loadFbrReferenceLists> } | null = null;

function loadFbrReferenceLists() {
  return Promise.all([listFbrProvinces(), listFbrUoms(), listSaleTypeRates(), listSroSchedules(), listSroItems()]);
}

/**
 * The five FBR reference tables the invoice editor needs. They are platform-wide and change only on a sync,
 * so the editor reads them from a short in-memory cache instead of running five queries on every open.
 * Empty or failed reads are never cached.
 */
export async function listFbrEditorReferenceData() {
  const cached = referenceCache;
  if (cached && Date.now() - cached.at < REFERENCE_CACHE_TTL_MS) return cached.value;
  const value = loadFbrReferenceLists();
  const entry = { at: Date.now(), value };
  referenceCache = entry;
  try {
    const [provinces, , saleTypeRates] = await value;
    if (!provinces.length || !saleTypeRates.length) referenceCache = null;
  } catch (error) {
    referenceCache = null;
    throw error;
  }
  return value;
}

export function invalidateFbrReferenceCache() {
  referenceCache = null;
}

export async function syncAllFbrReferenceData() {
  invalidateFbrReferenceCache();
  const results = {
    provinces: await syncFbrProvinces(),
    uoms: await syncFbrUoms(),
    hsCodes: await syncFbrHsCodes(),
    transTypes: await syncFbrTransTypes(),
    saleTypeRates: await syncFbrSaleTypeRates(),
    sroSchedules: await syncFbrSroSchedules(),
  };

  const cfg = await db.fbrConfig.findFirst({ where: { tenantId: TENANT } });
  if (cfg) {
    await db.fbrConfig.update({
      where: { id: cfg.id },
      data: { refDataSyncedAt: nowIso(), updatedAt: nowIso() },
    });
  }

  invalidateFbrReferenceCache();
  return results;
}

export async function checkStatl(regno: string, date?: string) {
  const effectiveDate = date || new Date().toISOString().slice(0, 10);
  const { ok, body } = await fbrFetch(FBR_ENDPOINTS.statl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ regno, date: effectiveDate }),
  });
  return { ok, body };
}

export async function getRegType(registrationNo: string) {
  const { ok, body } = await fbrFetch(FBR_ENDPOINTS.getRegType, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ Registration_No: registrationNo }),
  });
  return { ok, body };
}

/**
 * Asks PRAL whether an NTN (7 digits) or CNIC (13 digits) is registered.
 * Returns null when the lookup is unavailable so callers can fall back.
 */
export async function lookupBuyerRegistrationType(registrationNo: string): Promise<"Registered" | "Unregistered" | null> {
  const digits = registrationNo.replace(/\D/g, "");
  if (digits.length !== 7 && digits.length !== 13) return null;
  try {
    const { ok, body } = await getRegType(digits);
    if (!ok || !body || typeof body !== "object") return null;
    const raw = String((body as Record<string, unknown>).REGISTRATION_TYPE ?? "").trim().toLowerCase();
    if (raw === "registered") return "Registered";
    if (raw === "unregistered") return "Unregistered";
    return null;
  } catch {
    return null;
  }
}

export async function listFbrProvinces() {
  return db.fbrRefProvince.findMany({ where: { tenantId: TENANT }, orderBy: { name: "asc" } });
}

export async function listFbrUoms() {
  return db.fbrRefUom.findMany({ where: { tenantId: TENANT }, orderBy: { name: "asc" } });
}

export async function listFbrHsCodes(query?: string) {
  const rows = await db.fbrRefHsCode.findMany({ where: { tenantId: TENANT }, take: 200 });
  if (!query?.trim()) return rows;
  const q = query.trim().toLowerCase();
  return rows.filter((r) => r.hsCode.includes(q) || r.description.toLowerCase().includes(q));
}

export async function listSaleTypeRates(saleType?: string) {
  const rows = await db.fbrRefSaleTypeRate.findMany({ where: { tenantId: TENANT } });
  if (!saleType) return rows;
  return rows.filter((r) => r.saleType === saleType);
}

export async function listSroSchedules() {
  return db.fbrRefSroSchedule.findMany({ where: { tenantId: TENANT } });
}

export async function listSroItems(sroId?: string) {
  const rows = await db.fbrRefSroItem.findMany({ where: { tenantId: TENANT } });
  if (!sroId) return rows;
  return rows.filter((r) => r.sroId === sroId);
}

export function resolveUomDescription(uomCode: string, fbrUoms: { code: string; name: string }[]) {
  const code = uomCode.trim().toUpperCase();
  const match =
    fbrUoms.find((u) => u.code.toUpperCase() === code) ||
    fbrUoms.find((u) => u.name.toLowerCase().includes(uomCode.toLowerCase()));
  if (match) return match.name;
  const map: Record<string, string> = {
    PCS: "Numbers, pieces, units",
    KG: "KG",
    KGS: "KG",
    MT: "MT",
    MTS: "Metric Ton",
  };
  return map[code] || uomCode || "Numbers, pieces, units";
}
