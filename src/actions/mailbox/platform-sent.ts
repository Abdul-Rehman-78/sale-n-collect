"use server";

import {
  loadPlatformSentConversation,
  loadPlatformSentMessage,
  platformSentActor,
  platformSentSnapshot,
} from "@/lib/mailbox/platform-sent";

/** Read-only actions for the send-only Email Inbox (company on JadeedX-managed email). */

export async function refreshPlatformSent(q?: string, selectedThread?: string) {
  const actor = await platformSentActor();
  return platformSentSnapshot(actor, {
    q: typeof q === "string" ? q : undefined,
    selectedThread: typeof selectedThread === "string" ? selectedThread : undefined,
  });
}

/** All mail sent to one customer, for opening a conversation beyond the loaded page. */
export async function loadPlatformSentConversationAction(key: string) {
  const actor = await platformSentActor();
  return loadPlatformSentConversation(actor, key);
}

export async function loadMorePlatformSent(cursor: string, q?: string) {
  const actor = await platformSentActor();
  return platformSentSnapshot(actor, { cursor, q: typeof q === "string" ? q : undefined });
}

export async function loadPlatformSentThread(id: string) {
  const actor = await platformSentActor();
  return loadPlatformSentMessage(actor, id);
}
