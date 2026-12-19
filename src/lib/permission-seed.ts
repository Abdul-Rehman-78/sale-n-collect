import "server-only";

import {
  INVOICE_DEFAULT_PRINT_TEMPLATE_KEY,
  INVOICE_DOC_PRINT_TEMPLATES_KEY,
} from "@/lib/app-settings";
import { db } from "@/lib/db";
import { ALL_PERMISSION_KEYS, DEFAULT_ORG_POLICY_ON_KEYS } from "@/lib/permissions/catalog";

const DEMO_TENANT = "demo";

function isoNow() {
  return new Date().toISOString();
}

/** Idempotent: one disabled row per catalog key for the tenant (not platform). */
export async function seedOrgPermissionPoliciesForTenant(tenantId: string) {
  if (tenantId === "platform") return;

  const now = isoNow();
  const existing = await db.orgPermissionPolicy.findMany({
    where: { tenantId },
  });
  const have = new Set(existing.map((row) => row.permissionKey));
  const missing = ALL_PERMISSION_KEYS.filter((key) => !have.has(key));
  if (missing.length === 0) return;

  const defaultOn = new Set<string>(DEFAULT_ORG_POLICY_ON_KEYS);
  await db.orgPermissionPolicy.createMany({
    data: missing.map((permissionKey) => ({
      tenantId,
      permissionKey,
      enabled: defaultOn.has(permissionKey),
      updatedBy: null,
      createdAt: now,
      updatedAt: now,
    })),
  });
}

function remapTemplateId(value: string, idMap: Map<string, string>) {
  const trimmed = value.trim();
  return idMap.get(trimmed) ?? trimmed;
}

async function remapTenantPrintAppSettings(tenantId: string, idMap: Map<string, string>) {
  if (idMap.size === 0) return;

  const defaultRow = await db.appSetting.findFirst({
    where: { tenantId, key: INVOICE_DEFAULT_PRINT_TEMPLATE_KEY },
  });
  if (defaultRow) {
    const remapped = remapTemplateId(defaultRow.value, idMap);
    if (remapped !== defaultRow.value) {
      await db.appSetting.update({
        where: { id: defaultRow.id },
        data: { value: remapped },
      });
    }
  }

  const docRow = await db.appSetting.findFirst({
    where: { tenantId, key: INVOICE_DOC_PRINT_TEMPLATES_KEY },
  });
  if (!docRow?.value) return;

  try {
    const parsed = JSON.parse(docRow.value) as Record<string, string>;
    if (!parsed || typeof parsed !== "object") return;

    let changed = false;
    const next: Record<string, string> = {};
    for (const [documentId, templateId] of Object.entries(parsed)) {
      const remapped = remapTemplateId(templateId, idMap);
      next[documentId] = remapped;
      if (remapped !== templateId) changed = true;
    }
    if (changed) {
      await db.appSetting.update({
        where: { id: docRow.id },
        data: { value: JSON.stringify(next) },
      });
    }
  } catch {
    /* ignore invalid JSON */
  }
}

/**
 * Copy demo PrintFormat rows for a tenant with new ids and remap invoice template
 * AppSetting keys. Skips when the tenant already has any print format.
 */
export async function copyDemoPrintFormatsToTenant(tenantId: string) {
  if (tenantId === "platform" || tenantId === DEMO_TENANT) return;

  const existingCount = await db.printFormat.count({ where: { tenantId } });
  if (existingCount > 0) return;

  const demoRows = await db.printFormat.findMany({ where: { tenantId: DEMO_TENANT } });
  if (demoRows.length === 0) return;

  const idMap = new Map<string, string>();
  for (const row of demoRows) {
    const copy = await db.printFormat.create({
      data: {
        tenantId,
        name: row.name,
        body: row.body,
      },
    });
    idMap.set(row.id, copy.id);
  }

  await remapTenantPrintAppSettings(tenantId, idMap);
}
