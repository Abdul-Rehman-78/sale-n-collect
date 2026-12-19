import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ row: null as null | { id: string; value: string }, conflict: false, inserts: 0, filters: [] as [string, string][] }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => "company-a" }));
vi.mock("@/lib/supabase/server", () => ({ getSupabase: () => ({ from: () => {
  let updating: { id: string; value: string } | undefined;
  let expectedId = "";
  const query = {
    select: () => query,
    eq: (key: string, value: string) => { state.filters.push([key, value]); if (key === "id") expectedId = value; return query; },
    limit: () => query,
    update: (values: { id: string; value: string }) => { updating = values; return query; },
    insert: async (rows: { id: string; value: string }[]) => { state.inserts++; if (state.row) return { error: { code: "23505" } }; state.row = rows[1]; return { error: null }; },
    maybeSingle: async () => {
      if (!updating) return { data: state.row && { ...state.row }, error: null };
      if (state.conflict) { state.conflict = false; state.row = { id: "concurrent-revision", value: '["original","concurrent"]' }; return { data: null, error: null }; }
      if (state.row?.id !== expectedId) return { data: null, error: null };
      state.row = updating; return { data: { id: updating.id }, error: null };
    },
  };
  return query;
} }) }));
import { mutateCompanySetting } from "./company-setting-store";
beforeEach(() => { state.row = null; state.conflict = false; state.inserts = 0; state.filters = []; });
describe("company settings compare-and-set", () => {
  it("replays a mutation against the latest revision without erasing concurrent queue additions", async () => {
    state.row = { id: "initial-revision", value: '["original"]' }; state.conflict = true;
    const result = await mutateCompanySetting("pending", raw => { const rows = JSON.parse(raw) as string[]; rows.push("reviewed"); return { value: JSON.stringify(rows), result: rows.length }; });
    expect(result).toBe(3); expect(JSON.parse(state.row!.value)).toEqual(["original", "concurrent", "reviewed"]);
    expect(state.filters).toContainEqual(["tenantId", "company-a"]);
    expect(state.filters).toContainEqual(["id", "concurrent-revision"]);
  });
  it("initializes and writes a missing company setting", async () => {
    expect(await mutateCompanySetting("sequence", raw => ({ value: String(Number(raw) + 1), result: Number(raw) + 1 }), "0")).toBe(1);
    expect(state.inserts).toBe(1); expect(state.row!.value).toBe("1");
  });
});
