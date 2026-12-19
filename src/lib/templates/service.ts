import "server-only";

import { db } from "@/lib/db";
import { isRetiredBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import {
  CANONICAL_PLATFORM_TEMPLATES,
  COLLECTION_FLYER_ID_TO_TEMPLATE_ID,
  getCanonicalSeedTemplate,
  isGrantedByDefaultPolicy,
  LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID,
  TEMPLATE_ID_TO_COLLECTION_FLYER_ID,
  TEMPLATE_ID_TO_LEGACY_MESSAGE_GRANT,
  type CanonicalTemplateSeed,
} from "@/lib/templates/catalog";
import { renderTemplateString, type PlaceholderValues } from "@/lib/templates/placeholders";
import type {
  PlatformTemplate,
  TemplateChannel,
  TemplateGrantPolicy,
  TemplateModule,
  TenantTemplateConfig,
} from "@/types/database";

export type TenantResolvedTemplate = {
  template: PlatformTemplate;
  granted: boolean;
  isDefault: boolean;
  hasOverride: boolean;
  overrideDefinition: Record<string, unknown> | null;
  effectiveDefinition: Record<string, unknown>;
};

function seedToPlatformTemplate(seed: CanonicalTemplateSeed): PlatformTemplate {
  const now = new Date(0).toISOString();
  return {
    ...seed,
    variables: [...seed.variables],
    definition: { ...seed.definition },
    createdAt: now,
    updatedAt: now,
  };
}

function normalizePlatformRow(row: PlatformTemplate): PlatformTemplate {
  return {
    ...row,
    variables: Array.isArray(row.variables)
      ? row.variables.map((v) => String(v))
      : [],
    definition:
      row.definition && typeof row.definition === "object" && !Array.isArray(row.definition)
        ? (row.definition as Record<string, unknown>)
        : {},
  };
}

async function safeFetchPlatformRows(): Promise<PlatformTemplate[]> {
  try {
    const rows = await runUnscoped(() =>
      db.platformTemplate.findMany({ orderBy: { sortOrder: "asc" } }),
    );
    return rows.map(normalizePlatformRow);
  } catch {
    return [];
  }
}

async function safeFetchTenantConfigs(tenantId: string): Promise<TenantTemplateConfig[]> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) return [];
  try {
    return await runUnscoped(() =>
      db.tenantTemplateConfig.findMany({ where: { tenantId: target } }),
    );
  } catch {
    return [];
  }
}

/**
 * Lists all templates in the master catalog, merging canonical seeds with live
 * database rows in `PlatformTemplate`.
 */
export async function listPlatformTemplates(filter?: {
  channel?: TemplateChannel;
  module?: TemplateModule;
  includeInactive?: boolean;
}): Promise<PlatformTemplate[]> {
  const dbRows = await safeFetchPlatformRows();
  const byId = new Map<string, PlatformTemplate>();

  for (const seed of CANONICAL_PLATFORM_TEMPLATES) {
    byId.set(seed.id, seedToPlatformTemplate(seed));
  }
  for (const row of dbRows) {
    const seed = getCanonicalSeedTemplate(row.id);
    byId.set(row.id, {
      ...row,
      variables: row.variables.length > 0 ? row.variables : (seed?.variables ?? []),
      definition: {
        ...(seed?.definition ?? {}),
        ...row.definition,
      },
    });
  }

  let list = Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  if (!filter?.includeInactive) {
    list = list.filter((t) => t.isActive);
  }
  if (filter?.channel) {
    list = list.filter((t) => t.channel === filter.channel);
  }
  if (filter?.module) {
    list = list.filter((t) => t.module === filter.module);
  }
  return list;
}

/**
 * Fetches a single master template by ID.
 */
export async function getPlatformTemplate(templateId: string): Promise<PlatformTemplate | null> {
  const id = templateId.trim();
  if (!id) return null;
  let row: PlatformTemplate | null = null;
  try {
    row = await runUnscoped(() => db.platformTemplate.findFirst({ where: { id } }));
  } catch { /* Keep the canonical fallback when the catalog is unavailable. */ }
  return platformTemplateFromRow(id, row);
}

/** A catalog row merged with its canonical seed (or the seed alone when the row is missing). */
function platformTemplateFromRow(id: string, row: PlatformTemplate | null): PlatformTemplate | null {
  const seed = getCanonicalSeedTemplate(id);
  if (!row) return seed ? seedToPlatformTemplate(seed) : null;
  const normalized = normalizePlatformRow(row);
  return {
    ...normalized,
    variables: normalized.variables.length ? normalized.variables : (seed?.variables ?? []),
    definition: { ...(seed?.definition ?? {}), ...normalized.definition },
  };
}

