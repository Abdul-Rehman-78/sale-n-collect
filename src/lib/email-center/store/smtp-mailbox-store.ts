import "server-only";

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

const TABLE = "CompanyEmailSmtpMailbox";

/** Maximum SMTP send mailboxes per company. Enforced in app code by addSmtpMailbox. */
export const MAX_SMTP_MAILBOXES = 10;

export type SmtpMailboxCredentials = Record<string, unknown>;

export type AddSmtpMailboxResult =
  | { ok: true }
  | { ok: false; reason: "limit_reached" | "exists" };

export type SmtpMailboxWriteResult = { ok: true } | { ok: false; reason: "not_found" };

/** Each SMTP route has its own credentials. Nothing is shared between two SMTP mailboxes. */
export async function addSmtpMailbox(
  tenantId: string,
  instanceId: string,
  credentials: SmtpMailboxCredentials,
  client?: EmailDb,
): Promise<AddSmtpMailboxResult> {
  const tenant = requireTenant(tenantId);
  const id = requireText(instanceId, "instanceId");
  const db = resolveDb(client);
  const { count, error: countError } = await db
    .from(TABLE)
    .select("instanceId", { count: "exact", head: true })
    .eq("tenantId", tenant);
  throwOnDbError(countError, "count SMTP mailboxes");
  if ((count ?? 0) >= MAX_SMTP_MAILBOXES) return { ok: false, reason: "limit_reached" };

  const { error } = await db.from(TABLE).insert({
    tenantId: tenant,
    instanceId: id,
    encryptedCredentials: encryptEmailCredentials(credentials),
    keyVersion: 1,
    credentialFingerprint: await fingerprintSecret(JSON.stringify(credentials)),
    updatedAt: nowIso(),
  });
  if (error?.code === "23505") return { ok: false, reason: "exists" };
  throwOnDbError(error, "add SMTP mailbox");
  return { ok: true };
}

export async function updateSmtpMailbox(
  tenantId: string,
  instanceId: string,
  credentials: SmtpMailboxCredentials,
  client?: EmailDb,
): Promise<SmtpMailboxWriteResult> {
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
  throwOnDbError(error, "update SMTP mailbox");
  return Array.isArray(data) && data.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

export async function removeSmtpMailbox(
  tenantId: string,
  instanceId: string,
  client?: EmailDb,
): Promise<SmtpMailboxWriteResult> {
  const tenant = requireTenant(tenantId);
  const id = requireText(instanceId, "instanceId");
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .delete()
    .eq("tenantId", tenant)
    .eq("instanceId", id)
    .select("instanceId");
  throwOnDbError(error, "remove SMTP mailbox");
  return Array.isArray(data) && data.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

/** Decrypted credentials for one SMTP mailbox. Null when absent. */
export async function readSmtpMailbox(
  tenantId: string,
  instanceId: string,
  client?: EmailDb,
): Promise<SmtpMailboxCredentials | null> {
  const tenant = requireTenant(tenantId);
  const id = requireText(instanceId, "instanceId");
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select("encryptedCredentials")
    .eq("tenantId", tenant)
    .eq("instanceId", id)
    .maybeSingle();
  throwOnDbError(error, "load SMTP mailbox");
  const ciphertext = data ? asText((data as unknown as Record<string, unknown>).encryptedCredentials) : "";
  if (!ciphertext) return null;
  return decryptEmailCredentials<SmtpMailboxCredentials>(ciphertext);
}

/** Decrypted credentials for every SMTP mailbox of a company, keyed by connection key (smtp_send:<id>). */
export async function listSmtpMailboxCredentials(
  tenantId: string,
  client?: EmailDb,
): Promise<Record<string, SmtpMailboxCredentials>> {
  const tenant = requireTenant(tenantId);
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select("instanceId, encryptedCredentials")
    .eq("tenantId", tenant);
  throwOnDbError(error, "list SMTP mailboxes");
  const out: Record<string, SmtpMailboxCredentials> = {};
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const ciphertext = asText(row.encryptedCredentials);
    if (!ciphertext) continue;
    out[`smtp_send:${asText(row.instanceId)}`] = decryptEmailCredentials<SmtpMailboxCredentials>(ciphertext);
  }
  return out;
}
