import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import { cookies } from "next/headers";
import { isSuperadmin } from "@/lib/auth/roles";
import { resolveRequestSession } from "@/lib/auth/request-session";
import { db } from "@/lib/db";
import { ACTING_TENANT_COOKIE } from "@/lib/session-constants";

/** Tenant id of the platform superadmin. It is not a company and owns no ERP data. */
export const PLATFORM_TENANT = "platform";

/** Tenant whose ERP a superadmin is currently viewing for support. */
export { ACTING_TENANT_COOKIE };

/** Tenant that owns platform-wide settings rows (approval queue, platform defaults). */
export const PLATFORM_SETTINGS_TENANT = PLATFORM_TENANT;

/** Tables with no tenantId column — they are reached through a tenant-scoped parent. */
const TENANTLESS_TABLES = new Set([
  "DocumentLine",
  "JournalLine",
  "FbrSubmissionLog",
  "BomLine",
  "CollectionInvoiceLine",
  "PlatformTemplate",
]);

/**
 * Tables the application scopes by hand instead of automatically:
 * identity tables used before a session exists, and shared FBR code lists.
 */
const MANUALLY_SCOPED_TABLES = new Set([
  "AppUser",
  "AppLlmProviderSettings",
  "Company",
  "AppSetting",
  "FbrRefProvince",
  "FbrRefUom",
  "FbrRefHsUom",
  "FbrRefHsCode",
  "FbrRefTransType",
  "FbrRefSroSchedule",
  "FbrRefSroItem",
  "FbrRefSaleTypeRate",
  // Email control center: accessed through email-center store modules, scoped by hand.
  "PlatformEmailProvider",
  "CompanyEmailProvider",
  "CompanyEmailSettings",
  "EmailConnectionState",
  "CompanyEmailImapMailbox",
  "EmailOauthConnection",
  "EmailOauthPendingState",
  "EmailInboundRoute",
  "EmailMessage",
  "EmailSuppression",
  "EmailSendWebhookEvent",
  "EmailProviderObservation",
  "EmailQuotaPolicy",
  "EmailDailyBucket",
  "EmailQuotaReservation",
  "EmailQuotaEvent",
  "EmailMailboxSyncState",
  // Centralized template management:
  "TenantTemplateConfig",
]);

export function isAutoScopedTable(table: string) {
  return !TENANTLESS_TABLES.has(table) && !MANUALLY_SCOPED_TABLES.has(table);
}

export class TenantScopeError extends Error {
  constructor(table: string) {
    super(
      `No company is selected for this session, so ${table} cannot be read or written. ` +
        `Sign in to a company, or pick a company in the Super Admin console.`
    );
    this.name = "TenantScopeError";
  }
}

const bypass = new AsyncLocalStorage<true>();

/**
 * Run platform-level work that legitimately crosses tenants: sign-in, sign-up,
 * and the Super Admin console. Everything else stays scoped to one company.
 */
export function runUnscoped<T>(fn: () => Promise<T>): Promise<T> {
  return bypass.run(true, fn);
}

export function isUnscoped() {
  return bypass.getStore() === true;
}

/**
 * Reads a request cookie. Errors are deliberately not caught: outside a request
 * `cookies()` throws the signal Next uses to switch a route to dynamic
 * rendering, and swallowing it would prerender one company's data for everyone.
 */
async function readCookie(name: string) {
  const jar = await cookies();
  return jar.get(name)?.value ?? null;
}

/** Ignore acting-tenant cookie when the company row no longer exists (e.g. after deletion). */
const resolveSuperadminActingTenantId = cache(async (): Promise<string | null> => {
  const acting = (await readCookie(ACTING_TENANT_COOKIE))?.trim();
  if (!acting || acting === PLATFORM_TENANT) return null;

  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: acting } }));
  if (!company) return null;
  return acting;
});

/**
 * Company tenant that owns the data for the current request, or null when the
 * caller is not attached to a company (signed out, or superadmin with no
 * company selected).
 */
export async function currentTenantId(): Promise<string | null> {
  const session = await resolveRequestSession();
  if (!session) return null;

  const tenantId = session.tenantId.trim();
  if (!tenantId) return null;

  // Only a real superadmin may act inside another company; a platform-tenant user without the
  // superadmin role must never honour the (unsigned) acting-company cookie.
  if (isSuperadmin(session.role)) {
    return resolveSuperadminActingTenantId();
  }

  return tenantId;
}

export async function requireTenantId(table = "company data") {
  const tenantId = await currentTenantId();
  if (!tenantId) throw new TenantScopeError(table);
  return tenantId;
}
