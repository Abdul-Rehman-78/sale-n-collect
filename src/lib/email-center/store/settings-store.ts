import "server-only";

import {
  MANAGEMENT_MODES,
  type CompanyEmailSettingsRow,
  type SettingsStore,
} from "@/lib/email-center/contracts";

import {
  asBoolean,
  asNumber,
  asText,
  nowIso,
  pick,
  requireTenant,
  resolveDb,
  textArray,
  throwOnDbError,
  toIsoOr,
  type EmailDb,
} from "./shared";

const TABLE = "CompanyEmailSettings";

const COLUMNS = [
  "tenantId",
  "managementMode",
  "allowGmailOAuth",
  "allowReadyRouteSelection",
  "senderName",
  "senderEmail",
  "replyTo",
  "defaultCc",
  "defaultBcc",
  "signature",
  "bankDetails",
  "syncLookbackMinutes",
  "syncKeywords",
  "activeSendKey",
  "updatedBy",
  "updatedAt",
].join(", ");

function fromDb(row: Record<string, unknown>): CompanyEmailSettingsRow {
  return {
    tenantId: asText(row.tenantId),
    managementMode: pick(row.managementMode, MANAGEMENT_MODES, "admin_managed"),
    allowGmailOAuth: asBoolean(row.allowGmailOAuth, true),
    allowReadyRouteSelection: asBoolean(row.allowReadyRouteSelection, true),
    senderName: asText(row.senderName),
    senderEmail: asText(row.senderEmail),
    replyTo: asText(row.replyTo),
    defaultCc: textArray(row.defaultCc),
    defaultBcc: textArray(row.defaultBcc),
    signature: asText(row.signature),
    bankDetails: asText(row.bankDetails),
    syncLookbackMinutes: asNumber(row.syncLookbackMinutes, 10080),
    syncKeywords: textArray(row.syncKeywords),
    activeSendKey: asText(row.activeSendKey),
    updatedBy: asText(row.updatedBy),
    updatedAt: toIsoOr(asText(row.updatedAt)),
  };
}

function toDb(row: CompanyEmailSettingsRow) {
  return {
    tenantId: row.tenantId,
    managementMode: row.managementMode,
    allowGmailOAuth: row.allowGmailOAuth,
    allowReadyRouteSelection: row.allowReadyRouteSelection,
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    replyTo: row.replyTo,
    defaultCc: row.defaultCc,
    defaultBcc: row.defaultBcc,
    signature: row.signature,
    bankDetails: row.bankDetails,
    syncLookbackMinutes: row.syncLookbackMinutes,
    syncKeywords: row.syncKeywords,
    activeSendKey: row.activeSendKey,
    updatedBy: row.updatedBy,
    updatedAt: toIsoOr(row.updatedAt, nowIso()),
  };
}

export function createSettingsStore(client?: EmailDb): SettingsStore {
  const db = () => resolveDb(client);

  return {
    async getCompanySettings(tenantId) {
      const tenant = requireTenant(tenantId);
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .maybeSingle();
      throwOnDbError(error, "load company email settings");
      return data ? fromDb(data as unknown as Record<string, unknown>) : null;
    },

    async upsertCompanySettings(row) {
      const tenant = requireTenant(row.tenantId);
      const { error } = await db()
        .from(TABLE)
        .upsert({ ...toDb(row), tenantId: tenant }, { onConflict: "tenantId" });
      throwOnDbError(error, "save company email settings");
    },
  };
}
