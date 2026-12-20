"use server";
import { randomUUID } from "node:crypto";
import { meterCpu } from "@/lib/cpu-meter";
import { z } from "zod";
import sanitizeHtml from "sanitize-html";
import {
  mailboxActor,
  accessibleAccounts,
  assertMailboxAccess,
  mailboxDb,
  check,
  snapshot,
  importLegacyAccounts,
  syncConnectedMailboxAccounts,
  threadContentBodies,
} from "@/lib/mailbox/server";
import { syncAccount, markProviderRead } from "@/lib/mailbox/providers";
import { isDemoMailbox, EMAIL_PATTERN } from "@/lib/mailbox/types";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";
import { ensureCollectionsBillingMailbox } from "@/lib/collections/mailbox-copy";
import { saveSyncRulesAction } from "@/actions/email-center/org";
import { emailDailyUsage } from "@/lib/collections/email-billing/service";
import { adjustCompanyFileStorageBytes, assertStorageAllowance } from "@/lib/storage-quota/server";
// Reloaded on lookback change, undo and composer close (no timer); it can write the Collections billing mailbox.
export async function loadMailbox() {
  return meterCpu("action:mailbox.loadMailbox", loadMailboxImpl);
}

async function loadMailboxImpl() {
  const actor = await mailboxActor();
  // Admins always get the Collections billing mailbox (created once, with past billing copies),
  // and MailboxAccount stays aligned with EmailConnectionState routes.
  await Promise.all([
    actor.role === "admin" || actor.role === "superadmin"
      ? ensureCollectionsBillingMailbox(actor.tenantId)
      : Promise.resolve(null),
    syncConnectedMailboxAccounts(actor),
  ]);
  return snapshot(actor);
}

export async function loadMailboxThreadContent(mailboxId: string, threadId: string) {
  z.string().uuid().parse(mailboxId);
  z.string().min(1).parse(threadId);
  const actor = await mailboxActor();
  return threadContentBodies(actor, mailboxId, threadId);
}
/** Today's company email allowance, shown in the inbox header. Same numbers the gateway enforces. */
export async function loadMailboxAllowance() {
  const actor = await mailboxActor();
  return emailDailyUsage(actor.tenantId);
}

export async function connectExistingMailboxes() {
  const actor = await mailboxActor("email.inbox.manage");
  await importLegacyAccounts(actor);
  return snapshot(actor);
}
/** Saves the company sync lookback from the inbox; same rules and lock as Settings → Inbound. */
export async function setMailboxSyncLookbackAction(syncLookbackMinutes: number) {
  const actor = await mailboxActor("email.inbox.manage");
  const settings = await createSettingsStore().getCompanySettings(actor.tenantId);
  return saveSyncRulesAction({
    syncLookbackMinutes,
    syncKeywords: settings?.syncKeywords ?? [],
  });
}
export async function refreshMailbox(id: string, older = false) {
  const actor = await mailboxActor();
  const account = await assertMailboxAccess(actor, id);
  if (
    account.lastSyncAt &&
    Date.now() - Date.parse(account.lastSyncAt) < 30000 &&
    !older
  )
    return snapshot(actor);
  if (older) {
    account.historyDays += 90;
    check(
      (
        await mailboxDb()
          .from("MailboxAccount")
          .update({ historyDays: account.historyDays })
          .eq("id", id)
      ).error,
    );
  }
  await syncAccount(account, older);
  return snapshot(actor);
}

