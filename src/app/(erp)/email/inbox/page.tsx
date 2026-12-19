import type { PermissionKey } from "@/lib/permissions/catalog";
import { redirect } from "next/navigation";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import { MailboxWorkspace } from "@/components/mailbox/workspace";
import { PlatformSentInbox } from "@/components/mailbox/platform-sent-inbox";
import { accessibleAccounts, mailboxActor, snapshot, syncConnectedMailboxAccounts } from "@/lib/mailbox/server";
import { platformSentSnapshot, usesPlatformEmail } from "@/lib/mailbox/platform-sent";
import type { MailboxSnapshot } from "@/lib/mailbox/types";
import { emailDailyUsage } from "@/lib/collections/email-billing/service";
import { isMailboxBackgroundSyncEnabled } from "@/lib/mailbox/background-sync";
export const dynamic = "force-dynamic";
export default async function EmailInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string }>;
}) {
  const { permissions } = await requireSessionPermissions();
  if (!hasPermission("email.inbox.view" as PermissionKey, permissions))
    redirect("/");
  const resolvedParams = await searchParams;
  const selectedThreadKey = typeof resolvedParams.thread === "string" ? resolvedParams.thread : undefined;
  let initial: MailboxSnapshot;
  let sentOnly: MailboxSnapshot | null = null;
  let tenantId: string | null = null;
  try {
    const actor = await mailboxActor();
    tenantId = actor.tenantId;
    // A company on JadeedX-managed email with no mailbox of its own gets a read-only view of what it sent
    // (the email counterpart of the WhatsApp send-only inbox). Everyone else keeps the full workspace.
    const platformSendOnly =
      (await usesPlatformEmail(actor.tenantId)) && (await accessibleAccounts(actor)).length === 0;
    if (platformSendOnly) {
      const selectedThread = selectedThreadKey?.includes(":") ? selectedThreadKey.slice(selectedThreadKey.indexOf(":") + 1) : selectedThreadKey;
      sentOnly = await platformSentSnapshot(actor, { selectedThread });
      initial = sentOnly;
    } else {
      await syncConnectedMailboxAccounts(actor);
      initial = await snapshot(actor, { selectedThreadKey });
    }
  } catch {
    initial = {
      accounts: [],
      folders: [],
      messages: [],
      drafts: [],
      outbox: [],
      needsMigration: true,
    };
  }
  if (sentOnly) return <PlatformSentInbox initial={sentOnly} />;
  const allowance = tenantId ? await emailDailyUsage(tenantId).catch(() => null) : null;
  return <MailboxWorkspace initial={initial} allowance={allowance} backgroundSync={isMailboxBackgroundSyncEnabled()} />;
}
