"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  getActiveFbrToken,
  getFbrConfig,
  isSandboxEnvironment,
  parseAssignedScenarios,
  syncStaleFbrConfigRows,
} from "@/lib/fbr-config";
import {
  canShowSuperadminInvoiceSandboxUi,
  companyProductionTokenSaved,
  isDocumentSandboxFiscal,
  resolvePersistedFbrEnvironment,
} from "@/lib/fbr-sandbox-access";
import { readProductionLiveAt, saveCompanyOps, loadCompanyOps } from "@/lib/superadmin/platform-company-ops-persist";
import { buildFbrPayload, fiscalizeInvoice } from "@/lib/fbr";
import { callFbrValidate } from "@/lib/fbr-api";
import { mergeSandboxTokenInputs } from "@/lib/fbr-sandbox-credential";
import {
  describeSandboxTokenProbe,
  sandboxCredentialProbeError,
  type SandboxCredentialProbe,
} from "@/lib/fbr-sandbox-probe";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { hasPermission } from "@/lib/permissions/require";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { syncAllFbrReferenceData, listFbrEditorReferenceData, invalidateFbrReferenceCache, listFbrProvinces, listFbrUoms, listSaleTypeRates, listSroSchedules, listSroItems } from "@/lib/fbr-refdata";
import { mergeSaleTypeRatesWithDefaults } from "@/lib/fbr-sale-type-rate";
import { nowIso } from "@/lib/format";
import type { FbrConfig } from "@/types/database";

function canUseFbrEditorData(permissions: Awaited<ReturnType<typeof requireSessionPermissions>>["permissions"]) {
  if (hasPermission("settings.fbr.update" as PermissionKey, permissions)) return true;
  for (const type of ["sale_invoice", "sale_invoice_nontax", "sale_return"] as const) {
    for (const action of ["draft-create", "draft-update", "update", "fiscalize"] as const) {
      if (hasPermission(documentActionKey(type, action), permissions)) return true;
    }
  }
  return false;
}

export async function loadFbrSettings() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.fbr.view" as PermissionKey, permissions);
  const config = await getFbrConfig();
  const sandboxTokenConfigured = Boolean(
    (await getActiveFbrToken(config)) || process.env.FBR_SANDBOX_TOKEN?.trim()
  );
  const productionTokenConfigured = Boolean(
    config.productionToken?.trim() || process.env.FBR_PRODUCTION_TOKEN?.trim()
  );
  const [provinces, uoms, saleTypeRates, sroSchedules] = await Promise.all([
    listFbrProvinces(),
    listFbrUoms(),
    listSaleTypeRates(),
    listSroSchedules(),
  ]);
  return {
    config: {
      ...config,
      sandboxToken: config.sandboxToken ? "••••••••" : "",
      productionToken: config.productionToken ? "••••••••" : "",
    },
    sandboxTokenConfigured,
    productionTokenConfigured,
    assignedScenarios: parseAssignedScenarios(config),
    provinces,
    uoms,
    saleTypeRates,
    sroSchedules,
  };
}

export async function saveFbrSettings(input: {
  environment: string;
  useSimulator: boolean;
  sandboxToken?: string;
  productionToken?: string;
  businessActivity: string;
  businessSector: string;
  assignedScenarios: string;
  statlCheckEnabled: boolean;
}) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.fbr.update" as PermissionKey, permissions);
  const existing = await getFbrConfig();
  const platformControlsSandbox = permissions.isSuperadminBypass;

  const data: Partial<FbrConfig> = {
    businessActivity: input.businessActivity,
    businessSector: input.businessSector,
    statlCheckEnabled: input.statlCheckEnabled,
    updatedAt: nowIso(),
  };

  if (platformControlsSandbox) {
    data.environment = input.environment;
    data.assignedScenarios = input.assignedScenarios;
    data.useSimulator = input.useSimulator;
    if (input.sandboxToken && !input.sandboxToken.startsWith("••")) {
      data.sandboxToken = input.sandboxToken.trim();
    }
  } else {
    data.environment = "production";
    data.assignedScenarios = existing.assignedScenarios;
    data.useSimulator = existing.useSimulator;
  }

  if (input.productionToken && !input.productionToken.startsWith("••")) {
    data.productionToken = input.productionToken.trim();
  }

  const tenantProductionToken =
    (typeof data.productionToken === "string" ? data.productionToken : existing.productionToken) || "";
  const productionTokenSaved = companyProductionTokenSaved({ productionToken: tenantProductionToken });
  data.environment = resolvePersistedFbrEnvironment(
    platformControlsSandbox ? input.environment : "production",
    tenantProductionToken,
  );
  if (!platformControlsSandbox) {
    data.environment = "production";
    data.assignedScenarios = existing.assignedScenarios;
  }
  if (productionTokenSaved) {
    data.environment = "production";
    data.useSimulator = false;
  }

  const environment = data.environment ?? existing.environment;
  const hasSandboxToken = Boolean(
    (data.sandboxToken ?? existing.sandboxToken)?.trim() || process.env.FBR_SANDBOX_TOKEN?.trim()
  );
  if (!productionTokenSaved && platformControlsSandbox && environment === "sandbox" && hasSandboxToken) {
    data.useSimulator = false;
  } else if (!productionTokenSaved && platformControlsSandbox) {
    data.useSimulator = input.useSimulator;
  }

  const saved = await db.fbrConfig.update({ where: { id: existing.id }, data });
  await syncStaleFbrConfigRows(saved);
  if (companyProductionTokenSaved({ productionToken: tenantProductionToken })) {
    try {
      const ops = await loadCompanyOps(existing.tenantId);
      if (!ops.productionLiveAt?.trim()) {
        await saveCompanyOps(existing.tenantId, {
          productionLiveAt: new Date().toISOString().slice(0, 10),
        });
      }
    } catch {
      // Token and production environment are already stored.
    }
  }
  revalidatePath("/maintain/fbr-settings");
}

