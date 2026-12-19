import "server-only";
import { createHash } from "node:crypto";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import sanitizeHtml from "sanitize-html";
import { getGmailAccess } from "@/lib/email-center/oauth/access";
import { readMailboxCredentials } from "@/lib/email-center/store/imap-store";
import { decryptEmailCredentials } from "@/lib/email-center/secrets";
import { parseImapPasswordCredentials } from "@/lib/email-center/mailbox/imap-sync";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";
import { matchesKeywords } from "@/lib/email-center/inbound/keywords";
import { MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES } from "@/lib/email-center/mailbox/budget";
import { adjustCompanyFileStorageBytes } from "@/lib/storage-quota/server";
import {
  isCollectionsBillingMailbox,
  isDemoMailbox,
  type MailboxAccount,
} from "./types";
import { mailboxDb, check } from "./server";
export async function accountSecrets(account: MailboxAccount) {
  if (account.connectionKey?.startsWith("imap_mailbox:"))
    return {
      imap: await readMailboxCredentials(
        account.tenantId,
        account.connectionKey.slice(13),
      ),
      smtp: null,
    };
  const result = await mailboxDb()
    .from("MailboxAccount")
    .select("encryptedCredentials")
    .eq("id", account.id)
    .eq("tenantId", account.tenantId)
    .single();
  check(result.error);
  return result.data?.encryptedCredentials
    ? decryptEmailCredentials<{
        imap: Record<string, unknown>;
        smtp: Record<string, unknown> | null;
      }>(result.data.encryptedCredentials)
    : { imap: null, smtp: null };
}
async function gmail(
  account: MailboxAccount,
  path: string,
  init?: RequestInit,
) {
  const access = await getGmailAccess(account.tenantId, "gmail_mailbox");
  if (
    !access ||
    access.accountEmail.toLowerCase() !== account.address.toLowerCase()
  )
    throw new Error("Reconnect this Gmail account.");
  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${access.accessToken}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!response.ok)
    throw new Error("The email provider could not complete this request.");
  return response.status === 204 ? {} : response.json();
}
async function imapClient(account: MailboxAccount) {
  const secrets = await accountSecrets(account);
  const credentials = parseImapPasswordCredentials(secrets.imap);
  if (!credentials) throw new Error("Reconnect the incoming mail account.");
  const client = new ImapFlow({
    ...credentials,
    auth: { user: credentials.username, pass: credentials.password },
    logger: false,
    socketTimeout: 20000,
    connectionTimeout: 15000,
    disableAutoIdle: true,
  });
  await client.connect();
  return client;
}
/**
 * Keeps the layout and styling an email was sent with, so the HTML view matches what was sent.
 * Scripts and other active content are still dropped, and the view renders inside a sandboxed
 * iframe with a no-script CSP.
 */
function safeHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      "img",
      "table",
      "thead",
      "tbody",
      "tfoot",
      "tr",
      "td",
      "th",
      "center",
      "font",
      "style",
    ]),
    // <style> is allowed for email layout. It is safe here because the HTML view runs in a
    // sandboxed iframe with no script permission and a no-script CSP.
    allowVulnerableTags: true,
    // Keep <style> contents (the default drops them as non-text).
    nonTextTags: ["script", "textarea", "option", "noscript"],
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      "*": [
        "dir",
        "lang",
        "style",
        "class",
        "id",
        "role",
        "align",
        "valign",
        "bgcolor",
        "color",
        "width",
        "height",
        "border",
        "cellpadding",
        "cellspacing",
        "title",
      ],
      img: ["src", "alt", "width", "height", "style", "border"],
      font: ["color", "size", "face"],
    },
    allowedSchemes: ["https", "http", "mailto", "cid"],
  });
}
async function persist(
  account: MailboxAccount,
  keywords: readonly string[],
  raw: Buffer,
  providerId: string,
  folder: string,
  read: boolean,
  starred: boolean,
  providerThread?: string,
) {
  const parsed = await simpleParser(raw);
  // Company keyword rules: skip mail whose subject and body match none of them.
  if (!matchesKeywords(keywords, parsed.subject ?? "", parsed.text ?? ""))
    return;
  const refs = parsed.references;
  const root =
    (Array.isArray(refs) ? refs[0] : refs) ||
    parsed.inReplyTo ||
    parsed.messageId ||
    providerId;
  const text = parsed.text ?? "";
  const result = await mailboxDb()
    .from("MailboxContent")
    .upsert(
      {
        mailboxId: account.id,
        providerId,
        threadId:
          providerThread ?? createHash("sha256").update(root).digest("hex"),
        folder,
        subject: parsed.subject ?? "",
        fromName: parsed.from?.value[0]?.name ?? "",
        fromEmail: parsed.from?.value[0]?.address ?? "",
        toEmails: (Array.isArray(parsed.to) ? parsed.to : [parsed.to]).flatMap(
          (v) => v?.value.map((a) => a.address).filter(Boolean) ?? [],
        ),
        ccEmails: (Array.isArray(parsed.cc) ? parsed.cc : [parsed.cc]).flatMap(
          (v) => v?.value.map((a) => a.address).filter(Boolean) ?? [],
        ),
        snippet: text.replace(/\s+/g, " ").slice(0, 180),
        text,
        html: safeHtml(parsed.html || ""),
        receivedAt: (parsed.date ?? new Date()).toISOString(),
        read,
        starred,
        attachments: parsed.attachments.map((a, i) => ({
          id: String(i),
          filename: a.filename ?? "attachment",
          contentType: a.contentType,
          size: a.size,
        })),
        headers: parsed.headerLines.map((h) => h.line).join("\n"),
        inReplyTo: parsed.inReplyTo ?? "",
        rfcMessageId: parsed.messageId ?? "",
      },
      { onConflict: "mailboxId,providerId" },
    )
    .select("id")
    .single();
  check(result.error);
  return String(result.data?.id ?? "");
}
/** Company Inbound rules that govern manual sync: lookback window and keyword filter. */
async function loadSyncRules(tenantId: string) {
  const settings = await createSettingsStore().getCompanySettings(tenantId);
  return {
    lookbackMinutes:
      settings?.syncLookbackMinutes ?? MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES,
    keywords: settings?.syncKeywords ?? [],
  };
}

