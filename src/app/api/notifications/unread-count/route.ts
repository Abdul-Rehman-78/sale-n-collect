import { NextResponse } from "next/server";
import { meterRoute } from "@/lib/cpu-meter";
import { loadUnreadCountForRequest } from "@/lib/notification-unread";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

/**
 * The notification bell's poll. A plain route handler instead of a server action: the work is a cookie check
 * plus one RPC, the same shape as `/api/workspace/activity`. A signed-out session answers 0, as the action did.
 */
export const GET = meterRoute("api:notifications/unread-count GET", async () => {
  let count = 0;
  try {
    count = await loadUnreadCountForRequest();
  } catch {
    count = 0;
  }
  return NextResponse.json({ count }, { headers: NO_STORE_HEADERS });
});
