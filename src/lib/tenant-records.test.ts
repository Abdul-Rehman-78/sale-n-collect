import { describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ calls: [] as { tenant: string; start: number; end: number }[] }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => "company-a" }));
vi.mock("@/lib/supabase/server", () => ({ getSupabase: () => ({ from: () => {
  let tenant = "";
  const query = {
    select: () => query,
    eq: (_key: string, value: string) => { tenant = value; return query; },
    order: () => query,
    range: async (start: number, end: number) => { state.calls.push({ tenant, start, end }); return { data: Array.from({ length: Math.min(500, 1203 - start) }, (_, index) => ({ id: start + index, tenantId: tenant })), error: null }; },
  };
  return query;
} }) }));
import { listTenantRecords } from "./tenant-records";
describe("bounded tenant record loading", () => {
  it("loads every row beyond the default backend limit using scoped bounded batches", async () => {
    const rows = await listTenantRecords("Item");
    expect(rows).toHaveLength(1203); expect(new Set(rows.map(row => row.id)).size).toBe(1203);
    expect(state.calls).toEqual([{ tenant: "company-a", start: 0, end: 499 }, { tenant: "company-a", start: 500, end: 999 }, { tenant: "company-a", start: 1000, end: 1499 }]);
  });
});
