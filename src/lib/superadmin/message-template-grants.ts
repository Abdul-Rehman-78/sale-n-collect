import "server-only";

import { db } from "@/lib/db";
import { PLATFORM_TENANT } from "@/lib/tenant-scope";
import {
  LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID,
  TEMPLATE_ID_TO_LEGACY_MESSAGE_GRANT,
} from "@/lib/templates/catalog";

export const TENANT_MESSAGE_TEMPLATE_GRANTS_KEY = "tenant_message_template_grants_v1";

export const MESSAGE_TEMPLATE_GRANT_IDS = [
  "document-followup",
  "document-followup-isp",
  "document-whatsapp",
] as const;

export type MessageTemplateGrantId = (typeof MESSAGE_TEMPLATE_GRANT_IDS)[number];

const ALLOWED = new Set<string>(MESSAGE_TEMPLATE_GRANT_IDS);

export function parseMessageTemplateGrants(raw: string | null | undefined): MessageTemplateGrantId[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: MessageTemplateGrantId[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      if (!ALLOWED.has(item)) continue;
      if (out.includes(item as MessageTemplateGrantId)) continue;
      out.push(item as MessageTemplateGrantId);
    }
    return out;
  } catch {
    return [];
  }
}

function normalizeGrantIds(ids: string[]): MessageTemplateGrantId[] {
  const out: MessageTemplateGrantId[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || !ALLOWED.has(id)) continue;
    const grant = id as MessageTemplateGrantId;
    if (out.includes(grant)) continue;
    out.push(grant);
  }
  return out;
}

async function readGrantsRow(tenantId: string): Promise<string | null> {
  const row = await db.appSetting.findFirst({
    where: { tenantId, key: TENANT_MESSAGE_TEMPLATE_GRANTS_KEY },
  });
  return row?.value ?? null;
}

async function writeGrantsRow(tenantId: string, value: string): Promise<void> {
  const key = TENANT_MESSAGE_TEMPLATE_GRANTS_KEY;
  const existing = await db.appSetting.findFirst({ where: { tenantId, key } });
  if (existing) {
    await db.appSetting.update({ where: { id: existing.id }, data: { value } });
    return;
  }
  await db.appSetting.create({ data: { tenantId, key, value } });
}

export function assertTenantForGrants(tenantId: string): void {
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }
}

async function readCentralMessageGrants(
  tenantId: string,
): Promise<MessageTemplateGrantId[] | null> {
  const repo = (db as { tenantTemplateConfig?: typeof db.tenantTemplateConfig })
    .tenantTemplateConfig;
  if (!repo?.findMany) return null;
  try {
    const rows = await repo.findMany({
      where: {
        tenantId,
        templateId: { in: Object.values(LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID) },
      },
    });
    if (!rows.length) return null;
    const out: MessageTemplateGrantId[] = [];
    for (const row of rows) {
      if (!row.granted) continue;
      const legacyId = TEMPLATE_ID_TO_LEGACY_MESSAGE_GRANT[row.templateId];
      if (legacyId && !out.includes(legacyId)) {
        out.push(legacyId);
      }
    }
    return out;
  } catch {
    return null;
  }
}

async function syncCentralMessageGrants(
  tenantId: string,
  grantedIds: MessageTemplateGrantId[],
): Promise<void> {
  const repo = (db as { tenantTemplateConfig?: typeof db.tenantTemplateConfig })
    .tenantTemplateConfig;
  if (!repo?.findFirst || !repo?.create || !repo?.update) return;
  const now = new Date().toISOString();
  try {
    for (const legacyId of MESSAGE_TEMPLATE_GRANT_IDS) {
      const templateId = LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID[legacyId];
      const granted = grantedIds.includes(legacyId);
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

/** Read granted template ids for a company tenant. Malformed storage reads as []. */
export async function getMessageTemplateGrants(tenantId: string): Promise<MessageTemplateGrantId[]> {
  assertTenantForGrants(tenantId);
  const target = tenantId.trim();
  const central = await readCentralMessageGrants(target);
  if (central !== null) return central;
  const raw = await readGrantsRow(target);
  return parseMessageTemplateGrants(raw);
}

/** Replace grants for a company tenant. Unknown ids are stripped. Call inside runUnscoped. */
export async function setMessageTemplateGrants(
  tenantId: string,
  ids: string[],
): Promise<MessageTemplateGrantId[]> {
  assertTenantForGrants(tenantId);
  const target = tenantId.trim();
  const normalized = normalizeGrantIds(ids);
  await writeGrantsRow(target, JSON.stringify(normalized));
  await syncCentralMessageGrants(target, normalized);
  return normalized;
}

/** Throws a normal Error when the company does not have the grant. No acting-superadmin bypass. */
export async function assertMessageTemplateGrant(
  tenantId: string,
  id: MessageTemplateGrantId,
): Promise<void> {
  if (!ALLOWED.has(id)) {
    throw new Error("This messaging template is not available for your company.");
  }
  const grants = await getMessageTemplateGrants(tenantId);
  if (!grants.includes(id)) {
    throw new Error("This messaging template is not enabled for your company.");
  }
}
