import "server-only";

import { clearCollectionPrintCaches } from "@/lib/collections/print-caches";
import { collectionFlyerById, type CollectionFlyerId } from "@/lib/collections/invoice-services";
import { db } from "@/lib/db";
import { PLATFORM_TENANT } from "@/lib/tenant-scope";
import {
  COLLECTION_FLYER_ID_TO_TEMPLATE_ID,
  TEMPLATE_ID_TO_COLLECTION_FLYER_ID,
} from "@/lib/templates/catalog";

export const TENANT_COLLECTION_FLYER_GRANT_KEY = "tenant_collection_flyer_grant_v1";

export function parseCollectionFlyerGrant(raw: string | null | undefined): CollectionFlyerId | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "string") return null;
    return collectionFlyerById(parsed)?.id ?? null;
  } catch {
    return null;
  }
}

function normalizeFlyerId(id: string | null | undefined): CollectionFlyerId | null {
  if (typeof id !== "string") return null;
  return collectionFlyerById(id.trim())?.id ?? null;
}

async function readGrantRow(tenantId: string): Promise<string | null> {
  const row = await db.appSetting.findFirst({
    where: { tenantId, key: TENANT_COLLECTION_FLYER_GRANT_KEY },
  });
  return row?.value ?? null;
}

async function writeGrantRow(tenantId: string, value: string): Promise<void> {
  const key = TENANT_COLLECTION_FLYER_GRANT_KEY;
  const existing = await db.appSetting.findFirst({ where: { tenantId, key } });
  if (existing) {
    await db.appSetting.update({ where: { id: existing.id }, data: { value } });
    return;
  }
  await db.appSetting.create({ data: { tenantId, key, value } });
}

export function assertTenantForFlyerGrant(tenantId: string): void {
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }
}

async function readCentralFlyerGrant(
  tenantId: string,
): Promise<{ found: boolean; flyerId: CollectionFlyerId | null }> {
  const repo = (db as { tenantTemplateConfig?: typeof db.tenantTemplateConfig })
    .tenantTemplateConfig;
  if (!repo?.findMany) return { found: false, flyerId: null };
  try {
    const rows = await repo.findMany({
      where: {
        tenantId,
        templateId: { in: Object.values(COLLECTION_FLYER_ID_TO_TEMPLATE_ID) },
      },
    });
    if (!rows.length) return { found: false, flyerId: null };
    const grantedRow = rows.find((r) => r.granted);
    if (!grantedRow) return { found: true, flyerId: null };
    const flyerId = TEMPLATE_ID_TO_COLLECTION_FLYER_ID[grantedRow.templateId];
    return { found: true, flyerId: normalizeFlyerId(flyerId) };
  } catch {
    return { found: false, flyerId: null };
  }
}

async function syncCentralFlyerGrant(
  tenantId: string,
  flyerId: CollectionFlyerId | null,
): Promise<void> {
  const repo = (db as { tenantTemplateConfig?: typeof db.tenantTemplateConfig })
    .tenantTemplateConfig;
  if (!repo?.findFirst || !repo?.create || !repo?.update) return;
  const now = new Date().toISOString();
  try {
    for (const [fId, templateId] of Object.entries(COLLECTION_FLYER_ID_TO_TEMPLATE_ID)) {
      const granted = flyerId === fId;
      const existing = await repo.findFirst({ where: { tenantId, templateId } });
      if (existing) {
        await repo.update({
          where: { id: existing.id },
          data: { granted, updatedAt: now },
        });
      } else {
        await repo.create({
          data: {
            tenantId,
            templateId,
            granted,
            isDefault: false,
            overrideDefinition: null,
            updatedBy: null,
            createdAt: now,
            updatedAt: now,
          },
        });
      }
    }
  } catch {
    // Graceful fallback when TenantTemplateConfig is unavailable in isolated unit tests.
  }
}

/** The one flyer assigned to a company, or null when page 2 is off. */
export async function getCollectionFlyerGrant(tenantId: string): Promise<CollectionFlyerId | null> {
  assertTenantForFlyerGrant(tenantId);
  const target = tenantId.trim();
  const central = await readCentralFlyerGrant(target);
  if (central.found) return central.flyerId;
  const raw = await readGrantRow(target);
  return parseCollectionFlyerGrant(raw);
}

/**
 * Replace the company's flyer. Unknown ids are stored as none.
 * Call inside runUnscoped.
 */
export async function setCollectionFlyerGrant(
  tenantId: string,
  id: string | null,
): Promise<CollectionFlyerId | null> {
  assertTenantForFlyerGrant(tenantId);
  const target = tenantId.trim();
  const normalized = normalizeFlyerId(id);
  await writeGrantRow(target, JSON.stringify(normalized));
  await syncCentralFlyerGrant(target, normalized);
  clearCollectionPrintCaches(target);
  return normalized;
}
