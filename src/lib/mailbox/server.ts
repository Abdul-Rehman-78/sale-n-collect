import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import {
  requireSessionPermissions,
  guardPermission,
} from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";
import { MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES } from "@/lib/email-center/mailbox/budget";
import { loadGmailTokens } from "@/lib/email-center/oauth/connection-store";
import { readMailboxCredentials } from "@/lib/email-center/store/imap-store";
import {
  canAccessMailbox,
  mailboxContact,
  type MailboxAccount,
  type MailboxActor,
  type MailboxSnapshot,
} from "./types";
export const mailboxDb = getSupabaseServiceRole;
export function check(error: { message: string } | null) {
  if (error) throw new Error("Mailbox storage is unavailable.");
}
export async function mailboxActor(
  permission:
    | "email.inbox.view"
    | "email.inbox.send"
    | "email.inbox.manage" = "email.inbox.view",
): Promise<MailboxActor> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(permission as PermissionKey, permissions);
  const tenantId = await currentTenantId();
  if (!tenantId || tenantId === "platform")
    throw new Error("Select a company first.");
  return { userId: user.id, tenantId, role: user.role };
}
export async function accessibleAccounts(
  actor: MailboxActor,
): Promise<MailboxAccount[]> {
  const db = mailboxDb();
  const result = await db
    .from("MailboxAccount")
    .select(
      "id,tenantId,name,address,provider,visibility,ownerId,connectionKey,lastSyncAt,syncError,historyDays,canSend",
    )
    .eq("tenantId", actor.tenantId);
  check(result.error);
  const accounts = (result.data ?? []) as MailboxAccount[];
  if (!accounts.length) return [];
  const members = await db
    .from("MailboxMember")
    .select("mailboxId,userId")
    .in(
      "mailboxId",
      accounts.map((a) => a.id),
    )
    .eq("userId", actor.userId);
  check(members.error);
  return accounts.filter((a) =>
    canAccessMailbox(
      actor,
      a,
      (members.data ?? [])
        .filter((m) => m.mailboxId === a.id)
        .map((m) => m.userId),
    ),
  );
}
export async function assertMailboxAccess(actor: MailboxActor, id: string) {
  const account = (await accessibleAccounts(actor)).find((a) => a.id === id);
  if (!account) throw new Error("Mailbox access denied.");
  return account;
}
const SNAPSHOT_CONTENT_COLUMNS =
  "id,mailboxId,providerId,threadId,folder,subject,fromName,fromEmail,toEmails,ccEmails,snippet,text,receivedAt,read,starred,attachments,inReplyTo,rfcMessageId,assignedTo";

