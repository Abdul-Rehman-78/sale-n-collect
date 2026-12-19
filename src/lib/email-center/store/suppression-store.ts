import "server-only";

import {
  SUPPRESSION_REASONS,
  type SuppressionReason,
  type SuppressionStore,
} from "@/lib/email-center/contracts";
import { randomUUID } from "node:crypto";

import {
  asText,
  EmailStoreError,
  isOneOf,
  requireTenant,
  resolveDb,
  throwOnDbError,
  toIsoOr,
  type EmailDb,
} from "./shared";

const TABLE = "EmailSuppression";

/** Reasons that must survive a later, weaker suppression for the same address. */
const PROTECTED_REASONS: readonly SuppressionReason[] = ["bounce", "complaint"];

export type SuppressionRecord = {
  id: string;
  emailNormalized: string;
  reason: SuppressionReason;
  sourceMessageId: string;
  note: string;
  createdByEmail: string;
  createdAt: string;
};

const COLUMNS = "id, emailNormalized, reason, sourceMessageId, note, createdByEmail, createdAt";

export function normalizeSuppressionEmail(email: string): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function fromDb(row: Record<string, unknown>): SuppressionRecord {
  return {
    id: asText(row.id),
    emailNormalized: asText(row.emailNormalized),
    reason: isOneOf(row.reason, SUPPRESSION_REASONS) ? row.reason : "manual",
    sourceMessageId: asText(row.sourceMessageId),
    note: asText(row.note),
    createdByEmail: asText(row.createdByEmail),
    createdAt: toIsoOr(asText(row.createdAt)),
  };
}

async function loadSuppression(db: EmailDb, tenant: string, email: string) {
  const { data, error } = await db
    .from(TABLE)
    .select("id, reason")
    .eq("tenantId", tenant)
    .eq("emailNormalized", email)
    .maybeSingle();
  throwOnDbError(error, "load email suppression");
  return data ? (data as { id: string; reason: string }) : null;
}

/**
 * Add or update a suppression. Upserts on (tenantId, emailNormalized). An existing
 * bounce or complaint is never downgraded to a weaker reason (manual, unsubscribe).
 */
export async function addSuppression(
  tenantId: string,
  emailNormalized: string,
  reason: SuppressionReason,
  sourceMessageId: string,
  client?: EmailDb,
): Promise<void> {
  const tenant = requireTenant(tenantId);
  const email = normalizeSuppressionEmail(emailNormalized);
  if (!email) throw new EmailStoreError("email is required.", "VALIDATION");
  if (!isOneOf(reason, SUPPRESSION_REASONS)) {
    throw new EmailStoreError(`Unknown suppression reason: ${String(reason)}`, "VALIDATION");
  }
  const db = resolveDb(client);
  const existing = await loadSuppression(db, tenant, email);
  if (
    existing &&
    isOneOf(existing.reason, PROTECTED_REASONS) &&
    !isOneOf(reason, PROTECTED_REASONS)
  ) {
    return;
  }
  const { error } = await db.from(TABLE).upsert(
    {
      id: existing?.id ?? randomUUID(),
      tenantId: tenant,
      emailNormalized: email,
      reason,
      sourceMessageId: sourceMessageId ?? "",
    },
    { onConflict: "tenantId,emailNormalized" },
  );
  throwOnDbError(error, "save email suppression");
}

/** Removes a suppression for one address. Returns whether a row was removed. */
export async function removeSuppression(
  tenantId: string,
  email: string,
  client?: EmailDb,
): Promise<{ removed: boolean }> {
  const tenant = requireTenant(tenantId);
  const normalized = normalizeSuppressionEmail(email);
  if (!normalized) throw new EmailStoreError("email is required.", "VALIDATION");
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .delete()
    .eq("tenantId", tenant)
    .eq("emailNormalized", normalized)
    .select("id");
  throwOnDbError(error, "remove email suppression");
  return { removed: Array.isArray(data) && data.length > 0 };
}

/** All suppressions for one company, newest first. */
export async function listSuppressions(tenantId: string, client?: EmailDb): Promise<SuppressionRecord[]> {
  const tenant = requireTenant(tenantId);
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select(COLUMNS)
    .eq("tenantId", tenant)
    .order("createdAt", { ascending: false });
  throwOnDbError(error, "list email suppressions");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return rows.map(fromDb);
}

export function createSuppressionStore(client?: EmailDb): SuppressionStore {
  const db = () => resolveDb(client);

  return {
    async isSuppressed(tenantId, emailNormalized) {
      const tenant = requireTenant(tenantId);
      const email = normalizeSuppressionEmail(emailNormalized);
      if (!email) return false;
      const { data, error } = await db()
        .from(TABLE)
        .select("id")
        .eq("tenantId", tenant)
        .eq("emailNormalized", email)
        .maybeSingle();
      throwOnDbError(error, "check email suppression");
      return Boolean(data);
    },

    async add(tenantId, emailNormalized, reason, sourceMessageId) {
      await addSuppression(tenantId, emailNormalized, reason, sourceMessageId, client);
    },
  };
}
