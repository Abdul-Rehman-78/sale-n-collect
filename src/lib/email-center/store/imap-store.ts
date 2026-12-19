import "server-only";

import { randomUUID } from "node:crypto";

import type { ImapStore } from "@/lib/email-center/contracts";
import {
  decryptEmailCredentials,
  encryptEmailCredentials,
  fingerprintSecret,
} from "@/lib/email-center/secrets";

import {
  asText,
  nowIso,
  requireText,
  requireTenant,
  resolveDb,
  throwOnDbError,
  type EmailDb,
} from "./shared";

const TABLE = "CompanyEmailImapMailbox";

/** Maximum custom IMAP mailboxes per company. Enforced in app code by addMailbox. */
export const MAX_IMAP_MAILBOXES = 10;

export type ImapMailboxCredentials = Record<string, unknown>;

export type AddMailboxResult = { ok: true; instanceId: string } | { ok: false; reason: "limit_reached" };

export type MailboxWriteResult = { ok: true } | { ok: false; reason: "not_found" };

/** Counts and inserts are not atomic; the limit is checked per call (UI-driven, single admin). */
export async function addMailbox(
  tenantId: string,
  credentials: ImapMailboxCredentials,
  client?: EmailDb,
): Promise<AddMailboxResult> {
  const tenant = requireTenant(tenantId);
  const db = resolveDb(client);
  const { count, error: countError } = await db
    .from(TABLE)
    .select("instanceId", { count: "exact", head: true })
    .eq("tenantId", tenant);
  throwOnDbError(countError, "count IMAP mailboxes");
  if ((count ?? 0) >= MAX_IMAP_MAILBOXES) return { ok: false, reason: "limit_reached" };

  const instanceId = randomUUID();
  const { error } = await db.from(TABLE).insert({
    tenantId: tenant,
    instanceId,
    encryptedCredentials: encryptEmailCredentials(credentials),
    keyVersion: 1,
    credentialFingerprint: await fingerprintSecret(JSON.stringify(credentials)),
    updatedAt: nowIso(),
  });
  throwOnDbError(error, "add IMAP mailbox");
  return { ok: true, instanceId };
}

export async function updateMailbox(
  tenantId: string,
  instanceId: string,
  credentials: ImapMailboxCredentials,
  client?: EmailDb,
): Promise<MailboxWriteResult> {
  const tenant = requireTenant(tenantId);
  const id = requireText(instanceId, "instanceId");
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .update({
      encryptedCredentials: encryptEmailCredentials(credentials),
      keyVersion: 1,
      credentialFingerprint: await fingerprintSecret(JSON.stringify(credentials)),
      updatedAt: nowIso(),
    })
    .eq("tenantId", tenant)
    .eq("instanceId", id)
    .select("instanceId");
  throwOnDbError(error, "update IMAP mailbox");
  return Array.isArray(data) && data.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

export async function removeMailbox(
  tenantId: string,
  instanceId: string,
  client?: EmailDb,
): Promise<MailboxWriteResult> {
  const tenant = requireTenant(tenantId);
  const id = requireText(instanceId, "instanceId");
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .delete()
    .eq("tenantId", tenant)
    .eq("instanceId", id)
    .select("instanceId");
  throwOnDbError(error, "remove IMAP mailbox");
  return Array.isArray(data) && data.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

/** Decrypted credentials for one mailbox, for the sync engine. Null when absent. */
export async function readMailboxCredentials(
  tenantId: string,
  instanceId: string,
  client?: EmailDb,
): Promise<ImapMailboxCredentials | null> {
  const tenant = requireTenant(tenantId);
  const id = requireText(instanceId, "instanceId");
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select("encryptedCredentials")
    .eq("tenantId", tenant)
    .eq("instanceId", id)
    .maybeSingle();
  throwOnDbError(error, "load IMAP mailbox");
  const ciphertext = data ? asText((data as unknown as Record<string, unknown>).encryptedCredentials) : "";
  if (!ciphertext) return null;
  return decryptEmailCredentials<ImapMailboxCredentials>(ciphertext);
}

export function createImapStore(client?: EmailDb): ImapStore {
  const db = () => resolveDb(client);

  return {
    async listMailboxes(tenantId) {
      const tenant = requireTenant(tenantId);
      const { data, error } = await db()
        .from(TABLE)
        .select("instanceId, credentialFingerprint")
        .eq("tenantId", tenant)
        .order("instanceId", { ascending: true });
      throwOnDbError(error, "list IMAP mailboxes");
      const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
      return rows.map((row) => ({
        instanceId: asText(row.instanceId),
        credentialFingerprint: asText(row.credentialFingerprint),
      }));
    },
  };
}