/**
 * Stores a message the company sent (for example a collections billing email) in the mailbox's
 * Sent folder. Idempotent per providerId, and never filtered by the Inbound keyword rules.
 */
export async function storeSentCopy(
  account: MailboxAccount,
  raw: Buffer,
  providerId: string,
  providerThread?: string,
) {
  const rowId = await persist(
    account,
    [],
    raw,
    providerId,
    "sent",
    true,
    false,
    providerThread,
  );
  // Keep the original MIME so attachments can be opened later (same store as demo mailboxes).
  const upload = await mailboxDb()
    .storage.from("mailbox-files")
    .upload(`${account.id}/billing/${rowId}.eml`, raw, {
      contentType: "message/rfc822",
      upsert: true,
    });
  check(upload.error);
  await adjustCompanyFileStorageBytes(account.tenantId, "mailboxFilesBytes", raw.length, 1);
}

export async function syncAccount(account: MailboxAccount, older = false) {
  if (isDemoMailbox(account) || isCollectionsBillingMailbox(account)) return;
  const lease = await mailboxDb()
    .from("MailboxAccount")
    .update({ syncLeaseUntil: new Date(Date.now() + 300000).toISOString() })
    .eq("id", account.id)
    .or(`syncLeaseUntil.is.null,syncLeaseUntil.lt.${new Date().toISOString()}`)
    .select("id");
  check(lease.error);
  if (!lease.data?.length) return;
  try {
    const rules = await loadSyncRules(account.tenantId);
    // "Load older mail" keeps the mailbox history window; a normal sync follows the company lookback.
    const sinceMs = older
      ? Date.now() - account.historyDays * 86400000
      : Date.now() - rules.lookbackMinutes * 60000;
    if (account.provider === "gmail") {
      const oldest = older
        ? await mailboxDb()
            .from("MailboxContent")
            .select("receivedAt")
            .eq("mailboxId", account.id)
            .order("receivedAt")
            .limit(1)
        : null;
      const before = oldest?.data?.[0]?.receivedAt;
      const search = `in:inbox after:${Math.floor(sinceMs / 1000)}${before ? ` before:${Math.floor(Date.parse(before) / 1000)}` : ""}`;
      const listed = await gmail(
        account,
        `messages?maxResults=50&q=${encodeURIComponent(search)}&includeSpamTrash=false`,
      );
      const candidates: Array<{ id: string }> = listed.messages ?? [];
      const candidateIds = candidates.map((item) => item.id).filter(Boolean);
      const existing = candidateIds.length
        ? await mailboxDb()
            .from("MailboxContent")
            .select("providerId")
            .eq("mailboxId", account.id)
            .in("providerId", candidateIds)
        : null;
      const have = new Set((existing?.data ?? []).map((row) => row.providerId));
      const missing = candidates.filter((item) => item.id && !have.has(item.id));
      for (let i = 0; i < missing.length; i += 5) {
        const batch = missing.slice(i, i + 5);
        await Promise.all(
          batch.map(async (item) => {
            const msg = await gmail(account, `messages/${item.id}?format=raw`);
            const labels: string[] = msg.labelIds ?? [];
            const folder = labels.includes("TRASH")
              ? "trash"
              : labels.includes("SPAM")
                ? "spam"
                : labels.includes("DRAFT")
                  ? "drafts"
                  : labels.includes("INBOX")
                    ? "inbox"
                    : labels.includes("SENT")
                      ? "sent"
                      : "archive";
            await persist(
              account,
              rules.keywords,
              Buffer.from(msg.raw, "base64url"),
              item.id,
              folder,
              !labels.includes("UNREAD"),
              labels.includes("STARRED"),
              msg.threadId,
            );
          }),
        );
      }
    } else {
      const client = await imapClient(account);
      try {
        const folders = await client.list();
        for (const folder of folders
          .filter((f) => f.path.toLowerCase() === "inbox")
          .slice(0, 20)) {
          const rawRole =
            folder.specialUse?.replace("\\", "").toLowerCase() ||
            (folder.path.toLowerCase() === "inbox" ? "inbox" : folder.path);
          const role = rawRole === "junk" ? "spam" : rawRole;
          const saved = await mailboxDb().from("MailboxFolder").upsert(
            {
              mailboxId: account.id,
              path: folder.path,
              name: folder.name,
              role,
            },
            { onConflict: "mailboxId,path" },
          );
          check(saved.error);
          const lock = await client.getMailboxLock(folder.path);
          try {
            const oldest = older
              ? await mailboxDb()
                  .from("MailboxContent")
                  .select("receivedAt")
                  .eq("mailboxId", account.id)
                  .eq("folder", role)
                  .order("receivedAt")
                  .limit(1)
              : null;
            const before = oldest?.data?.[0]?.receivedAt;
            const uids = await client.search(
              {
                since: new Date(sinceMs),
                ...(before ? { before: new Date(before) } : {}),
              },
              { uid: true },
            );
            if (!uids || !uids.length) continue;
            const validity = client.mailbox
              ? String(client.mailbox.uidValidity)
              : "";
            const recentUids = uids.slice(-50);
            const prefix = `${encodeURIComponent(folder.path)}:${validity}:`;
            const candidateIds = recentUids.map((uid) => `${prefix}${uid}`);
            const existing = candidateIds.length
              ? await mailboxDb()
                  .from("MailboxContent")
                  .select("providerId")
                  .eq("mailboxId", account.id)
                  .in("providerId", candidateIds)
              : null;
            const have = new Set((existing?.data ?? []).map((row) => row.providerId));
            const missingUids = recentUids.filter((uid) => !have.has(`${prefix}${uid}`));
            if (!missingUids.length) continue;
            for await (const msg of client.fetch(
              missingUids.join(","),
              { source: true, uid: true, flags: true },
              { uid: true },
            ))
              if (msg.source)
                await persist(
                  account,
                  rules.keywords,
                  msg.source,
                  `${prefix}${msg.uid}`,
                  role,
                  msg.flags?.has("\\Seen") ?? false,
                  msg.flags?.has("\\Flagged") ?? false,
                );
          } finally {
            lock.release();
          }
        }
      } finally {
        await client.logout().catch(() => {});
      }
    }
    check(
      (
        await mailboxDb()
          .from("MailboxAccount")
          .update({ lastSyncAt: new Date().toISOString(), syncError: "" })
          .eq("id", account.id)
      ).error,
    );
  } catch {
    await mailboxDb()
      .from("MailboxAccount")
      .update({
        syncError: "Provider sync failed. Check the connection and try again.",
      })
      .eq("id", account.id);
    throw new Error(
      "Provider sync failed. Check the connection and try again.",
    );
  } finally {
    await mailboxDb()
      .from("MailboxAccount")
      .update({
        syncLeaseUntil: null,
        nextSyncAt: new Date(Date.now() + 60000).toISOString(),
      })
      .eq("id", account.id);
  }
}
export async function markProviderRead(
  account: MailboxAccount,
  providerId: string,
) {
  if (isDemoMailbox(account) || isCollectionsBillingMailbox(account)) return;
  if (account.provider === "gmail") {
    await gmail(account, `messages/${providerId}/modify`, {
      method: "POST",
      body: JSON.stringify({ removeLabelIds: ["UNREAD"] }),
    });
    return;
  }
  const [encoded, validity, uid] = providerId.split(":");
  const client = await imapClient(account);
  try {
    const lock = await client.getMailboxLock(decodeURIComponent(encoded));
    try {
      if (!client.mailbox || String(client.mailbox.uidValidity) !== validity)
        throw new Error("The inbox changed. Refresh before trying again.");
      await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}
export async function originalMessage(
  account: MailboxAccount,
  providerId: string,
): Promise<Buffer> {
  if (isDemoMailbox(account) || isCollectionsBillingMailbox(account)) {
    const row = await mailboxDb()
      .from("MailboxContent")
      .select("id")
      .eq("mailboxId", account.id)
      .eq("providerId", providerId)
      .single();
    check(row.error);
    if (!row.data) throw new Error("Demo message unavailable.");
    const folderName = isDemoMailbox(account) ? "demo" : "billing";
    const file = await mailboxDb()
      .storage.from("mailbox-files")
      .download(`${account.id}/${folderName}/${row.data.id}.eml`);
    check(file.error);
    if (!file.data) throw new Error("Demo message unavailable.");
    return Buffer.from(await file.data.arrayBuffer());
  }

  if (account.provider === "gmail") {
    const message = await gmail(account, `messages/${providerId}?format=raw`);
    return Buffer.from(message.raw, "base64url");
  }
  const [folder, validity, uid] = providerId.split(":");
  const client = await imapClient(account);
  try {
    const lock = await client.getMailboxLock(decodeURIComponent(folder));
    try {
      if (!client.mailbox || String(client.mailbox.uidValidity) !== validity)
        throw new Error("Refresh this message.");
      const message = await client.fetchOne(
        uid,
        { source: true },
        { uid: true },
      );
      if (!message || !message.source) throw new Error("Message unavailable.");
      return message.source;
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}