export async function syncFbrReferenceDataAction() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.fbr.update" as PermissionKey, permissions);
  const result = await syncAllFbrReferenceData();
  revalidatePath("/maintain/fbr-settings");
  return result;
}

export async function getFbrEditorData(options?: { syncIfMissing?: boolean }) {
  const { permissions } = await requireSessionPermissions();
  if (!canUseFbrEditorData(permissions)) {
    guardPermission("settings.fbr.update" as PermissionKey, permissions);
  }
  const config = await getFbrConfig();
  const productionLiveAt = await readProductionLiveAt(config.tenantId);
  const isSandbox = canShowSuperadminInvoiceSandboxUi(permissions, config, {
    productionLiveAt,
  });
  let [provinces, uoms, saleTypeRates, sroSchedules, sroItems] = await listFbrEditorReferenceData();

  if (!provinces.length || !saleTypeRates.length) {
    if (options?.syncIfMissing === false) {
      throw new Error("FBR reference data is unavailable. Ask a platform administrator to sync FBR reference data, then retry.");
    }
    await syncAllFbrReferenceData();
    invalidateFbrReferenceCache();
    [provinces, uoms, saleTypeRates, sroSchedules, sroItems] = await Promise.all([
      listFbrProvinces(), listFbrUoms(), listSaleTypeRates(), listSroSchedules(), listSroItems(),
    ]);
  }

  return {
    assignedScenarios: parseAssignedScenarios(config),
    isSandbox,
    provinces: provinces.map((p) => ({ code: p.code, name: p.name })),
    uoms: uoms.map((u) => ({ code: u.code, name: u.name })),
    saleTypeRates: mergeSaleTypeRatesWithDefaults(
      saleTypeRates.map((r) => ({
        saleType: r.saleType,
        rateId: r.rateId,
        rateDesc: r.rateDesc,
      }))
    ),
    sroSchedules: sroSchedules.map((s) => ({ sroId: s.sroId, scheduleNo: s.scheduleNo })),
    sroItems: sroItems.map((s) => ({
      sroId: s.sroId,
      itemSerialNo: s.itemSerialNo,
      description: s.description,
    })),
  };
}

/** Test credentials from the settings form (token and/or PRAL links) without saving first. */
export async function testFbrSandboxCredentials(input: {
  postCredential: string;
  validateCredential: string;
}): Promise<SandboxCredentialProbe> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.fbr.update" as PermissionKey, permissions);

  let token = "";
  try {
    token = mergeSandboxTokenInputs(input.postCredential, input.validateCredential);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Invalid sandbox credentials",
      details: "",
    };
  }

  const config = await getFbrConfig();
  if (!token) {
    token = (await getActiveFbrToken(config)) || "";
  }

  if (!token) return sandboxCredentialProbeError(input.postCredential, input.validateCredential);
  return describeSandboxTokenProbe(token);
}

/** Ping PRAL sandbox validate + post URLs with the saved token (no real invoice). */
export async function testFbrSandboxEndpoints(): Promise<{ ok: boolean; message: string; details: string }> {
  const config = await getFbrConfig();
  if (!isSandboxEnvironment(config)) {
    return {
      ok: false,
      message: "Set active environment to Sandbox before testing PRAL sandbox URLs.",
      details: "",
    };
  }
  return testFbrSandboxCredentials({ postCredential: "", validateCredential: "" });
}

async function validateDocumentFbrImpl(documentId: string) {
  const { permissions } = await requireSessionPermissions();
  const doc = await db.document.findUnique({ where: { id: documentId }, include: { lines: true } });
  if (!doc) throw new Error("Document not found");
  guardPermission(documentActionKey(doc.type, "fiscalize"), permissions);
  const party = doc.partyId ? await db.party.findUnique({ where: { id: doc.partyId } }) : null;
  const config = await getFbrConfig();
  const payload = await buildFbrPayload(doc as import("@/types/database").DocumentWithRelations, party);
  const productionLiveAt = await readProductionLiveAt(config.tenantId);
  const fiscalEnv =
    permissions.isSuperadminBypass && isDocumentSandboxFiscal(doc, config, { productionLiveAt })
      ? "sandbox"
      : "production";
  return callFbrValidate(payload, fiscalEnv);
}

export async function runSandboxScenarioTest(scenarioId: string) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.fbr.update" as PermissionKey, permissions);
  return fiscalizeInvoice(scenarioId, "online");
}

export { listSroItems, listSaleTypeRates, listFbrUoms, listFbrProvinces };

export async function validateDocumentFbr(...args: Parameters<typeof validateDocumentFbrImpl>): ReturnType<typeof validateDocumentFbrImpl> {
  return meterCpu("action:fbr.validateDocumentFbr", () => validateDocumentFbrImpl(...args));
}
