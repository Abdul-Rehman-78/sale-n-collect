import { timingSafeEqual, createHash } from "node:crypto";
import { mailboxDb, check } from "@/lib/mailbox/server";
import { syncAccount } from "@/lib/mailbox/providers";
import { meterRoute } from "@/lib/cpu-meter";
import { isMailboxBackgroundSyncEnabled } from "@/lib/mailbox/background-sync";
export const runtime = "nodejs";
export const maxDuration = 300;
async function handlePOST(request: Request) {
  const secret = process.env.EMAIL_TICK_SECRET;
  if (
    !secret ||
    !timingSafeEqual(
      createHash("sha256")
        .update(request.headers.get("authorization") ?? "")
        .digest(),
      createHash("sha256").update(`Bearer ${secret}`).digest(),
    )
  )
    return new Response(null, { status: 401 });
  // Automatic syncing is paused unless EMAIL_INBOX_BACKGROUND_SYNC=on; the manual Refresh button still syncs.
  if (!isMailboxBackgroundSyncEnabled()) return Response.json({ processed: 0, paused: true });
  const next = await mailboxDb()
    .from("MailboxAccount")
    .select("*")
    .lte("nextSyncAt", new Date().toISOString())
    .or("connectionKey.is.null,connectionKey.not.like.demo:%")
    .order("nextSyncAt")
    .limit(1);
  check(next.error);
  for (const account of next.data ?? [])
    try {
      await syncAccount(account);
    } catch {
      /* Content-free health state is persisted by the synchronizer. */
    }
  return Response.json({ processed: next.data?.length ?? 0 });
}

export const POST = meterRoute("api:mailbox/sync POST", handlePOST);
