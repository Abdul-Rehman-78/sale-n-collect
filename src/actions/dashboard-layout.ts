"use server";

import { resolveInsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import {
  clearAccountSetting,
  getAccountSettingCached,
  getAppSettingCached,
  setAccountSetting,
  setAppSetting,
} from "@/lib/app-settings";
import {
  DASHBOARD_COMPANY_DEFAULT_LAYOUT_KEY,
  parseStoredDashboardLayout,
  personalDashboardLayoutKey,
  sanitizeDashboardLayout,
} from "@/lib/dashboard/layout-schema";
import { buildPresetLayout, resolveSmartDefaultPreset } from "@/lib/dashboard/presets";
import type { DashboardLayoutConfig, DashboardLayoutMeta } from "@/lib/dashboard/types";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

const DASHBOARD_VIEW = "main.dashboard.view" as PermissionKey;

function canManageCompanyDefault(role: string | null | undefined): boolean {
  return role === "admin" || role === "superadmin";
}

export async function getResolvedDashboardLayoutForSession(): Promise<{
  layout: DashboardLayoutConfig;
  meta: DashboardLayoutMeta;
}> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(DASHBOARD_VIEW, permissions);
  const tenantId = (await requireTenantId("DashboardLayout")).trim();
  const caps = resolveInsightsHubCapabilities(permissions);

  const [personalRaw, companyRaw] = await Promise.all([
    getAccountSettingCached(personalDashboardLayoutKey(user.id, tenantId)),
    getAppSettingCached(DASHBOARD_COMPANY_DEFAULT_LAYOUT_KEY),
  ]);

  const personal = parseStoredDashboardLayout(personalRaw, caps);
  const company = parseStoredDashboardLayout(companyRaw, caps);
  const canSaveCompanyDefault = canManageCompanyDefault(user.role);

  if (personal) {
    return {
      layout: personal,
      meta: {
        source: "personal",
        hasPersonalOverride: true,
        hasCompanyDefault: Boolean(company),
        canSaveCompanyDefault,
      },
    };
  }

  if (company) {
    return {
      layout: company,
      meta: {
        source: "company",
        hasPersonalOverride: false,
        hasCompanyDefault: true,
        canSaveCompanyDefault,
      },
    };
  }

  return {
    layout: buildPresetLayout(resolveSmartDefaultPreset(caps), caps),
    meta: {
      source: "default",
      hasPersonalOverride: false,
      hasCompanyDefault: false,
      canSaveCompanyDefault,
    },
  };
}

export async function savePersonalDashboardLayout(
  input: unknown
): Promise<
  | { ok: true; layout: DashboardLayoutConfig; meta: DashboardLayoutMeta }
  | { ok: false; message: string }
> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(DASHBOARD_VIEW, permissions);
    const tenantId = (await requireTenantId("DashboardLayout")).trim();
    const caps = resolveInsightsHubCapabilities(permissions);

    const layout = sanitizeDashboardLayout(input, caps);
    await setAccountSetting(personalDashboardLayoutKey(user.id, tenantId), JSON.stringify(layout));

    const companyRaw = await getAppSettingCached(DASHBOARD_COMPANY_DEFAULT_LAYOUT_KEY);
    return {
      ok: true,
      layout,
      meta: {
        source: "personal",
        hasPersonalOverride: true,
        hasCompanyDefault: Boolean(companyRaw),
        canSaveCompanyDefault: canManageCompanyDefault(user.role),
      },
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save dashboard layout.",
    };
  }
}

export async function saveCompanyDefaultDashboardLayout(
  input: unknown
): Promise<
  | { ok: true; layout: DashboardLayoutConfig; meta: DashboardLayoutMeta }
  | { ok: false; message: string }
> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(DASHBOARD_VIEW, permissions);
    if (!canManageCompanyDefault(user.role)) {
      return { ok: false, message: "Only company administrators can set the company default dashboard." };
    }
    const tenantId = (await requireTenantId("DashboardLayout")).trim();
    const caps = resolveInsightsHubCapabilities(permissions);

    const layout = sanitizeDashboardLayout(input, caps);
    await Promise.all([
      setAppSetting(DASHBOARD_COMPANY_DEFAULT_LAYOUT_KEY, JSON.stringify(layout)),
      // Clear admin's personal override so their view reflects the newly saved company default
      clearAccountSetting(personalDashboardLayoutKey(user.id, tenantId)),
    ]);

    return {
      ok: true,
      layout,
      meta: {
        source: "company",
        hasPersonalOverride: false,
        hasCompanyDefault: true,
        canSaveCompanyDefault: true,
      },
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save company default dashboard.",
    };
  }
}

export async function resetPersonalDashboardLayout(): Promise<
  | { ok: true; layout: DashboardLayoutConfig; meta: DashboardLayoutMeta }
  | { ok: false; message: string }
> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(DASHBOARD_VIEW, permissions);
    const tenantId = (await requireTenantId("DashboardLayout")).trim();
    const caps = resolveInsightsHubCapabilities(permissions);

    await clearAccountSetting(personalDashboardLayoutKey(user.id, tenantId));
    const companyRaw = await getAppSettingCached(DASHBOARD_COMPANY_DEFAULT_LAYOUT_KEY);
    const company = parseStoredDashboardLayout(companyRaw, caps);
    const fallback = company ?? buildPresetLayout(resolveSmartDefaultPreset(caps), caps);

    return {
      ok: true,
      layout: fallback,
      meta: {
        source: company ? "company" : "default",
        hasPersonalOverride: false,
        hasCompanyDefault: Boolean(company),
        canSaveCompanyDefault: canManageCompanyDefault(user.role),
      },
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not reset dashboard layout.",
    };
  }
}