export async function snapshot(
  actor: MailboxActor,
  options?: { selectedThreadKey?: string },
): Promise<MailboxSnapshot> {
  const accounts = await accessibleAccounts(actor);
  const ids = accounts.map((a) => a.id);
  const companySettings = await createSettingsStore().getCompanySettings(actor.tenantId);
  const syncLookbackMinutes =
    companySettings?.syncLookbackMinutes ?? MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES;
  if (!ids.length)
    return { accounts, folders: [], messages: [], drafts: [], outbox: [], syncLookbackMinutes };
  const db = mailboxDb();

  let selectedMailboxId = "";
  let selectedThreadId = "";
  if (options?.selectedThreadKey) {
    const sep = options.selectedThreadKey.indexOf(":");
    if (sep > 0) {
      const mId = options.selectedThreadKey.slice(0, sep);
      const tId = options.selectedThreadKey.slice(sep + 1);
      if (ids.includes(mId) && tId) {
        selectedMailboxId = mId;
        selectedThreadId = tId;
      }
    }
  }

  const [folders, messages, drafts, outbox, selectedBodies] = await Promise.all([
    db.from("MailboxFolder").select("*").in("mailboxId", ids),
    db
      .from("MailboxContent")
      .select(SNAPSHOT_CONTENT_COLUMNS)
      .in("mailboxId", ids)
      .order("receivedAt", { ascending: false })
      .limit(500),
    db
      .from("MailboxDraft")
      .select("*")
      .in("mailboxId", ids)
      .order("updatedAt", { ascending: false }),
    db
      .from("MailboxOutbox")
      .select("id,mailboxId,subject,status,notBefore")
      .in("mailboxId", ids)
      .in("status", ["queued", "sending", "unknown", "failed"])
      .order("notBefore"),
    selectedMailboxId && selectedThreadId
      ? db
          .from("MailboxContent")
          .select("id,html,headers")
          .eq("mailboxId", selectedMailboxId)
          .eq("threadId", selectedThreadId)
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [folders, messages, drafts, outbox, selectedBodies]) check(r.error);
  const bodyById = new Map<string, { html: string; headers: string }>(
    (selectedBodies.data ?? []).map((row) => [
      row.id,
      { html: row.html ?? "", headers: row.headers ?? "" },
    ]),
  );
  return {
    syncLookbackMinutes,
    accounts,
    folders: folders.data ?? [],
    messages: (messages.data ?? []).map((message) => {
      const full = bodyById.get(message.id);
      return {
        ...message,
        html: full?.html ?? "",
        headers: full?.headers ?? "",
        // Seed from the address the row shows (the recipient for sent mail), so each row's avatar matches its contact.
        avatarSeed: createHash("sha256")
          .update(`${message.mailboxId}:${mailboxContact(message).email.trim().toLowerCase()}`)
          .digest("hex"),
      };
    }),
    drafts: drafts.data ?? [],
    outbox: outbox.data ?? [],
  };
}

export async function threadContentBodies(
  actor: MailboxActor,
  mailboxId: string,
  threadId: string,
): Promise<{ id: string; html: string; headers: string }[]> {
  await assertMailboxAccess(actor, mailboxId);
  const db = mailboxDb();
  const result = await db
    .from("MailboxContent")
    .select("id,html,headers")
    .eq("mailboxId", mailboxId)
    .eq("threadId", threadId);
  check(result.error);
  return (result.data ?? []).map((row) => ({
    id: row.id,
    html: row.html ?? "",
    headers: row.headers ?? "",
  }));
}

/**
 * Reconciles MailboxAccount rows with connected email routes in EmailConnectionState /
 * EmailOauthConnection / CompanyEmailImapMailbox:
 * - keeps Gmail address synced when OAuth account changes (avoids "Reconnect this Gmail account." error)
 * - registers ready custom IMAP mailboxes that aren't yet in MailboxAccount
 * - removes empty orphaned IMAP accounts whose route is unconfigured or deleted
 */
export async function syncConnectedMailboxAccounts(actor: MailboxActor) {
  const db = mailboxDb();
  const [accountsRes, statesRes, imapRes, gmailTokens] = await Promise.all([
    db
      .from("MailboxAccount")
      .select("id,name,address,provider,connectionKey,canSend,syncError")
      .eq("tenantId", actor.tenantId),
    db
      .from("EmailConnectionState")
      .select("connectionKey,health")
      .eq("tenantId", actor.tenantId)
      .or("connectionKey.eq.gmail_mailbox,connectionKey.like.imap_mailbox:%"),
    db.from("CompanyEmailImapMailbox").select("instanceId").eq("tenantId", actor.tenantId),
    loadGmailTokens(actor.tenantId).catch(() => null),
  ]);
  check(accountsRes.error);
  check(statesRes.error);
  check(imapRes.error);

  const accounts = accountsRes.data ?? [];
  const stateByKey = new Map(
    (statesRes.data ?? []).map((row) => [row.connectionKey, row.health]),
  );
  const imapInstanceIds = new Set((imapRes.data ?? []).map((row) => row.instanceId));
  const isAdmin = actor.role === "admin" || actor.role === "superadmin";

  const gmailAccount = accounts.find((a) => a.connectionKey === "gmail_mailbox");
  if (gmailTokens?.accountEmail) {
    if (gmailAccount) {
      if (gmailAccount.address.toLowerCase() !== gmailTokens.accountEmail.toLowerCase()) {
        await db
          .from("MailboxAccount")
          .update({
            address: gmailTokens.accountEmail,
            name: gmailAccount.name || "Gmail",
            syncError: "",
            canSend: true,
          })
          .eq("id", gmailAccount.id);
      }
    } else if (isAdmin) {
      await db.from("MailboxAccount").insert({
        id: randomUUID(),
        tenantId: actor.tenantId,
        ownerId: actor.userId,
        visibility: "shared",
        provider: "gmail",
        name: "Gmail",
        address: gmailTokens.accountEmail,
        connectionKey: "gmail_mailbox",
        canSend: true,
      });
    }
  }

  for (const instanceId of imapInstanceIds) {
    const key = `imap_mailbox:${instanceId}`;
    const health = stateByKey.get(key);
    if (health !== "ready") continue;
    const creds = await readMailboxCredentials(actor.tenantId, instanceId).catch(() => null);
    const username = typeof creds?.username === "string" ? creds.username.trim() : "";
    if (!username) continue;
    const existing = accounts.find((a) => a.connectionKey === key);
    if (!existing) {
      if (isAdmin) {
        await db.from("MailboxAccount").insert({
          id: randomUUID(),
          tenantId: actor.tenantId,
          ownerId: actor.userId,
          visibility: "shared",
          provider: "imap",
          name: username,
          address: username,
          connectionKey: key,
          canSend: false,
        });
      }
    } else if (existing.address.toLowerCase() !== username.toLowerCase()) {
      await db
        .from("MailboxAccount")
        .update({
          address: username,
          name:
            !existing.name || existing.name === "Business mail" || existing.name === existing.address
              ? username
              : existing.name,
          syncError: "",
        })
        .eq("id", existing.id);
    }
  }

  for (const account of accounts) {
    if (!account.connectionKey?.startsWith("imap_mailbox:")) continue;
    const instanceId = account.connectionKey.slice("imap_mailbox:".length);
    const health = stateByKey.get(account.connectionKey);
    const orphaned = !imapInstanceIds.has(instanceId) || health === "not_configured";
    if (!orphaned) continue;
    const [msgCount, draftCount, outboxCount] = await Promise.all([
      db.from("MailboxContent").select("id", { count: "exact", head: true }).eq("mailboxId", account.id),
      db.from("MailboxDraft").select("id", { count: "exact", head: true }).eq("mailboxId", account.id),
      db.from("MailboxOutbox").select("id", { count: "exact", head: true }).eq("mailboxId", account.id),
    ]);
    if (
      (msgCount.count ?? 0) === 0 &&
      (draftCount.count ?? 0) === 0 &&
      (outboxCount.count ?? 0) === 0
    ) {
      await db.from("MailboxAccount").delete().eq("id", account.id);
    }
  }
}
export async function importLegacyAccounts(actor: MailboxActor) {
  if (actor.role !== "admin" && actor.role !== "superadmin")
    throw new Error("Administrator access required.");
  const db = mailboxDb();
  const [imap, gmail] = await Promise.all([
    db
      .from("CompanyEmailImapMailbox")
      .select("instanceId")
      .eq("tenantId", actor.tenantId),
    import("@/lib/email-center/oauth/access").then((m) =>
      m.getGmailAccess(actor.tenantId, "gmail_mailbox"),
    ),
  ]);
  check(imap.error);
  const candidates = (imap.data ?? []).map((m) => ({
    provider: "imap",
    name: "Business mail",
    address: "",
    connectionKey: `imap_mailbox:${m.instanceId}`,
    canSend: false,
  }));
  if (gmail)
    candidates.push({
      provider: "gmail",
      name: "Gmail",
      address: gmail.accountEmail,
      connectionKey: "gmail_mailbox",
      canSend: true,
    });
  for (const row of candidates) {
    if (row.provider === "imap") {
      const credentials =
        await import("@/lib/email-center/store/imap-store").then((m) =>
          m.readMailboxCredentials(actor.tenantId, row.connectionKey.slice(13)),
        );
      row.address =
        typeof credentials?.username === "string" ? credentials.username : "";
    }
    const existing = await db
      .from("MailboxAccount")
      .select("id")
      .eq("tenantId", actor.tenantId)
      .eq("connectionKey", row.connectionKey)
      .maybeSingle();
    check(existing.error);
    if (!existing.data) {
      const added = await db.from("MailboxAccount").insert({
        ...row,
        id: randomUUID(),
        tenantId: actor.tenantId,
        ownerId: actor.userId,
        visibility: "shared",
      });
      check(added.error);
    }
  }
}