/**
 * Updates or upserts a master template definition in `PlatformTemplate` (Superadmin only).
 */
export async function savePlatformTemplateDefinition(input: {
  id: string;
  name?: string;
  description?: string;
  metaTemplateName?: string | null;
  definition?: Record<string, unknown>;
  companyEditable?: boolean;
  grantPolicy?: TemplateGrantPolicy;
}): Promise<PlatformTemplate> {
  const id = input.id.trim();
  const existing = await getPlatformTemplate(id);
  if (!existing) {
    throw new Error(`Unknown platform template: ${id}`);
  }

  const nextName = input.name?.trim() || existing.name;
  const nextDescription =
    input.description !== undefined ? input.description.trim() : existing.description;
  const nextMeta =
    input.metaTemplateName !== undefined ? input.metaTemplateName : existing.metaTemplateName;
  const nextDefinition = input.definition
    ? { ...existing.definition, ...input.definition }
    : existing.definition;
  const nextEditable =
    input.companyEditable !== undefined ? input.companyEditable : existing.companyEditable;
  const nextGrantPolicy = input.grantPolicy ?? existing.grantPolicy;
  const now = new Date().toISOString();

  await runUnscoped(async () => {
    const row = await db.platformTemplate.findFirst({ where: { id } });
    if (row) {
      await db.platformTemplate.update({
        where: { id },
        data: {
          name: nextName,
          description: nextDescription,
          metaTemplateName: nextMeta,
          definition: nextDefinition,
          companyEditable: nextEditable,
          grantPolicy: nextGrantPolicy,
          updatedAt: now,
        },
      });
    } else {
      await db.platformTemplate.create({
        data: {
          id,
          channel: existing.channel,
          module: existing.module,
          category: existing.category,
          name: nextName,
          description: nextDescription,
          grantPolicy: nextGrantPolicy,
          companyEditable: nextEditable,
          metaTemplateName: nextMeta,
          variables: existing.variables,
          definition: nextDefinition,
          sortOrder: existing.sortOrder,
          isActive: existing.isActive,
          createdAt: now,
          updatedAt: now,
        },
      });
    }
  });

  return (await getPlatformTemplate(id)) ?? existing;
}

/**
 * Computes the complete template matrix for a company tenant across all channels
 * (`email`, `whatsapp`, `invoice`).
 */
export async function getTenantTemplateMatrix(
  tenantId: string,
): Promise<TenantResolvedTemplate[]> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }

  const [templates, configs] = await Promise.all([
    listPlatformTemplates(),
    safeFetchTenantConfigs(target),
  ]);

  const configByTemplateId = new Map<string, TenantTemplateConfig>();
  for (const cfg of configs) {
    configByTemplateId.set(cfg.templateId, cfg);
  }

  // Retired bill templates are left out of the company's matrix, so no list offers them.
  return templates.filter((template) => !isRetiredBillTemplateId(template.id)).map((template) => {
    const cfg = configByTemplateId.get(template.id);
    let granted = false;
    if (template.grantPolicy === "platform_only") {
      granted = false;
    } else if (cfg !== undefined) {
      granted = Boolean(cfg.granted);
    } else {
      granted = isGrantedByDefaultPolicy(template.grantPolicy);
    }

    const override =
      cfg?.overrideDefinition &&
      typeof cfg.overrideDefinition === "object" &&
      !Array.isArray(cfg.overrideDefinition) &&
      Object.keys(cfg.overrideDefinition).length > 0
        ? (cfg.overrideDefinition as Record<string, unknown>)
        : null;

    return {
      template,
      granted,
      isDefault: Boolean(cfg?.isDefault),
      hasOverride: override !== null,
      overrideDefinition: override,
      effectiveDefinition: {
        ...template.definition,
        ...(override ?? {}),
      },
    };
  });
}

/**
 * Resolves a single template for a tenant (or platform default when `tenantId` is null/platform).
 */
