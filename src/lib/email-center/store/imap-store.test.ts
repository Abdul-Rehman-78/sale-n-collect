import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptEmailCredentials } from "@/lib/email-center/secrets";
import {
  addMailbox,
  createImapStore,
  MAX_IMAP_MAILBOXES,
  readMailboxCredentials,
  removeMailbox,
  updateMailbox,
} from "./imap-store";
import { createFakeSupabase, eqFilters, queriesFor, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

const IMAP_PASSWORD = "imap-pass-321";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
  vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", Buffer.alloc(32, 5).toString("base64"));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const TABLE = "CompanyEmailImapMailbox";
const CREDENTIALS = { host: "imap.acme.test", port: 993, username: "ops@acme.test", password: IMAP_PASSWORD };

describe("IMAP mailbox store", () => {
  it("lists mailboxes for one tenant with their fingerprints", async () => {
    fake.enqueue({ data: [{ instanceId: "m1", credentialFingerprint: "fp1" }] });

    const mailboxes = await createImapStore().listMailboxes("tenant-a");

    expect(eqFilters(queriesFor(fake, TABLE)[0])).toContainEqual(["tenantId", "tenant-a"]);
    expect(mailboxes).toEqual([{ instanceId: "m1", credentialFingerprint: "fp1" }]);
  });

  it("refuses an eleventh mailbox without inserting", async () => {
    expect(MAX_IMAP_MAILBOXES).toBe(10);
    fake.enqueue({ count: 10 });

    const result = await addMailbox("tenant-a", CREDENTIALS);

    expect(result).toEqual({ ok: false, reason: "limit_reached" });
    const [count] = queriesFor(fake, TABLE);
    expect(eqFilters(count)).toContainEqual(["tenantId", "tenant-a"]);
    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("adds a mailbox under the limit with an encrypted payload and a UUID instance id", async () => {
    fake.enqueue({ count: 9 });

    const result = await addMailbox("tenant-a", CREDENTIALS);

    expect(result.ok).toBe(true);
    const payload = writePayload(queriesFor(fake, TABLE)[1]) ?? {};
    expect(payload).toMatchObject({ tenantId: "tenant-a", keyVersion: 1 });
    expect(String(payload.instanceId)).toMatch(UUID_PATTERN);
    if (result.ok) expect(result.instanceId).toBe(payload.instanceId);
    expect(JSON.stringify(payload)).not.toContain(IMAP_PASSWORD);
    expect(String(payload.encryptedCredentials)).toMatch(/^v1:/);
    expect(String(payload.credentialFingerprint)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("updates credentials only for the given tenant and instance", async () => {
    fake.enqueue({ data: [{ instanceId: "m1" }] });

    const result = await updateMailbox("tenant-a", "m1", CREDENTIALS);

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["instanceId", "m1"],
      ]),
    );
    expect(result).toEqual({ ok: true });
  });

  it("reports not_found when updating a mailbox the tenant does not own", async () => {
    expect(await updateMailbox("tenant-a", "someone-elses", CREDENTIALS)).toEqual({ ok: false, reason: "not_found" });
  });

  it("removes a mailbox only for the given tenant", async () => {
    fake.enqueue({ data: [{ instanceId: "m1" }] }, { data: [] });

    expect(await removeMailbox("tenant-a", "m1")).toEqual({ ok: true });
    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toContainEqual(["tenantId", "tenant-a"]);
    expect(query.ops.some((op) => op.method === "delete")).toBe(true);

    expect(await removeMailbox("tenant-a", "m1")).toEqual({ ok: false, reason: "not_found" });
  });

  it("returns decrypted credentials for the sync engine, or null when absent", async () => {
    fake.enqueue({ data: { encryptedCredentials: encryptEmailCredentials(CREDENTIALS) } }, { data: null });

    expect(await readMailboxCredentials("tenant-a", "m1")).toEqual(CREDENTIALS);
    expect(eqFilters(queriesFor(fake, TABLE)[0])).toContainEqual(["tenantId", "tenant-a"]);
    expect(await readMailboxCredentials("tenant-a", "m2")).toBeNull();
  });
});