/** Syncs multiple mailboxes concurrently in one server action so Next.js does not queue per-account roundtrips. */
export async function refreshMailboxes(ids: string[], older = false, selectedThreadKey?: string) {
  z.array(z.string().uuid()).max(25).parse(ids);
  // The open thread key lets the returned snapshot keep that thread's bodies, so a refresh never blanks the reader.
  const threadKey = z.string().max(300).optional().parse(selectedThreadKey) || undefined;
  const actor = await mailboxActor();
  const allowed = await accessibleAccounts(actor);
  const idSet = new Set(ids);
  const targets = allowed.filter((a) => !idSet.size || idSet.has(a.id));
  await Promise.allSettled(
    targets.map(async (account) => {
      if (
        account.lastSyncAt &&
        Date.now() - Date.parse(account.lastSyncAt) < 30000 &&
        !older
      )
        return;
      if (older) {
        account.historyDays += 90;
        await mailboxDb()
          .from("MailboxAccount")
          .update({ historyDays: account.historyDays })
          .eq("id", account.id);
      }
      await syncAccount(account, older);
    }),
  );
  return snapshot(actor, { selectedThreadKey: threadKey });
}
export async function markMailboxMessagesRead(ids: string[]) {
  z.array(z.string().uuid()).min(1).max(100).parse(ids);
  const actor = await mailboxActor();
  const messages = await mailboxDb()
    .from("MailboxContent")
    .select("id,mailboxId,providerId")
    .in("id", ids);
  check(messages.error);
  const accounts = new Map();
  for (const message of messages.data ?? [])
    accounts.set(
      message.mailboxId,
      await assertMailboxAccess(actor, message.mailboxId),
    );
  for (const message of messages.data ?? []) {
    await markProviderRead(accounts.get(message.mailboxId), message.providerId);
    check(
      (
        await mailboxDb()
          .from("MailboxContent")
          .update({ read: true })
          .eq("id", message.id)
          .eq("mailboxId", message.mailboxId)
      ).error,
    );
  }
  return snapshot(actor);
}
const draftSchema = z.object({
  attachmentIds: z.array(z.string().uuid()).max(20).default([]),
  id: z.string().uuid(),
  mailboxId: z.string().uuid(),
  to: z.array(z.string().regex(EMAIL_PATTERN)).max(100),
  cc: z.array(z.string().regex(EMAIL_PATTERN)).max(100),
  bcc: z.array(z.string().regex(EMAIL_PATTERN)).max(100),
  subject: z
    .string()
    .max(998)
    .refine((s) => !/[\r\n]/.test(s)),
  html: z.string().max(1000000),
  version: z.number().int().min(0),
  inReplyTo: z
    .string()
    .max(998)
    .refine((s) => !/[\r\n]/.test(s)),
  references: z
    .string()
    .max(10000)
    .refine((s) => !/[\r\n]/.test(s)),
});
export async function saveMailboxDraft(input: unknown) {
  const value = draftSchema.parse(input);
  // Saving a draft only writes the draft row; nothing leaves the mailbox until queueMailboxSend.
  const actor = await mailboxActor("email.inbox.view");
  await assertMailboxAccess(actor, value.mailboxId);
  const row = {
    ...value,
    html: sanitizeHtml(value.html),
    version: value.version + 1,
    updatedAt: new Date().toISOString(),
  };
  if (value.version === 0) {
    check((await mailboxDb().from("MailboxDraft").insert(row)).error);
  } else {
    const result = await mailboxDb()
      .from("MailboxDraft")
      .update(row)
      .eq("id", value.id)
      .eq("mailboxId", value.mailboxId)
      .eq("version", value.version)
      .select("id");
    check(result.error);
    if (!result.data?.length)
      throw new Error(
        "This draft changed in another window. Reopen it to avoid overwriting changes.",
      );
  }
  return row;
}
export async function discardMailboxDraft(id: string, mailboxId: string) {
  const actor = await mailboxActor("email.inbox.view");
  await assertMailboxAccess(actor, mailboxId);
  check(
    (
      await mailboxDb()
        .from("MailboxDraft")
        .delete()
        .eq("id", id)
        .eq("mailboxId", mailboxId)
    ).error,
  );
}
export async function queueMailboxSend(input: unknown, scheduledAt?: string) {
  const draft = draftSchema.parse(input);
  if (!draft.to.length) throw new Error("Add a recipient.");
  const actor = await mailboxActor("email.inbox.send");
  const account = await assertMailboxAccess(actor, draft.mailboxId);
  if (isDemoMailbox(account) || !account.canSend)
    throw new Error(
      "Configure outgoing mail before sending from this account.",
    );
  const notBefore = new Date(
    Math.max(Date.now() + 10000, scheduledAt ? Date.parse(scheduledAt) : 0),
  );
  if (!Number.isFinite(notBefore.getTime()))
    throw new Error("Choose a valid send time.");
  const attachments = await mailboxDb()
    .from("MailboxAttachment")
    .select("id,size,uploaded")
    .eq("mailboxId", account.id)
    .in("id", draft.attachmentIds);
  check(attachments.error);
  if (
    draft.attachmentIds.length !== (attachments.data ?? []).length ||
    attachments.data?.some((a) => !a.uploaded) ||
    (attachments.data ?? []).reduce((sum, a) => sum + a.size, 0) >
      15 * 1024 * 1024
  )
    throw new Error("Attachments are incomplete or exceed 15 MB.");
  const id = randomUUID();
  const result = await mailboxDb()
    .from("MailboxOutbox")
    .insert({
      id,
      actorId: actor.userId,
      mailboxId: account.id,
      payload: { ...draft, html: sanitizeHtml(draft.html) },
      subject: draft.subject,
      operationId: draft.id,
      rfcMessageId: `<${id}@salesandcollect.com>`,
      notBefore: notBefore.toISOString(),
    });
  check(result.error);
  await discardMailboxDraft(draft.id, account.id);
  return { id, notBefore: notBefore.toISOString() };
}
export async function cancelMailboxSend(id: string, mailboxId: string) {
  const actor = await mailboxActor("email.inbox.send");
  await assertMailboxAccess(actor, mailboxId);
  const result = await mailboxDb()
    .from("MailboxOutbox")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("mailboxId", mailboxId)
    .eq("status", "queued")
    .select("payload");
  check(result.error);
  if (!result.data?.length)
    throw new Error("This message has already started sending.");
  return result.data[0].payload;
}
export async function prepareMailboxAttachment(
  mailboxId: string,
  filename: string,
  size: number,
  contentType: string,
) {
  const actor = await mailboxActor("email.inbox.send");
  await assertMailboxAccess(actor, mailboxId);
  z.string().min(1).max(200).parse(filename);
  z.number()
    .int()
    .min(1)
    .max(10 * 1024 * 1024)
    .parse(size);
  const allowance = await assertStorageAllowance(actor.tenantId, size);
  if (!allowance.ok) throw new Error(allowance.message);
  const id = randomUUID(),
    objectPath = `${mailboxId}/${id}`;
  check(
    (
      await mailboxDb()
        .from("MailboxAttachment")
        .insert({
          id,
          mailboxId,
          objectPath,
          filename,
          contentType: contentType.slice(0, 200) || "application/octet-stream",
          size,
        })
    ).error,
  );
  const signed = await mailboxDb()
    .storage.from("mailbox-files")
    .createSignedUploadUrl(objectPath);
  check(signed.error);
  return { id, url: signed.data!.signedUrl };
}
export async function confirmMailboxAttachment(mailboxId: string, id: string) {
  const actor = await mailboxActor("email.inbox.send");
  await assertMailboxAccess(actor, mailboxId);
  const row = await mailboxDb()
    .from("MailboxAttachment")
    .select("*")
    .eq("id", id)
    .eq("mailboxId", mailboxId)
    .single();
  check(row.error);
  if (!row.data) throw new Error("Upload unavailable.");
  const stored = await mailboxDb()
    .storage.from("mailbox-files")
    .download(row.data.objectPath);
  check(stored.error);
  if (!stored.data || stored.data.size !== row.data.size)
    throw new Error("Upload incomplete.");
  check(
    (
      await mailboxDb()
        .from("MailboxAttachment")
        .update({ uploaded: true })
        .eq("id", id)
        .eq("mailboxId", mailboxId)
    ).error,
  );
  if (!row.data.uploaded) {
    await adjustCompanyFileStorageBytes(actor.tenantId, "mailboxFilesBytes", row.data.size, 1);
  }
  return { id, filename: row.data.filename };
}
