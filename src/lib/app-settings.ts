import { db } from "@/lib/db";
import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";
import { PLATFORM_SETTINGS_TENANT, requireTenantId } from "@/lib/tenant-scope";

export const INVOICE_LOGO_KEY = "invoice_logo_url";
/** Sidebar header logo, set from My Company. Independent of the invoice print logo. */
export const SIDEBAR_LOGO_KEY = "company_sidebar_logo_url";
export const INVOICE_LOGO_POSITION_KEY = "invoice_logo_position";
export const INVOICE_LOGO_SIZE_KEY = "invoice_logo_size";
export const INVOICE_FBR_PLACEMENT_KEY = "invoice_fbr_placement";
export const INVOICE_PRINT_OPTIONS_KEY = "invoice_print_options";
export const INVOICE_DEFAULT_PRINT_TEMPLATE_KEY = "invoice_default_print_template_id";
export const INVOICE_DOC_PRINT_TEMPLATES_KEY = "invoice_doc_print_templates";
/** Company landline shown in the invoice footer (stored per tenant, not on the Company row). */
export const COMPANY_LANDLINE_KEY = "company_landline";
/** Invoice footer text edited on Print Formats (JSON: address, email, phone, landline). */
export const INVOICE_FOOTER_KEY = "invoice_footer";
/** @deprecated legacy free-position storage */
export const INVOICE_LOGO_OFFSET_KEY = "invoice_logo_offset";

/* Company-scoped settings: invoice logo, print options, catalog sync. */

export async function getAppSetting(key: string): Promise<string | null> {
  const tenantId = await requireTenantId("AppSetting");
  const row = await db.appSetting.findFirst({ where: { tenantId, key } });
  return row?.value ?? null;
}

// Short cross-request cache for settings the ERP layout reads on every navigation (logo, logo request).
// Writers in this file clear this instance's entry at once; other instances catch up within the TTL.
const appSettingReadCache = createTtlCache<string | null>(10_000, 500, Date.now, cacheMeterHooks("app-setting"));
const settingCacheKey = (tenantId: string, key: string) => `${tenantId}|${key}`;

/** Same value as getAppSetting, reused for a few seconds. Use it only for display reads that tolerate that lag. */
export async function getAppSettingCached(key: string): Promise<string | null> {
  const tenantId = await requireTenantId("AppSetting");
  return appSettingReadCache.get(settingCacheKey(tenantId, key), async () => {
    const row = await db.appSetting.findFirst({ where: { tenantId, key } });
    return row?.value ?? null;
  });
}

/**
 * Several settings at once, with one database read for the keys that are not cached (instead of one per key).
 * Use it where a page needs a fixed group of display settings, such as the ERP layout's logo keys.
 */
export async function getAppSettingsCached(keys: readonly string[]): Promise<Array<string | null>> {
  const tenantId = await requireTenantId("AppSetting");
  const missing: string[] = [];
  let resolveRows!: (rows: Map<string, string | null>) => void;
  let rejectRows!: (error: unknown) => void;
  const rows = new Promise<Map<string, string | null>>((resolve, reject) => {
    resolveRows = resolve;
    rejectRows = reject;
  });
  rows.catch(() => undefined);
  // Each loader runs synchronously inside get(), so `missing` is complete once every key has been asked for.
  const values = keys.map((key) =>
    appSettingReadCache.get(settingCacheKey(tenantId, key), async () => {
      missing.push(key);
      return (await rows).get(key) ?? null;
    }),
  );
  if (!missing.length) {
    resolveRows(new Map());
  } else {
    db.appSetting
      .findMany({ where: { tenantId, key: { in: missing } } })
      .then((found) => resolveRows(new Map(found.map((row) => [row.key, row.value ?? null] as const))), rejectRows);
  }
  return Promise.all(values);
}

/**
 * Several settings in one database read, never served from the cross-request cache. Use it where a
 * page needs a fixed group of settings that must be current (invoice print), instead of one read per key.
 */
export async function getAppSettingValues<K extends string>(keys: readonly K[]): Promise<Record<K, string | null>> {
  const tenantId = await requireTenantId("AppSetting");
  const rows = await db.appSetting.findMany({ where: { tenantId, key: { in: [...keys] } } });
  const byKey = new Map(rows.map((row) => [row.key, row.value ?? null] as const));
  return Object.fromEntries(keys.map((key) => [key, byKey.get(key) ?? null])) as Record<K, string | null>;
}

