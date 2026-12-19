import { describe, expect, it } from "vitest";
import type { MailboxSyncStore } from "@/lib/email-center/contracts";
import { withSyncLock } from "./lock";
import { MAILBOX_SYNC_LOCK_TTL_MS } from "./budget";

function fakeLockStore(generation: number | null) {
  const acquired: Array<{ tenantId: string; connectionKey: string; ttlMs: number }> = [];
  const released: Array<{ generation: number }> = [];
  const store: MailboxSyncStore & { released: typeof released } = {
    released,
    async acquireLock(tenantId, connectionKey, ttlMs) {
      acquired.push({ tenantId, connectionKey, ttlMs });
      return generation;
    },
    async releaseLock(_tenantId, _connectionKey, gen) {
      released.push({ generation: gen });
    },
  };
  return { store, acquired };
}

describe("withSyncLock", () => {
  it("runs fn with the lock generation and releases afterwards", async () => {
    const { store, acquired } = fakeLockStore(7);
    const result = await withSyncLock(store, "tenant-1", "imap_mailbox:box-1", async (gen) => gen * 2);

    expect(result).toEqual({ status: "ran", value: 14 });
    expect(acquired).toEqual([
      { tenantId: "tenant-1", connectionKey: "imap_mailbox:box-1", ttlMs: MAILBOX_SYNC_LOCK_TTL_MS },
    ]);
    expect(store.released).toEqual([{ generation: 7 }]);
  });

  it("returns busy and does not run fn when another run holds the lock", async () => {
    const { store } = fakeLockStore(null);
    let ran = false;
    const result = await withSyncLock(store, "tenant-1", "gmail_mailbox", async () => {
      ran = true;
      return "x";
    });

    expect(result).toEqual({ status: "busy" });
    expect(ran).toBe(false);
    expect(store.released).toEqual([]);
  });

  it("releases the lock when fn throws and rethrows the error", async () => {
    const { store } = fakeLockStore(3);
    await expect(
      withSyncLock(store, "tenant-1", "gmail_mailbox", async () => {
        throw new Error("sync exploded");
      }),
    ).rejects.toThrow("sync exploded");
    expect(store.released).toEqual([{ generation: 3 }]);
  });

  it("keeps fn's result when the release write fails", async () => {
    const { store } = fakeLockStore(5);
    store.releaseLock = async () => {
      throw new Error("release failed");
    };
    const result = await withSyncLock(store, "tenant-1", "gmail_mailbox", async () => "done");
    expect(result).toEqual({ status: "ran", value: "done" });
  });
});
