import { describe, expect, it } from "vitest";

import { QuotaPolicyError } from "./policy";
import { SupabaseQuotaStore, type QuotaDb } from "./quota-store";

type Row = Record<string, unknown>;

const NOW = new Date("2026-11-07T10:00:00.000Z");

function policyRow(overrides: Row = {}): Row {
  return {
    tenantId: "t1",
    mode: "observe",
    timezone: "Asia/Karachi",
    pendingTimezone: "Asia/Riyadh",
    pendingTimezoneEffectiveAt: "2026-11-08T19:00:00.000Z",
    manualLimitMode: "inherit",
    manualLimitValue: null,
    automationLimitMode: "custom",
    automationLimitValue: 30,
    poolMode: "split",
    providerReservePercent: 20,
    confirmedAt: "2026-11-01T00:00:00.000Z",
    updatedBy: "old@example.com",
    updatedAt: "2026-11-05T00:00:00.000Z",
    ...overrides,
  };
}

type FakeOptions = {
  policy?: Row | null;
  buckets?: Row[];
  rpcData?: unknown;
  rpcError?: { message: string } | null;
};

/** Minimal chainable fake of the Supabase calls the store makes. */
function fakeDb(options: FakeOptions = {}) {
  const upserts: Array<{ row: Row; onConflict: unknown }> = [];
  const rpcs: Array<{ name: string; args: Record<string, unknown> }> = [];

  const db = {
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        maybeSingle: async () => ({ data: options.policy ?? null, error: null }),
        upsert: async (row: Row, opts: { onConflict?: unknown }) => {
          upserts.push({ row, onConflict: opts?.onConflict });
          return { error: null };
        },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: options.buckets ?? [], error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcs.push({ name, args });
      return { data: options.rpcData ?? null, error: options.rpcError ?? null };
    },
  };

  return { db: db as unknown as QuotaDb, upserts, rpcs };
}

function storeFor(db: QuotaDb, now: Date = NOW) {
  return new SupabaseQuotaStore({ client: db, now: () => now });
}

describe("upsertPolicy pending timezone rule", () => {
  it("a mode change keeps the pending timezone and its boundary", async () => {
    const fake = fakeDb({ policy: policyRow() });
    await storeFor(fake.db).upsertPolicy("t1", { mode: "enforce" }, "admin@example.com");

    const row = fake.upserts[0].row;
    expect(row.mode).toBe("enforce");
    expect(row.pendingTimezone).toBe("Asia/Riyadh");
    expect(row.pendingTimezoneEffectiveAt).toBe("2026-11-08T19:00:00.000Z");
    expect(row.timezone).toBe("Asia/Karachi");
    expect(fake.upserts[0].onConflict).toBe("tenantId");
  });

  it("saving the unchanged confirmed timezone keeps the pending change", async () => {
    const fake = fakeDb({ policy: policyRow() });
    await storeFor(fake.db).upsertPolicy("t1", { timezone: "Asia/Karachi", manualLimitMode: "unlimited" }, "a@b.c");

    const row = fake.upserts[0].row;
    expect(row.pendingTimezone).toBe("Asia/Riyadh");
    expect(row.pendingTimezoneEffectiveAt).toBe("2026-11-08T19:00:00.000Z");
    expect(row.manualLimitMode).toBe("unlimited");
  });

  it("a limit change keeps the pending timezone and the other lane", async () => {
    const fake = fakeDb({ policy: policyRow() });
    await storeFor(fake.db).upsertPolicy("t1", { automationLimitValue: 40 }, "a@b.c");

    const row = fake.upserts[0].row;
    expect(row.automationLimitValue).toBe(40);
    expect(row.automationLimitMode).toBe("custom");
    expect(row.pendingTimezone).toBe("Asia/Riyadh");
  });

  it("a new timezone is scheduled for the next Karachi midnight without touching limits", async () => {
    const fake = fakeDb({ policy: policyRow({ pendingTimezone: null, pendingTimezoneEffectiveAt: null }) });
    await storeFor(fake.db).upsertPolicy("t1", { timezone: "Europe/London" }, "a@b.c");

    const row = fake.upserts[0].row;
    expect(row.timezone).toBe("Asia/Karachi");
    expect(row.pendingTimezone).toBe("Europe/London");
    expect(row.pendingTimezoneEffectiveAt).toBe("2026-11-07T19:00:00.000Z");
    expect(row.automationLimitValue).toBe(30);
  });

  it("an explicit cancel clears only the pending timezone", async () => {
    const fake = fakeDb({ policy: policyRow() });
    await storeFor(fake.db).upsertPolicy("t1", { cancelPendingTimezone: true }, "a@b.c");

    const row = fake.upserts[0].row;
    expect(row.pendingTimezone).toBeNull();
    expect(row.pendingTimezoneEffectiveAt).toBeNull();
    expect(row.automationLimitValue).toBe(30);
    expect(row.mode).toBe("observe");
  });

  it("a due pending timezone is folded into the stored zone on save", async () => {
    const fake = fakeDb({
      policy: policyRow({ pendingTimezoneEffectiveAt: "2026-11-07T00:00:00.000Z" }),
    });
    await storeFor(fake.db).upsertPolicy("t1", { manualLimitMode: "unlimited" }, "a@b.c");

    const row = fake.upserts[0].row;
    expect(row.timezone).toBe("Asia/Riyadh");
    expect(row.pendingTimezone).toBeNull();
    expect(row.pendingTimezoneEffectiveAt).toBeNull();
  });

  it("enforce without confirmation is refused and nothing is written", async () => {
    const fake = fakeDb({ policy: policyRow({ confirmedAt: null }) });
    const store = storeFor(fake.db);

    await expect(store.upsertPolicy("t1", { mode: "enforce" }, "a@b.c")).rejects.toMatchObject({
      code: "EMAIL_CONFIGURATION_REQUIRED",
    });
    await expect(store.upsertPolicy("t1", { mode: "enforce" }, "a@b.c")).rejects.toBeInstanceOf(QuotaPolicyError);
    expect(fake.upserts).toHaveLength(0);
  });

  it("stamps updatedBy with the actor and updatedAt with now", async () => {
    const fake = fakeDb({ policy: policyRow() });
    await storeFor(fake.db).upsertPolicy("t1", { mode: "observe" }, "root@example.com");

    expect(fake.upserts[0].row.updatedBy).toBe("root@example.com");
    expect(fake.upserts[0].row.updatedAt).toBe(NOW.toISOString());
  });
});

