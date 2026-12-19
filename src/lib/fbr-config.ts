import { cache } from "react";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import { DEFAULT_ASSIGNED_SCENARIOS, isLegacyAssignedScenarioList } from "@/lib/fbr-scenarios";
import { FBR_ENDPOINTS } from "@/lib/fbr-constants";
import { nowIso } from "@/lib/format";
import type { FbrConfig } from "@/types/database";

/** PRAL sandbox URLs (validate = “get”, post = “post”) — fixed; not stored per tenant. */
export const FBR_SANDBOX_VALIDATE_URL = FBR_ENDPOINTS.validateSandbox;
export const FBR_SANDBOX_POST_URL = FBR_ENDPOINTS.postSandbox;

async function resolveFbrConfigTenantId() {
  return requireTenantId("FbrConfig");
}

function defaultFbrConfigData(tenantId: string, opts?: { sandboxToken?: string; productionToken?: string }) {
  const envSandbox = opts?.sandboxToken ?? process.env.FBR_SANDBOX_TOKEN ?? "";
  const envProd = opts?.productionToken ?? process.env.FBR_PRODUCTION_TOKEN ?? "";
  const useSimulator = !envSandbox.trim() && !envProd.trim();

  return {
    tenantId,
    environment: "sandbox",
    useSimulator,
    sandboxToken: envSandbox.trim(),
    productionToken: envProd.trim(),
    businessActivity: "Manufacturer",
    businessSector: "All Other Sectors",
    assignedScenarios: DEFAULT_ASSIGNED_SCENARIOS.join(","),
    statlCheckEnabled: true,
    updatedAt: nowIso(),
  };
}

function productionTokenSaved(value?: string | null) {
  const token = value?.trim() ?? "";
  return Boolean(token) && !token.startsWith("••");
}

/** Prefer the company row that actually holds the production token. */
export function selectActiveFbrConfig(rows: FbrConfig[]): FbrConfig | null {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => {
    const score = (row: FbrConfig) =>
      (productionTokenSaved(row.productionToken) ? 4 : 0) +
      (row.environment === "production" ? 2 : 0) +
      (row.useSimulator ? 0 : 1);
    const byScore = score(b) - score(a);
    if (byScore) return byScore;
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  })[0];
}

/** Copy a saved production token onto other company rows. Called after save, not on read. */
export async function syncStaleFbrConfigRows(chosen: FbrConfig) {
  if (!productionTokenSaved(chosen.productionToken)) return;

  const rows = await db.fbrConfig.findMany({ where: { tenantId: chosen.tenantId } });
  const stale = rows.filter(
    (row) =>
      row.id !== chosen.id &&
      (!productionTokenSaved(row.productionToken) ||
        row.environment !== "production" ||
        row.useSimulator),
  );
  for (const row of stale) {
    try {
      await db.fbrConfig.update({
        where: { id: row.id },
        data: {
          environment: "production",
          useSimulator: false,
          productionToken: chosen.productionToken,
          updatedAt: nowIso(),
        },
      });
    } catch {
      // The chosen row is already saved.
    }
  }
}

async function migrateLegacyAssignedScenarios(existing: FbrConfig) {
  const ids = parseAssignedScenarios(existing);
  if (!isLegacyAssignedScenarioList(ids)) return existing;

  const wasServicesOnly = ids.length === 2 && ids.includes("SN018") && ids.includes("SN019");

  return db.fbrConfig.update({
    where: { id: existing.id },
    data: {
      assignedScenarios: DEFAULT_ASSIGNED_SCENARIOS.join(","),
      ...(wasServicesOnly
        ? { businessActivity: "Manufacturer", businessSector: "All Other Sectors" }
        : {}),
      updatedAt: nowIso(),
    },
  });
}

/** Resolve the active FbrConfig from pre-fetched rows (creating a default row only when none exist). */
export async function resolveFbrConfigFromRows(tenantId: string, rows: FbrConfig[]): Promise<FbrConfig> {
  const existing = selectActiveFbrConfig(rows);
  if (existing) {
    return migrateLegacyAssignedScenarios(existing);
  }
  // Tokens are never inherited from another tenant — each company holds its own.
  try {
    return await db.fbrConfig.create({
      data: defaultFbrConfigData(tenantId),
    });
  } catch {
    const fallback = await db.fbrConfig.findFirst({ where: { tenantId } });
    if (fallback) return fallback;
    throw new Error("Could not load FBR configuration");
  }
}

const getFbrConfigForTenantCached = cache(async (tenantId: string): Promise<FbrConfig> => {
  const rows = await db.fbrConfig.findMany({ where: { tenantId } });
  return resolveFbrConfigFromRows(tenantId, rows);
});

export async function getFbrConfig(): Promise<FbrConfig> {
  const tenantId = await resolveFbrConfigTenantId();
  if (process.env.VITEST === "true") {
    const rows = await db.fbrConfig.findMany({ where: { tenantId } });
    return resolveFbrConfigFromRows(tenantId, rows);
  }
  return getFbrConfigForTenantCached(tenantId);
}

export async function getActiveFbrToken(
  config?: FbrConfig,
  targetEnvironment?: "sandbox" | "production",
) {
  const cfg = config ?? (await getFbrConfig());
  const env =
    targetEnvironment ?? (cfg.environment === "production" ? "production" : "sandbox");
  const token =
    env === "production"
      ? cfg.productionToken || process.env.FBR_PRODUCTION_TOKEN || ""
      : cfg.sandboxToken || process.env.FBR_SANDBOX_TOKEN || "";
  return token.trim();
}

export function parseAssignedScenarios(config: FbrConfig): string[] {
  return config.assignedScenarios
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isSandboxEnvironment(config: FbrConfig) {
  return config.environment !== "production";
}

/** PRAL validate/post target: document fiscal env overrides tenant default when set. */
export function resolveFbrApiEnvironment(
  config: FbrConfig,
  targetEnvironment?: "sandbox" | "production",
): "sandbox" | "production" {
  if (targetEnvironment) return targetEnvironment;
  return config.environment === "production" ? "production" : "sandbox";
}

/** Live PRAL APIs: production invoices use the production token whenever it exists. */
export function shouldUseLiveFbrApi(
  config: FbrConfig,
  fiscalEnv: "sandbox" | "production",
  token: string,
): boolean {
  if (!token.trim()) return false;
  if (fiscalEnv === "production") return true;
  return !config.useSimulator;
}
