import { beforeEach, describe, expect, it, vi } from "vitest";
const memory = vi.hoisted(() => ({ rows: new Map<string, { id: string; key: string; tenantId: string; value: string }>(), filters: [] as [string, string][] }));
vi.mock("@/lib/tenant-scope", () => ({ PLATFORM_SETTINGS_TENANT: "platform" }));
vi.mock("@/lib/supabase/server", () => ({ getSupabase: () => ({ from: () => {
  const filters: Record<string, string> = {};
  let write: Record<string, string> | undefined;
  const query = {
    select: () => query, limit: () => query,
    eq: (key: string, value: string) => { filters[key] = value; memory.filters.push([key, value]); return query; },
    update: (data: Record<string, string>) => { write = data; return query; },
    insert: async (rows: { id: string; key: string; tenantId: string; value: string }[]) => {
      if (rows.some((row) => memory.rows.has(row.id))) return { error: { code: "23505" } };
      rows.forEach((row) => memory.rows.set(row.id, row)); return { error: null };
    },
    maybeSingle: async () => {
      const row = [...memory.rows.values()].find((row) => Object.entries(filters).every(([key, value]) => row[key as keyof typeof row] === value));
      if (!row) return { data: null, error: null };
      if (!write) return { data: { ...row }, error: null };
      memory.rows.delete(row.id); const next = { ...row, ...write }; memory.rows.set(next.id, next);
      return { data: { id: next.id }, error: null };
    },
  }; return query;
} }) }));
import { mutatePlatformSetting } from "./platform-setting-store";
beforeEach(() => { memory.rows.clear(); memory.filters = []; });
describe("bounded platform setting concurrency", () => {
  it("initializes a single queue when the first submissions arrive together", async () => {
    const append = (value: number) => mutatePlatformSetting("queue", (raw) => ({ value: JSON.stringify([...JSON.parse(raw), value]), result: value }));
    await Promise.all([append(1), append(2), append(3)]);
    const rows = [...memory.rows.values()].filter((row) => row.key === "queue");
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0].value).sort()).toEqual([1, 2, 3]);
  });
  it("keeps substantial legacy history intact with bounded URL filter values", async () => {
    const history = Array.from({ length: 100 }, (_, i) => ({ id: String(i), note: "Context ".repeat(1000) }));
    memory.rows.set("legacy-row", { id: "legacy-row", tenantId: "platform", key: "queue", value: JSON.stringify(history) });
    await mutatePlatformSetting("queue", (raw) => ({ value: JSON.stringify([...JSON.parse(raw), { id: "new" }]), result: true }));
    expect(memory.filters.every(([key, value]) => key !== "value" && value.length < 100)).toBe(true);
    expect(JSON.parse([...memory.rows.values()][0].value)).toHaveLength(101);
  });
});
