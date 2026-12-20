import { redirect } from "next/navigation";
import { meterCpu } from "@/lib/cpu-meter";
import { access, accessSendOnly, listInboxConversations, loadInboxThread } from "@/lib/whatsapp/inbox/server";
import { WhatsAppInbox } from "@/components/whatsapp/inbox/workspace";
import type { InboxListSnapshot } from "@/lib/whatsapp/inbox/client-cache";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireTenantId } from "@/lib/tenant-scope";

const PREVIEW_USER_ID = "5273ee87-ad8f-48fb-99cb-9a78d5b9466f";
const PREVIEW_TENANT_ID = "mia-arabia-df404b6e";
const DEV_SUPABASE_PROJECT_ID = "irxodftrflkopugaqeof";

async function isAuthorizedPreviewUser() {
  const projectId = process.env.SUPABASE_URL?.match(
    /^https:\/\/([^.]+)\.supabase\.co\/?$/,
  )?.[1];
  if (projectId !== DEV_SUPABASE_PROJECT_ID) return false;
  const { user, permissions } = await requireSessionPermissions();
  const tenant = await requireTenantId();
  return (
    user.id === PREVIEW_USER_ID &&
    user.role === "admin" &&
    tenant === PREVIEW_TENANT_ID &&
    hasPermission("whatsapp.inbox.view" as PermissionKey, permissions)
  );
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ conversation?: string }> }) {
  redirect("/");
  return meterCpu("page:whatsapp-inbox", () => renderInboxPage({ searchParams }));
}

async function renderInboxPage({ searchParams }: { searchParams: Promise<{ conversation?: string }> }) {
  let previewMode = false;
  try {
    previewMode = await isAuthorizedPreviewUser();
  } catch {
    redirect("/settings/company");
  }
  if (previewMode) return <WhatsAppInbox previewMode />;
  let ctx: Awaited<ReturnType<typeof access>>;
  let sendOnly = false;
  try {
    // Companies on the shared Amekit Sales and Collect number get a read-only view of what they sent.
    const readOnly = await accessSendOnly();
    sendOnly = readOnly !== null;
    ctx = readOnly ?? (await access());
  } catch {
    redirect("/settings/company");
  }
  const scope = `${ctx.tenant}:${ctx.row.phoneNumberId}:${ctx.user.id}`;
  const selected = (await searchParams).conversation ?? null;
  const initialThreadPromise = selected
    ? loadInboxThread(ctx, selected).catch((error) => {
      if (error instanceof Error && error.message === "Conversation not found.") redirect("/whatsapp/inbox");
      throw error;
    })
    : Promise.resolve(null);
  const [initialList, initialThread] = await Promise.all([
    listInboxConversations(ctx).then((value) => ({
      ...value,
      sendOnly,
      verified: ctx.verified,
      ready: ctx.account.status === "ready",
      canSend: ctx.canSend,
      canAssign: ctx.canAssign,
      canConfirmPayment: ctx.canConfirmPayment,
      currentUserId: ctx.user.id,
    }) as InboxListSnapshot),
    initialThreadPromise,
  ]);
  return <WhatsAppInbox key={scope} draftScope={scope} initialList={initialList} initialThread={initialThread} initialSelected={selected} sendOnly={sendOnly} canViewHistory={!sendOnly || hasPermission("collections.whatsapp.view" as PermissionKey, (await requireSessionPermissions()).permissions)} />;
}