export async function resolveEffectiveTemplate(
  tenantId: string | null | undefined,
  templateId: string,
): Promise<TenantResolvedTemplate | null> {
  const id = templateId.trim();
  if (!id) return null;
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    const template = await getPlatformTemplate(id);
    if (!template) return null;
    return {
      template,
      granted: true,
      isDefault: false,
      hasOverride: false,
      overrideDefinition: null,
      effectiveDefinition: { ...template.definition },
    };
  }

  const [template, cfg] = await Promise.all([
    getPlatformTemplate(id),
    runUnscoped(() => db.tenantTemplateConfig.findFirst({ where: { tenantId: target, templateId: id } })).catch(() => null),
  ]);
  if (!template || !template.isActive) return null;
  const override = cfg?.overrideDefinition && typeof cfg.overrideDefinition === "object" && !Array.isArray(cfg.overrideDefinition) && Object.keys(cfg.overrideDefinition).length
    ? cfg.overrideDefinition as Record<string, unknown> : null;
  return {
    template,
    granted: template.grantPolicy === "platform_only" ? false : cfg ? Boolean(cfg.granted) : isGrantedByDefaultPolicy(template.grantPolicy),
    isDefault: Boolean(cfg?.isDefault),
    hasOverride: override !== null,
    overrideDefinition: override,
    effectiveDefinition: { ...template.definition, ...(override ?? {}) },
  };
}

/**
 * Checks whether a specific template is granted to a company tenant.
 */
export async function isTemplateGrantedForTenant(
  tenantId: string,
  templateId: string,
): Promise<boolean> {
  const resolved = await resolveEffectiveTemplate(tenantId, templateId);
  return Boolean(resolved?.granted);
}

/**
 * Whether each template is granted to the tenant, in two reads (catalog rows and the tenant's config rows)
 * instead of two per template. Same rules as `resolveEffectiveTemplate(...).granted`: unknown or inactive
 * templates are not granted, `platform_only` is never granted to a company, an explicit config row wins,
 * otherwise the template's default grant policy decides. The platform tenant is granted whatever exists.
 */
export async function resolveTemplateGrants(
  tenantId: string | null | undefined,
  templateIds: readonly string[],
): Promise<Record<string, boolean>> {
  const ids = [...new Set(templateIds.map((id) => id.trim()).filter(Boolean))];
  const out: Record<string, boolean> = Object.fromEntries(ids.map((id) => [id, false]));
  if (!ids.length) return out;
  const target = tenantId?.trim();
  const isCompany = Boolean(target) && target !== PLATFORM_TENANT;

  const [rows, configs] = await Promise.all([
    runUnscoped(() => db.platformTemplate.findMany({ where: { id: { in: ids } } })).catch(() => []),
    isCompany
      ? runUnscoped(() => db.tenantTemplateConfig.findMany({ where: { tenantId: target!, templateId: { in: ids } } })).catch(() => [])
      : Promise.resolve([]),
  ]);

  for (const id of ids) {
    const template = platformTemplateFromRow(id, rows.find((row) => row.id === id) ?? null);
    if (!template) continue;
    if (!isCompany) {
      out[id] = true;
      continue;
    }
    if (!template.isActive) continue;
    const cfg = configs.find((row) => row.templateId === id);
    out[id] = template.grantPolicy === "platform_only"
      ? false
      : cfg ? Boolean(cfg.granted) : isGrantedByDefaultPolicy(template.grantPolicy);
  }
  return out;
}

/**
 * `TenantTemplateConfig.templateId` references `PlatformTemplate.id`. A canonical seed can exist in
 * code before its catalog row is in the database, and reads fall back to the seed, so a write would
 * otherwise fail the foreign key. Insert the seed row first when it is missing. Must run inside
 * `runUnscoped`.
 */
async function ensurePlatformTemplateRow(templateId: string): Promise<void> {
  const seed = getCanonicalSeedTemplate(templateId);
  if (!seed) return;
  const found = await db.platformTemplate.findFirst({ where: { id: templateId } });
  if (found) return;

  const now = new Date().toISOString();
  try {
    await db.platformTemplate.create({
      data: {
        id: seed.id,
        channel: seed.channel,
        module: seed.module,
        category: seed.category,
        name: seed.name,
        description: seed.description,
        grantPolicy: seed.grantPolicy,
        companyEditable: seed.companyEditable,
        metaTemplateName: seed.metaTemplateName,
        variables: seed.variables,
        definition: seed.definition,
        sortOrder: seed.sortOrder,
        isActive: seed.isActive,
        createdAt: now,
        updatedAt: now,
      },
    });
  } catch (error) {
    // A concurrent request may have inserted the same seed row first; only rethrow if it is still missing.
    const again = await db.platformTemplate.findFirst({ where: { id: templateId } });
    if (!again) throw error;
  }
}