describe("getPolicy", () => {
  it("returns defaults when no policy row exists", async () => {
    const fake = fakeDb({ policy: null });
    const policy = await storeFor(fake.db).getPolicy("t1");
    expect(policy.mode).toBe("off");
    expect(policy.timezone).toBe("Asia/Karachi");
    expect(policy.providerReservePercent).toBe(20);
  });

  it("folds a due pending timezone in on read", async () => {
    const fake = fakeDb({
      policy: policyRow({ pendingTimezoneEffectiveAt: "2026-11-08T19:00:00.000Z" }),
    });
    const policy = await storeFor(fake.db, new Date("2026-11-08T20:00:00.000Z")).getPolicy("t1");
    expect(policy.timezone).toBe("Asia/Riyadh");
    expect(policy.pendingTimezone).toBeNull();
  });
});

describe("reserve arguments", () => {
  it("passes a null limit for unlimited and the Karachi day window", async () => {
    const fake = fakeDb({
      policy: policyRow({ manualLimitMode: "unlimited" }),
      rpcData: { decision: "allow", reservationId: "eqr_1" },
    });
    const result = await storeFor(fake.db).reserve({
      tenantId: "t1",
      lane: "manual",
      idempotencyKey: "k1",
      units: 1,
    });

    expect(result).toEqual({ decision: "allow", reservationId: "eqr_1" });
    expect(fake.rpcs).toHaveLength(1);
    expect(fake.rpcs[0].name).toBe("email_quota_reserve");
    expect(fake.rpcs[0].args).toEqual({
      p_tenant: "t1",
      p_lane: "manual",
      p_idempotency_key: "k1",
      p_units: 1,
      p_limit: null,
      p_mode: "observe",
      p_bucket_day: "2026-11-07",
      p_window_starts: "2026-11-06T19:00:00.000Z",
      p_window_ends: "2026-11-07T19:00:00.000Z",
      p_timezone: "Asia/Karachi",
      p_now: NOW.toISOString(),
    });
  });

  it("inherits the platform default with the provider reserve applied (50 at 20% gives 40)", async () => {
    const fake = fakeDb({ policy: null, rpcData: { decision: "allow", reservationId: "eqr_2" } });
    await storeFor(fake.db).reserve({ tenantId: "t1", lane: "automation", idempotencyKey: "k2", units: 1 });
    expect(fake.rpcs[0].args.p_limit).toBe(40);
    expect(fake.rpcs[0].args.p_mode).toBe("off");
  });

  it("a merged pool sends the sum of both effective limits", async () => {
    const fake = fakeDb({
      policy: policyRow({ poolMode: "merged", automationLimitMode: "inherit" }),
      rpcData: { decision: "allow", reservationId: "eqr_3" },
    });
    await storeFor(fake.db).reserve({ tenantId: "t1", lane: "manual", idempotencyKey: "k3", units: 1 });
    expect(fake.rpcs[0].args.p_limit).toBe(80);
  });

  it("a merged pool sends the stored pooled limit to SQL for either lane", async () => {
    const fake = fakeDb({
      policy: policyRow({ poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 100 }),
      rpcData: { decision: "allow", reservationId: "eqr_pool" },
    });
    await storeFor(fake.db).reserve({ tenantId: "t1", lane: "automation", idempotencyKey: "kp", units: 1 });
    expect(fake.rpcs[0].args.p_limit).toBe(100);
    expect(fake.rpcs[0].args.p_lane).toBe("automation");
  });

  it("a split pool still sends each lane's own limit", async () => {
    const fake = fakeDb({
      policy: policyRow({ poolMode: "split", pooledLimitMode: "custom", pooledLimitValue: 100 }),
      rpcData: { decision: "allow", reservationId: "eqr_split" },
    });
    await storeFor(fake.db).reserve({ tenantId: "t1", lane: "automation", idempotencyKey: "ks", units: 1 });
    expect(fake.rpcs[0].args.p_limit).toBe(30);
  });

  it("enforce without confirmation is sent to SQL as observe", async () => {
    const fake = fakeDb({
      policy: policyRow({ mode: "enforce", confirmedAt: null }),
      rpcData: { decision: "allow", reservationId: "eqr_4" },
    });
    await storeFor(fake.db).reserve({ tenantId: "t1", lane: "manual", idempotencyKey: "k4", units: 1 });
    expect(fake.rpcs[0].args.p_mode).toBe("observe");
  });

  it("a block decision has a null reservation id and the reason", async () => {
    const fake = fakeDb({
      policy: policyRow({ mode: "enforce" }),
      rpcData: { decision: "block", reservationId: null, reason: "EMAIL_QUOTA_BLOCKED" },
    });
    const result = await storeFor(fake.db).reserve({ tenantId: "t1", lane: "manual", idempotencyKey: "k5", units: 1 });
    expect(result).toEqual({ decision: "block", reservationId: null, reason: "EMAIL_QUOTA_BLOCKED" });
  });

  it("an observe would_block keeps its reservation id", async () => {
    const fake = fakeDb({ policy: policyRow(), rpcData: { decision: "would_block", reservationId: "eqr_6" } });
    const result = await storeFor(fake.db).reserve({ tenantId: "t1", lane: "automation", idempotencyKey: "k6", units: 1 });
    expect(result).toEqual({ decision: "would_block", reservationId: "eqr_6" });
  });

  it("a malformed rpc result is rejected", async () => {
    const fake = fakeDb({ policy: policyRow(), rpcData: { decision: "allow" } });
    await expect(
      storeFor(fake.db).reserve({ tenantId: "t1", lane: "manual", idempotencyKey: "k7", units: 1 }),
    ).rejects.toThrow(/missing reservation id/);
  });

  it("rpc errors surface with the function name", async () => {
    const fake = fakeDb({ policy: policyRow(), rpcError: { message: "boom" } });
    await expect(
      storeFor(fake.db).reserve({ tenantId: "t1", lane: "manual", idempotencyKey: "k8", units: 1 }),
    ).rejects.toThrow("email_quota_reserve failed: boom");
  });
});

