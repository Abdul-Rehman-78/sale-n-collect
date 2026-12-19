import "server-only";

import type { MailboxSyncStore } from "@/lib/email-center/contracts";

import {
  asNumber,
  EmailStoreError,
  isUniqueViolation,
  nowIso,
  requireText,
  requireTenant,
  resolveDb,
  throwOnDbError,
  toIsoOrNull,
  type EmailDb,
} from "./shared";

const TABLE = "EmailMailboxSyncState";

/**
 * Lock on one tenant connection. Acquire succeeds when no lock is held or the held
 * lock has expired. Each acquire bumps lockGeneration, and that counter is the
 * compare-and-set token: a stale holder cannot release or re-acquire the lock.
 */
/** Cursor saved between mailbox syncs. Null until the first sync stores one. */
export type MailboxCursor = {
  uidValidity: number | null;
  lastUidProcessed: number | null;
};

/** What one sync run writes. Mirrors the sync engine's checkpoint without importing it. */
export type MailboxCheckpointWrite = {
  connectionKey: string;
  status: "running" | "partial" | "complete" | "error";
  uidValidity: number | null;
  lastUidProcessed: number | null;
  hasMore: boolean;
  stats: { examined: number; imported: number; skipped: number; duplicates: number };
};

export interface MailboxCheckpointStore {
  readCursor(tenantId: string, connectionKey: string): Promise<MailboxCursor>;
  saveCheckpoint(tenantId: string, checkpoint: MailboxCheckpointWrite): Promise<void>;
  /** Records a failed run's code on the state row. */
  recordSyncError(tenantId: string, connectionKey: string, code: string): Promise<void>;
}

function toBigintOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Cursor and checkpoint writes for one mailbox. Lock fields are never touched here. */
export function createMailboxCheckpointStore(client?: EmailDb): MailboxCheckpointStore {
  const db = () => resolveDb(client);

  return {
    async readCursor(tenantId, connectionKey) {
      const tenant = requireTenant(tenantId);
      const key = requireText(connectionKey, "connectionKey");
      const { data, error } = await db()
        .from(TABLE)
        .select("uidValidity, lastUidProcessed")
        .eq("tenantId", tenant)
        .eq("connectionKey", key)
        .maybeSingle();
      throwOnDbError(error, "read mailbox sync cursor");
      const row = (data ?? {}) as Record<string, unknown>;
      return { uidValidity: toBigintOrNull(row.uidValidity), lastUidProcessed: toBigintOrNull(row.lastUidProcessed) };
    },

    async saveCheckpoint(tenantId, checkpoint) {
      const tenant = requireTenant(tenantId);
      const key = requireText(checkpoint.connectionKey, "connectionKey");
      const now = nowIso();
      const finished = checkpoint.status === "complete" || checkpoint.status === "partial";
      const { error } = await db()
        .from(TABLE)
        .upsert(
          {
            tenantId: tenant,
            connectionKey: key,
            uidValidity: checkpoint.uidValidity,
            lastUidProcessed: checkpoint.lastUidProcessed,
            phase: checkpoint.status,
            hasMore: checkpoint.hasMore,
            lastAttemptAt: now,
            ...(finished ? { lastSuccessAt: now } : {}),
            error: "",
            statsExamined: checkpoint.stats.examined,
            statsImported: checkpoint.stats.imported,
            statsSkipped: checkpoint.stats.skipped,
            statsDuplicates: checkpoint.stats.duplicates,
            updatedAt: now,
          },
          { onConflict: "tenantId,connectionKey" },
        );
      throwOnDbError(error, "save mailbox sync checkpoint");
    },

    async recordSyncError(tenantId, connectionKey, code) {
      const tenant = requireTenant(tenantId);
      const key = requireText(connectionKey, "connectionKey");
      const { error } = await db()
        .from(TABLE)
        .update({ phase: "error", error: code, updatedAt: nowIso() })
        .eq("tenantId", tenant)
        .eq("connectionKey", key);
      throwOnDbError(error, "record mailbox sync error");
    },
  };
}

export function createMailboxSyncStore(client?: EmailDb): MailboxSyncStore {
  const db = () => resolveDb(client);

  return {
    async acquireLock(tenantId, connectionKey, ttlMs) {
      const tenant = requireTenant(tenantId);
      const key = requireText(connectionKey, "connectionKey");
      if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
        throw new EmailStoreError("ttlMs must be a positive number.", "VALIDATION");
      }
      const nowMs = Date.now();
      const expiresAt = new Date(nowMs + ttlMs).toISOString();

      const { data, error } = await db()
        .from(TABLE)
        .select("lockGeneration, lockExpiresAt")
        .eq("tenantId", tenant)
        .eq("connectionKey", key)
        .maybeSingle();
      throwOnDbError(error, "read mailbox sync lock");

      if (!data) {
        const { error: insertError } = await db().from(TABLE).insert({
          tenantId: tenant,
          connectionKey: key,
          lockGeneration: 1,
          lockExpiresAt: expiresAt,
          updatedAt: nowIso(),
        });
        if (insertError) {
          if (isUniqueViolation(insertError)) return null;
          throwOnDbError(insertError, "create mailbox sync lock");
        }
        return 1;
      }

      const row = data as unknown as Record<string, unknown>;
      const currentGeneration = asNumber(row.lockGeneration, 0);
      const heldUntil = toIsoOrNull(typeof row.lockExpiresAt === "string" ? row.lockExpiresAt : null);
      if (heldUntil && Date.parse(heldUntil) > nowMs) return null;

      const nextGeneration = currentGeneration + 1;
      const { data: updated, error: updateError } = await db()
        .from(TABLE)
        .update({ lockGeneration: nextGeneration, lockExpiresAt: expiresAt, updatedAt: nowIso() })
        .eq("tenantId", tenant)
        .eq("connectionKey", key)
        .eq("lockGeneration", currentGeneration)
        .select("lockGeneration");
      throwOnDbError(updateError, "acquire mailbox sync lock");
      return Array.isArray(updated) && updated.length > 0 ? nextGeneration : null;
    },

    async releaseLock(tenantId, connectionKey, generation) {
      const tenant = requireTenant(tenantId);
      const key = requireText(connectionKey, "connectionKey");
      // Clears the lock only for the holder whose generation is still current.
      const { error } = await db()
        .from(TABLE)
        .update({ lockExpiresAt: null, updatedAt: nowIso() })
        .eq("tenantId", tenant)
        .eq("connectionKey", key)
        .eq("lockGeneration", generation);
      throwOnDbError(error, "release mailbox sync lock");
    },
  };
}