async function upsertTenantTemplateConfigRow(
  tenantId: string,
  templateId: string,
  patch: {
    granted?: boolean;
    isDefault?: boolean;
    overrideDefinition?: Record<string, unknown> | null;
    updatedBy?: string | null;
  },
): Promise<void> {
  const target = tenantId.trim();
  const tplId = templateId.trim();
  const template = await getPlatformTemplate(tplId);
  if (!template) {
    throw new Error(`Unknown template: ${tplId}`);
  }

  const now = new Date().toISOString();
  await runUnscoped(async () => {
    await ensurePlatformTemplateRow(tplId);
    const existing = await db.tenantTemplateConfig.findFirst({
      where: { tenantId: target, templateId: tplId },
    });
    if (existing) {
      await db.tenantTemplateConfig.update({
        where: { id: existing.id },
        data: {
          ...(patch.granted !== undefined ? { granted: patch.granted } : {}),
          ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
          ...(patch.overrideDefinition !== undefined
            ? { overrideDefinition: patch.overrideDefinition }
            : {}),
          ...(patch.updatedBy !== undefined ? { updatedBy: patch.updatedBy } : {}),
          updatedAt: now,
        },
      });
    } else {
      await db.tenantTemplateConfig.create({
        data: {
          tenantId: target,
          templateId: tplId,
          granted:
            patch.granted !== undefined
              ? patch.granted
              : isGrantedByDefaultPolicy(template.grantPolicy),
          isDefault: patch.isDefault ?? false,
          overrideDefinition: patch.overrideDefinition ?? null,
          updatedBy: patch.updatedBy ?? null,
          createdAt: now,
          updatedAt: now,
        },
      });
    }
  });
}

async function syncLegacyAppSettingFromCentral(
  tenantId: string,
  templateId: string,
): Promise<void> {
  const appSettingRepo = (db as { appSetting?: typeof db.appSetting }).appSetting;
  if (!appSettingRepo?.findFirst || !appSettingRepo?.create || !appSettingRepo?.update) {
    return;
  }

  try {
    // 1. Sync message template grants (`tenant_message_template_grants_v1`)
    if (TEMPLATE_ID_TO_LEGACY_MESSAGE_GRANT[templateId]) {
      const rows = await safeFetchTenantConfigs(tenantId);
      const grantedLegacyIds: string[] = [];
      for (const [legacyId, centralId] of Object.entries(LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID)) {
        const cfg = rows.find((r) => r.templateId === centralId);
        if (cfg?.granted) {
          grantedLegacyIds.push(legacyId);
        }
      }
      const key = "tenant_message_template_grants_v1";
      const value = JSON.stringify(grantedLegacyIds);
      await runUnscoped(async () => {
        const existing = await appSettingRepo.findFirst({ where: { tenantId, key } });
        if (existing) {
          await appSettingRepo.update({ where: { id: existing.id }, data: { value } });
        } else {
          await appSettingRepo.create({ data: { tenantId, key, value } });
        }
      });
    }

    // 2. Sync collection flyer grant (`tenant_collection_flyer_grant_v1`)
    if (TEMPLATE_ID_TO_COLLECTION_FLYER_ID[templateId]) {
      const rows = await safeFetchTenantConfigs(tenantId);
      let activeFlyer: string | null = null;
      for (const [flyerId, centralId] of Object.entries(COLLECTION_FLYER_ID_TO_TEMPLATE_ID)) {
        const cfg = rows.find((r) => r.templateId === centralId);
        if (cfg?.granted) {
          activeFlyer = flyerId;
          break;
        }
      }
      const key = "tenant_collection_flyer_grant_v1";
      const value = JSON.stringify(activeFlyer);
      await runUnscoped(async () => {
        const existing = await appSettingRepo.findFirst({ where: { tenantId, key } });
        if (existing) {
          await appSettingRepo.update({ where: { id: existing.id }, data: { value } });
        } else {
          await appSettingRepo.create({ data: { tenantId, key, value } });
        }
      });
    }
  } catch {
    // Ignore in isolated unit test environments without appSetting mocks.
  }
}

/**
 * Grants or revokes a template for a company tenant.
 */
export async function setTenantTemplateGrant(
  tenantId: string,
  templateId: string,
  granted: boolean,
  updatedBy?: string | null,
): Promise<void> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }
  await upsertTenantTemplateConfigRow(target, templateId, { granted, updatedBy });
  await syncLegacyAppSettingFromCentral(target, templateId);
}

