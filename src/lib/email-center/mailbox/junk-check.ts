/**
 * Read-only search of a mailbox's junk and spam folders for one subject. Used by the mailbox
 * check: mail filters often file the check email there, and the normal sync reads only the INBOX.
 * Nothing is imported, moved or marked.
 */

import { ImapFlow } from "imapflow";
import type { ImapClientConfig } from "./imap-sync";

type ListedFolder = { path: string; specialUse?: string };

/** A folder is junk when the server marks it \Junk, or when its name says junk, spam or bulk. */
export function isJunkFolder(folder: ListedFolder): boolean {
  if (folder.specialUse === "\\Junk") return true;
  const leaf = folder.path.split(/[/.]/).filter(Boolean).pop() ?? folder.path;
  return /^(junk|spam|bulk)/i.test(leaf.trim());
}

/**
 * True when a message with exactly this subject sits in a junk or spam folder. Resolves false
 * when the mailbox has no junk folder. Throws on connect or sign-in failure, like the sync does.
 */
export async function findSubjectInJunk(config: ImapClientConfig, subject: string): Promise<boolean> {
  const client = new ImapFlow(config as unknown as ConstructorParameters<typeof ImapFlow>[0]);
  try {
    await client.connect();
    const folders = await client.list();
    for (const folder of folders.filter(isJunkFolder)) {
      const lock = await client.getMailboxLock(folder.path, { readOnly: true });
      try {
        const found = await client.search({ subject }, { uid: true });
        if (found && found.length > 0) return true;
      } finally {
        lock.release();
      }
    }
    return false;
  } finally {
    await client.logout().catch(() => undefined);
  }
}
