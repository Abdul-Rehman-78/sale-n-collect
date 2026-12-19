import { timingSafeEqual, createHash } from "node:crypto";
import { accessibleAccounts } from "@/lib/mailbox/server";
import { resolvePermissions } from "@/lib/permissions/resolve";
import { hasPermission } from "@/lib/permissions/require";
import { isDemoMailbox } from "@/lib/mailbox/types";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { mailboxDb, check } from "@/lib/mailbox/server";
import { accountSecrets } from "@/lib/mailbox/providers";
import { getGmailAccess } from "@/lib/email-center/oauth/access";
import { sendViaGmail } from "@/lib/email-center/transports/gmail";
import type { EmailAttachment } from "@/lib/email-center/contracts";
import {
  sendViaSmtp,
  type SmtpCredentials,
} from "@/lib/email-center/transports/smtp";
import { meterRoute } from "@/lib/cpu-meter";
export const runtime = "nodejs";
export const maxDuration = 60;
async function handlePOST(request: Request) {
  const secret = process.env.EMAIL_TICK_SECRET;
  const token = request.headers.get("authorization") ?? "";
  if (
    !secret ||
    !timingSafeEqual(
      createHash("sha256").update(token).digest(),
      createHash("sha256").update(`Bearer ${secret}`).digest(),
    )
  )
    return new Response(null, { status: 401 });
  const db = mailboxDb();
  // Never automatically retry expired submissions: provider acceptance may already have occurred.
  check(
    (
      await db
        .from("MailboxOutbox")
        .update({ status: "unknown" })
        .eq("status", "sending")
        .lt("claimedAt", new Date(Date.now() - 300000).toISOString())
    ).error,
  );
  const jobs = await db.rpc("claim_mailbox_outbox", { batch_size: 5 });
  check(jobs.error);
  for (const job of jobs.data ?? []) {
    let submitted = false;
    try {
      const result = await db
        .from("MailboxAccount")
        .select("*")
        .eq("id", job.mailboxId)
        .single();
      check(result.error);
      const account = result.data;
      if (!account) throw new Error("Account unavailable");
      if (isDemoMailbox(account) || !account.canSend)
        throw new Error("Sending is disabled for this mailbox.");
      const draft = job.payload;
      const actor = await db
        .from("AppUser")
        .select("id,tenantId,role")
        .eq("id", job.actorId)
        .single();
      check(actor.error);
      if (!actor.data) throw new Error("Actor unavailable");
      const role = actor.data.role as "admin" | "staff" | "superadmin";
      if (role !== "superadmin" && actor.data.tenantId !== account.tenantId)
        throw new Error("Mailbox access revoked");
      const permissions = await resolvePermissions({
        id: actor.data.id,
        tenantId: actor.data.tenantId,
        role,
        actingTenantId: account.tenantId,
      });
      if (
        !hasPermission("email.inbox.send" as PermissionKey, permissions) ||
        !(
          await accessibleAccounts({
            userId: actor.data.id,
            tenantId: account.tenantId,
            role,
          })
        ).some((a) => a.id === account.id)
      )
        throw new Error("Mailbox access revoked");
      const attachments: EmailAttachment[] = [];
      for (const attachmentId of draft.attachmentIds ?? []) {
        const file = await db
          .from("MailboxAttachment")
          .select("*")
          .eq("id", attachmentId)
          .eq("mailboxId", account.id)
          .eq("uploaded", true)
          .single();
        check(file.error);
        if (!file.data) throw new Error("Attachment unavailable");
        const object = await db.storage
          .from("mailbox-files")
          .download(file.data.objectPath);
        check(object.error);
        if (!object.data) throw new Error("Attachment unavailable");
        attachments.push({
          filename: file.data.filename,
          contentType: file.data.contentType,
          contentBase64: Buffer.from(await object.data.arrayBuffer()).toString(
            "base64",
          ),
        });
      }
      const message = {
        from: account.address,
        replyTo: account.address,
        to: draft.to,
        cc: draft.cc,
        bcc: draft.bcc,
        subject: draft.subject,
        html: draft.html,
        attachments,
        headers: {
          "Message-ID": job.rfcMessageId,
          ...(draft.inReplyTo
            ? {
                "In-Reply-To": draft.inReplyTo,
                References: draft.references || draft.inReplyTo,
              }
            : {}),
        },
      };
      if (account.provider === "gmail") {
        const access = await getGmailAccess(account.tenantId, "gmail_mailbox");
        if (!access || access.accountEmail !== account.address)
          throw new Error("Account unavailable");
        submitted = true;
        await sendViaGmail(access, message);
      } else {
        const secrets = await accountSecrets(account);
        if (!secrets.smtp) throw new Error("SMTP setup required");
        submitted = true;
        await sendViaSmtp(secrets.smtp as SmtpCredentials, message);
      }
      check(
        (
          await db
            .from("MailboxOutbox")
            .update({ status: "sent", sentAt: new Date().toISOString() })
            .eq("id", job.id)
            .eq("status", "sending")
        ).error,
      );
    } catch {
      await db
        .from("MailboxOutbox")
        .update({ status: submitted ? "unknown" : "failed" })
        .eq("id", job.id)
        .eq("status", "sending");
    }
  }
  return Response.json({ processed: jobs.data?.length ?? 0 });
}

export const POST = meterRoute("api:mailbox/worker POST", handlePOST);
