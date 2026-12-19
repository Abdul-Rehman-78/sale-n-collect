import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSuppressionStore, removeSuppression } from "./suppression-store";
import { createFakeSupabase, eqFilters, queriesFor, writeOptions, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const TABLE = "EmailSuppression";

describe("suppression store reads", () => {
  it("checks suppression with a lower-cased address scoped to the tenant", async () => {
    fake.enqueue({ data: { id: "s1" } });

    const suppressed = await createSuppressionStore().isSuppressed("tenant-a", "  Bob@Example.COM ");

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["emailNormalized", "bob@example.com"],
      ]),
    );
    expect(suppressed).toBe(true);
  });

  it("reports an address that is not suppressed", async () => {
    expect(await createSuppressionStore().isSuppressed("tenant-a", "clean@example.com")).toBe(false);
  });
});

describe("suppression store writes", () => {
  it("adds a new suppression with an upsert on (tenantId, emailNormalized)", async () => {
    await createSuppressionStore().add("tenant-a", "Bounce@Example.com", "bounce", "msg-9");

    const [lookup, write] = queriesFor(fake, TABLE);
    expect(eqFilters(lookup)).toContainEqual(["tenantId", "tenant-a"]);
    expect(writeOptions(write)).toEqual({ onConflict: "tenantId,emailNormalized" });
    expect(writePayload(write)).toMatchObject({
      tenantId: "tenant-a",
      emailNormalized: "bounce@example.com",
      reason: "bounce",
      sourceMessageId: "msg-9",
    });
  });

  it("never downgrades an existing bounce to manual", async () => {
    fake.enqueue({ data: { id: "s1", reason: "bounce" } });

    await createSuppressionStore().add("tenant-a", "bob@example.com", "manual", "");

    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("never downgrades an existing complaint to unsubscribe", async () => {
    fake.enqueue({ data: { id: "s1", reason: "complaint" } });

    await createSuppressionStore().add("tenant-a", "bob@example.com", "unsubscribe", "");

    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("upgrades an existing manual entry to a bounce and keeps its id", async () => {
    fake.enqueue({ data: { id: "s1", reason: "manual" } });

    await createSuppressionStore().add("tenant-a", "bob@example.com", "bounce", "msg-2");

    const [, write] = queriesFor(fake, TABLE);
    expect(writePayload(write)).toMatchObject({ id: "s1", reason: "bounce", sourceMessageId: "msg-2" });
  });

  it("removes a suppression for one address and reports whether a row went", async () => {
    fake.enqueue({ data: [{ id: "s1" }] });

    const result = await removeSuppression("tenant-a", "Bob@Example.com");

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["emailNormalized", "bob@example.com"],
      ]),
    );
    expect(result).toEqual({ removed: true });
  });

  it("reports nothing removed when the address was not suppressed", async () => {
    expect(await removeSuppression("tenant-a", "nobody@example.com")).toEqual({ removed: false });
  });

  it("refuses a blank tenant before touching the database", async () => {
    await expect(createSuppressionStore().isSuppressed("", "a@b.co")).rejects.toThrow("tenantId is required");
    expect(fake.queries).toHaveLength(0);
  });
});