export async function setAppSetting(key: string, value: string) {
  const tenantId = await requireTenantId("AppSetting");
  await writeSetting(tenantId, key, value);
}

export async function clearAppSetting(key: string) {
  const tenantId = await requireTenantId("AppSetting");
  await db.appSetting.deleteMany({ where: { tenantId, key } });
  appSettingReadCache.invalidate(settingCacheKey(tenantId, key));
}

/* Platform-scoped settings: approval queue, login throttle, platform defaults. */

export async function getPlatformSetting(key: string): Promise<string | null> {
  const row = await db.appSetting.findFirst({ where: { tenantId: PLATFORM_SETTINGS_TENANT, key } });
  return row?.value ?? null;
}

export async function setPlatformSetting(key: string, value: string) {
  await writeSetting(PLATFORM_SETTINGS_TENANT, key, value);
}

export async function clearPlatformSetting(key: string) {
  await db.appSetting.deleteMany({ where: { tenantId: PLATFORM_SETTINGS_TENANT, key } });
}

/*
 * Account-scoped settings: password hashes and profiles. The key already
 * carries the user id, so these are read without a tenant — sign-in happens
 * before any company context exists.
 */

export async function getAccountSetting(key: string): Promise<string | null> {
  const row = await db.appSetting.findFirst({ where: { key } });
  return row?.value ?? null;
}

const accountSettingReadCache = createTtlCache<string | null>(15_000, 500, Date.now, cacheMeterHooks("account-setting"));

/** Same value as getAccountSetting, reused for a few seconds (sidebar layout on every navigation). */
export function getAccountSettingCached(key: string): Promise<string | null> {
  return accountSettingReadCache.get(key, () => getAccountSetting(key));
}

export async function setAccountSetting(key: string, value: string) {
  accountSettingReadCache.invalidate(key);
  const existing = await db.appSetting.findFirst({ where: { key } });
  if (existing) {
    await db.appSetting.update({ where: { id: existing.id }, data: { value } });
  } else {
    await db.appSetting.create({ data: { tenantId: PLATFORM_SETTINGS_TENANT, key, value } });
  }
  accountSettingReadCache.invalidate(key);
}

export async function clearAccountSetting(key: string) {
  await db.appSetting.deleteMany({ where: { key } });
  accountSettingReadCache.invalidate(key);
}

async function writeSetting(tenantId: string, key: string, value: string) {
  appSettingReadCache.invalidate(settingCacheKey(tenantId, key));
  const existing = await db.appSetting.findFirst({ where: { tenantId, key } });
  if (existing) {
    await db.appSetting.update({ where: { id: existing.id }, data: { value } });
  } else {
    await db.appSetting.create({ data: { tenantId, key, value } });
  }
  // Clear again after the write so a read that started during it cannot leave the old value behind.
  appSettingReadCache.invalidate(settingCacheKey(tenantId, key));
}

/* Platform request for a company logo. Stored on the company, cleared automatically once a logo exists. */

export const LOGO_REQUESTED_KEY = "platform_logo_requested";

export async function readCompanyLogoStatus(tenantId: string): Promise<{ uploaded: boolean; requested: boolean }> {
  const rows = await db.appSetting.findMany({
    where: { tenantId, key: { in: [INVOICE_LOGO_KEY, LOGO_REQUESTED_KEY] } },
  });
  const value = (key: string) => rows.find((row) => row.key === key)?.value ?? null;
  return {
    uploaded: Boolean(value(INVOICE_LOGO_KEY)),
    requested: value(LOGO_REQUESTED_KEY) === "true",
  };
}

export async function setCompanyLogoRequested(tenantId: string, requested: boolean) {
  if (requested) {
    await writeSetting(tenantId, LOGO_REQUESTED_KEY, "true");
    return;
  }
  await db.appSetting.deleteMany({ where: { tenantId, key: LOGO_REQUESTED_KEY } });
  appSettingReadCache.invalidate(settingCacheKey(tenantId, LOGO_REQUESTED_KEY));
}