/**
 * Batch-updates template grants for a company tenant.
 */
/**
 * Marks one granted sale invoice type as the company's default for new invoices. The previous default
 * is cleared, so exactly one type is flagged. The template must be granted and be a sales invoice type.
 */
export async function setTenantSaleInvoiceDefault(
  tenantId: string,
  templateId: string,
  updatedBy: string | null,
): Promise<void> {
  const target = tenantId.trim();
  const tplId = templateId.trim();
  const matrix = await getTenantTemplateMatrix(target);
  const chosen = matrix.find((entry) => entry.template.id === tplId);
  if (
    !chosen ||
    !chosen.granted ||
    !chosen.template.isActive ||
    chosen.template.channel !== "invoice" ||
    chosen.template.module !== "sales"
  ) {
    throw new Error("This invoice type is not enabled for your company.");
  }

  for (const entry of matrix) {
    if (entry.isDefault && entry.template.id !== tplId) {
      await upsertTenantTemplateConfigRow(target, entry.template.id, { isDefault: false, updatedBy });
    }
  }
  if (!chosen.isDefault) {
    await upsertTenantTemplateConfigRow(target, tplId, { isDefault: true, updatedBy });
  }
}

export async function setTenantTemplateGrantsBatch(
  tenantId: string,
  grants: Array<{ templateId: string; granted: boolean }>,
  updatedBy?: string | null,
): Promise<void> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }
  for (const item of grants) {
    await upsertTenantTemplateConfigRow(target, item.templateId, {
      granted: item.granted,
      updatedBy,
    });
    await syncLegacyAppSettingFromCentral(target, item.templateId);
  }
}

/**
 * Saves a company-level customization override for a template that is `companyEditable`.
 */
export async function saveTenantTemplateOverride(
  tenantId: string,
  templateId: string,
  overrideDefinition: Record<string, unknown>,
  updatedBy?: string | null,
): Promise<TenantResolvedTemplate> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }
  const resolved = await resolveEffectiveTemplate(target, templateId);
  if (!resolved) {
    throw new Error(`Unknown template: ${templateId}`);
  }
  if (!resolved.template.companyEditable) {
    throw new Error("This template is managed by platform administration and cannot be customized.");
  }
  if (!resolved.granted) {
    throw new Error("This template is not enabled for your company.");
  }

  await upsertTenantTemplateConfigRow(target, templateId, {
    overrideDefinition,
    updatedBy,
  });

  const updated = await resolveEffectiveTemplate(target, templateId);
  if (!updated) throw new Error(`Failed to reload template ${templateId}`);
  return updated;
}

/**
 * Clears a company's customization override, restoring the platform master definition.
 */
export async function resetTenantTemplateOverride(
  tenantId: string,
  templateId: string,
  updatedBy?: string | null,
): Promise<void> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("Company is required.");
  }
  await upsertTenantTemplateConfigRow(target, templateId, {
    overrideDefinition: null,
    updatedBy,
  });
}

export type PlatformEmailCopyOverride = {
  subject?: string;
  headline?: string;
};

/**
 * Resolves optional master subject/headline overrides for platform-only system emails
 * (`email_signup_otp`, `email_invitation`, `email_password_reset_otp`, `email_password_changed`,
 * `email_welcome`, `email_welcome_pending`) from `PlatformTemplate`, falling back cleanly in tests.
 */
export async function resolvePlatformEmailCopy(
  templateId: string,
  vars: PlaceholderValues = {},
): Promise<PlatformEmailCopyOverride> {
  try {
    const repo = (db as { platformTemplate?: typeof db.platformTemplate }).platformTemplate;
    if (!repo?.findFirst) return {};
    const row = await runUnscoped(() => repo.findFirst({ where: { id: templateId } }));
    const seed = getCanonicalSeedTemplate(templateId);
    const rowDef =
      row?.definition && typeof row.definition === "object" && !Array.isArray(row.definition)
        ? (row.definition as Record<string, unknown>)
        : {};
    const merged = { ...(seed?.definition ?? {}), ...rowDef };
    const subject =
      typeof merged.subject === "string" && merged.subject.trim()
        ? renderTemplateString(merged.subject, vars)
        : undefined;
    const headline =
      typeof merged.headline === "string" && merged.headline.trim()
        ? renderTemplateString(merged.headline, vars)
        : undefined;
    return { subject, headline };
  } catch {
    return {};
  }
}