describe("accept, consume and release", () => {
  it("accept sends the provider message id", async () => {
    const fake = fakeDb({ rpcData: {} });
    await storeFor(fake.db).accept("t1", "eqr_9", "re_abc");
    expect(fake.rpcs[0]).toEqual({
      name: "email_quota_accept",
      args: { p_tenant: "t1", p_reservation_id: "eqr_9", p_provider_message_id: "re_abc", p_now: NOW.toISOString() },
    });
  });

  it("consume sends tenant, reservation and now", async () => {
    const fake = fakeDb({ rpcData: {} });
    await storeFor(fake.db).consume("t1", "eqr_9");
    expect(fake.rpcs[0]).toEqual({
      name: "email_quota_consume",
      args: { p_tenant: "t1", p_reservation_id: "eqr_9", p_now: NOW.toISOString() },
    });
  });

  it("release sends the failure code and surfaces SQL refusals", async () => {
    const ok = fakeDb({ rpcData: {} });
    await storeFor(ok.db).release("t1", "eqr_9", "EMAIL_TRANSPORT_FAILED");
    expect(ok.rpcs[0].args).toEqual({
      p_tenant: "t1",
      p_reservation_id: "eqr_9",
      p_failure_code: "EMAIL_TRANSPORT_FAILED",
      p_now: NOW.toISOString(),
    });

    const refused = fakeDb({ rpcError: { message: "email quota release is forbidden after provider acceptance" } });
    await expect(storeFor(refused.db).release("t1", "eqr_9", "X")).rejects.toThrow(/forbidden after provider acceptance/);
  });
});

