import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpcRows: [] as { object_name: string; tenant_id: string; size_bytes: number }[],
  rpcError: null as { code?: string; message?: string } | null,
  removedBatches: [] as string[][],
  recomputedTenants: [] as string[],
}));

vi.mock("@/lib/storage-quota/server", () => ({
  recomputeCompanyStorage: vi.fn(async (tenantId: string) => {
    state.recomputedTenants.push(tenantId);
    return 1;
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    rpc: async () => ({ data: state.rpcRows, error: state.rpcError }),
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          state.removedBatches.push(paths);
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  }),
}));

import { pruneExpiredCollectionPdfCache } from "./pdf-cache-cleanup";

describe("pruneExpiredCollectionPdfCache", () => {
  beforeEach(() => {
    state.rpcRows = [];
    state.rpcError = null;
    state.removedBatches = [];
    state.recomputedTenants = [];
  });

  it("deletes expired objects in batches of 100 via Storage API and refreshes company usage", async () => {
    state.rpcRows = Array.from({ length: 205 }, (_, i) => ({
      object_name: `${i % 2 === 0 ? "t1" : "t2"}/hash-${i}.pdf`,
      tenant_id: i % 2 === 0 ? "t1" : "t2",
      size_bytes: 1000,
    }));

    const res = await pruneExpiredCollectionPdfCache({ ttlDays: 14, limit: 500 });

    expect(res).toEqual({
      ok: true,
      checked: 205,
      deleted: 205,
      reclaimedBytes: 205_000,
      affectedTenants: ["t1", "t2"],
    });
    expect(state.removedBatches.map((b) => b.length)).toEqual([100, 100, 5]);
    expect(state.recomputedTenants.sort()).toEqual(["t1", "t2"]);
  });

  it("does not mutate storage during dryRun", async () => {
    state.rpcRows = [
      { object_name: "t1/hash-1.pdf", tenant_id: "t1", size_bytes: 50_000 },
    ];

    const res = await pruneExpiredCollectionPdfCache({ dryRun: true });
    expect(res).toEqual({
      ok: true,
      checked: 1,
      deleted: 0,
      reclaimedBytes: 50_000,
      affectedTenants: ["t1"],
    });
    expect(state.removedBatches).toHaveLength(0);
    expect(state.recomputedTenants).toHaveLength(0);
  });

  it("degrades gracefully when migration RPC is missing", async () => {
    state.rpcError = { code: "42883", message: "function does not exist" };
    const res = await pruneExpiredCollectionPdfCache();
    expect(res).toEqual({
      ok: true,
      checked: 0,
      deleted: 0,
      reclaimedBytes: 0,
      affectedTenants: [],
    });
  });
});
