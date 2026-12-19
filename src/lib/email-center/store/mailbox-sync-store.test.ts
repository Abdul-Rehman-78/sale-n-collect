import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMailboxSyncStore } from "./mailbox-sync-store";
import { createFakeSupabase, eqFilters, queriesFor, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

const NOW = new Date("2026-11-07T10:00:00.000Z");
const TTL_MS = 5 * 60 * 1000;
const TABLE = "EmailMailboxSyncState";

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("mailbox sync lock", () => {
  it("creates the first lock row at generation 1 when none exists", async () => {
    const generation = await createMailboxSyncStore().acquireLock("tenant-a", "imap_mailbox:m1", TTL_MS);

    expect(generation).toBe(1);
    const [select, insert] = queriesFor(fake, TABLE);
    expect(eqFilters(select)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["connectionKey", "imap_mailbox:m1"],
      ]),
    );
    expect(writePayload(insert)).toMatchObject({
      tenantId: "tenant-a",
      connectionKey: "imap_mailbox:m1",
      lockGeneration: 1,
      lockExpiresAt: new Date(NOW.getTime() + TTL_MS).toISOString(),
    });
  });

  it("returns null when another holder's lock is still live", async () => {
    fake.enqueue({ data: { lockGeneration: 3, lockExpiresAt: "2026-11-07T10:02:00+00:00" } });

    const generation = await createMailboxSyncStore().acquireLock("tenant-a", "gmail_mailbox", TTL_MS);

    expect(generation).toBeNull();
    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("takes over an expired lock, bumping the generation and setting a new expiry", async () => {
    fake.enqueue({ data: { lockGeneration: 3, lockExpiresAt: "2026-11-07T09:00:00+00:00" } }, { data: [{ lockGeneration: 4 }] });

    const generation = await createMailboxSyncStore().acquireLock("tenant-a", "gmail_mailbox", TTL_MS);

    expect(generation).toBe(4);
    const [, update] = queriesFor(fake, TABLE);
    expect(eqFilters(update)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["connectionKey", "gmail_mailbox"],
        ["lockGeneration", 3],
      ]),
    );
    expect(writePayload(update)).toMatchObject({
      lockGeneration: 4,
      lockExpiresAt: new Date(NOW.getTime() + TTL_MS).toISOString(),
    });
  });

  it("acquires a lock whose expiry is null", async () => {
    fake.enqueue({ data: { lockGeneration: 0, lockExpiresAt: null } }, { data: [{ lockGeneration: 1 }] });

    expect(await createMailboxSyncStore().acquireLock("tenant-a", "gmail_mailbox", TTL_MS)).toBe(1);
  });

  it("returns null when a concurrent acquire won the compare-and-set", async () => {
    fake.enqueue({ data: { lockGeneration: 2, lockExpiresAt: null } }, { data: [] });

    expect(await createMailboxSyncStore().acquireLock("tenant-a", "gmail_mailbox", TTL_MS)).toBeNull();
  });

  it("returns null when two first acquires race on the insert", async () => {
    fake.enqueue({ data: null }, { error: { code: "23505", message: "duplicate key" } });

    expect(await createMailboxSyncStore().acquireLock("tenant-a", "gmail_mailbox", TTL_MS)).toBeNull();
  });

  it("rejects a non-positive ttl", async () => {
    await expect(createMailboxSyncStore().acquireLock("tenant-a", "gmail_mailbox", 0)).rejects.toThrow(
      "ttlMs must be a positive number",
    );
    expect(fake.queries).toHaveLength(0);
  });

  it("releases only the lock held at the given generation, for the given tenant", async () => {
    await createMailboxSyncStore().releaseLock("tenant-a", "gmail_mailbox", 4);

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["connectionKey", "gmail_mailbox"],
        ["lockGeneration", 4],
      ]),
    );
    expect(writePayload(query)).toMatchObject({ lockExpiresAt: null });
    expect(writePayload(query)).not.toHaveProperty("lockGeneration");
  });

  it("refuses a blank tenant on acquire and release", async () => {
    const store = createMailboxSyncStore();
    await expect(store.acquireLock("", "gmail_mailbox", TTL_MS)).rejects.toThrow("tenantId is required");
    await expect(store.releaseLock(" ", "gmail_mailbox", 1)).rejects.toThrow("tenantId is required");
    expect(fake.queries).toHaveLength(0);
  });
});