describe("getUsageSummary", () => {
  it("reports consumed and reserved per lane with warning from committed usage", async () => {
    const fake = fakeDb({
      policy: null,
      buckets: [
        { category: "manual", consumed: 30, reserved: 5 },
        { category: "automation", consumed: 0, reserved: 0 },
      ],
    });
    const summary = await storeFor(fake.db).getUsageSummary("t1", NOW);

    expect(summary.dayKey).toBe("2026-11-07");
    expect(summary.resetsAt.toISOString()).toBe("2026-11-07T19:00:00.000Z");
    expect(summary.mode).toBe("off");
    expect(summary.lanes.manual).toEqual({
      lane: "manual",
      limit: 40,
      unlimited: false,
      used: 30,
      reserved: 5,
      remaining: 5,
      warning: "warning80",
    });
    expect(summary.lanes.automation.limit).toBe(40);
    expect(summary.pooled).toBeNull();
  });

  it("a merged pool reports the pooled usage against the sum", async () => {
    const fake = fakeDb({
      policy: policyRow({ poolMode: "merged", automationLimitMode: "inherit" }),
      buckets: [
        { category: "manual", consumed: 20, reserved: 0 },
        { category: "automation", consumed: 25, reserved: 5 },
      ],
    });
    const summary = await storeFor(fake.db).getUsageSummary("t1", NOW);

    expect(summary.pool).toBe("merged");
    expect(summary.pooled).toEqual({
      lane: "manual",
      limit: 80,
      unlimited: false,
      used: 45,
      reserved: 5,
      remaining: 30,
      warning: "ok",
    });
  });

  it("a merged pool reports the stored pooled limit, not the sum of the lane limits", async () => {
    const fake = fakeDb({
      policy: policyRow({ poolMode: "merged", pooledLimitMode: "custom", pooledLimitValue: 100 }),
      buckets: [
        { category: "manual", consumed: 20, reserved: 0 },
        { category: "automation", consumed: 25, reserved: 5 },
      ],
    });
    const summary = await storeFor(fake.db).getUsageSummary("t1", NOW);
    expect(summary.pooled).toMatchObject({ limit: 100, used: 45, reserved: 5, remaining: 50 });
  });

  it("an unlimited lane has a null remaining and ok warning", async () => {
    const fake = fakeDb({
      policy: policyRow({ manualLimitMode: "unlimited" }),
      buckets: [{ category: "manual", consumed: 500, reserved: 0 }],
    });
    const summary = await storeFor(fake.db).getUsageSummary("t1", NOW);
    expect(summary.lanes.manual.unlimited).toBe(true);
    expect(summary.lanes.manual.remaining).toBeNull();
    expect(summary.lanes.manual.warning).toBe("ok");
  });

  it("flags configurationRequired when enforce is saved without confirmation", async () => {
    const fake = fakeDb({ policy: policyRow({ mode: "enforce", confirmedAt: null }) });
    const summary = await storeFor(fake.db).getUsageSummary("t1", NOW);
    expect(summary.configurationRequired).toBe(true);
    expect(summary.configuredMode).toBe("enforce");
    expect(summary.mode).toBe("observe");
  });
});
