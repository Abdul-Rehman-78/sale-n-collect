export type MemoryCall = {
  table: string;
  kind: "findMany" | "count" | "create" | "update";
  where?: Record<string, unknown>;
  range?: { from: number; to: number };
  returned: number;
};

export type MemoryStore = {
  rows: Record<string, Record<string, unknown>[]>;
  calls: MemoryCall[];
  table: (name: string) => MemoryDbTable;
  reset: () => void;
  /** When set, a receivable with no collection invoice stays without one. */
  requireExplicitInvoices?: boolean;
};

export type MemoryDbTable = {
  findMany: (opts?: FindManyOpts) => Promise<Record<string, unknown>[]>;
  count: (opts?: CountOpts) => Promise<number>;
  findFirst: (opts?: { where?: Record<string, unknown> }) => Promise<Record<string, unknown> | null>;
  create: (opts: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  update: (opts: { where: { id: string }; data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  updateManyReturning: (opts: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<Record<string, unknown>[]>;
};

type FindManyOpts = {
  where?: Record<string, unknown>;
  range?: { from: number; to: number };
  take?: number;
  orderBy?: Record<string, "asc" | "desc">;
  search?: { columns: string[]; term: string };
  select?: string;
};

type CountOpts = { where?: Record<string, unknown>; search?: { columns: string[]; term: string } };

function matches(row: Record<string, unknown>, where?: Record<string, unknown>, search?: { columns: string[]; term: string }) {
  for (const [key, value] of Object.entries(where ?? {})) {
    if (value === undefined) continue;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const filter = value as {
        in?: unknown[];
        notIn?: unknown[];
        not?: unknown;
        contains?: string;
        gte?: string | number;
        lte?: string | number;
      };
      if (filter.in && !filter.in.includes(row[key])) return false;
      if (filter.notIn && filter.notIn.includes(row[key])) return false;
      if ("not" in filter && row[key] === filter.not) return false;
      if (filter.contains !== undefined && !String(row[key] ?? "").toLowerCase().includes(filter.contains.toLowerCase())) {
        return false;
      }
      if (filter.gte !== undefined && String(row[key] ?? "") < String(filter.gte)) return false;
      if (filter.lte !== undefined && String(row[key] ?? "") > String(filter.lte)) return false;
      continue;
    }
    if (row[key] !== value) return false;
  }
  if (search?.term) {
    const hay = search.columns.map((column) => String(row[column] ?? "")).join(" ").toLowerCase();
    if (!hay.includes(search.term.toLowerCase())) return false;
  }
  return true;
}

export class UniqueViolationError extends Error {
  code = "23505";
}

function cycleKeyCollision(rows: Record<string, unknown>[], data: Record<string, unknown>): boolean {
  const tenantId = data.tenantId;
  const receivableId = data.receivableId;
  const cycleKey = data.cycleKey;
  if (!tenantId || !receivableId || !cycleKey) return false;
  return rows.some(
    (row) => row.tenantId === tenantId && row.receivableId === receivableId && row.cycleKey === cycleKey,
  );
}

export function createMemoryStore(tableNames: string[]): MemoryStore {
  const rows: Record<string, Record<string, unknown>[]> = Object.fromEntries(tableNames.map((name) => [name, []]));
  const calls: MemoryCall[] = [];

  const table = (name: string): MemoryDbTable => ({
    async findMany(opts: FindManyOpts = {}) {
      let found = (rows[name] ?? []).filter((row) => matches(row, opts.where, opts.search));
      const [orderKey, orderDir] = Object.entries(opts.orderBy ?? {})[0] ?? [];
      if (orderKey) {
        found = [...found].sort(
          (left, right) =>
            String(left[orderKey] ?? "").localeCompare(String(right[orderKey] ?? "")) * (orderDir === "desc" ? -1 : 1),
        );
      }
      const result = opts.range ? found.slice(opts.range.from, opts.range.to + 1) : found.slice(0, opts.take);
      calls.push({ table: name, kind: "findMany", where: opts.where, range: opts.range, returned: result.length });
      return result.map((row) => ({ ...row }));
    },
    async count(opts: CountOpts = {}) {
      const found = (rows[name] ?? []).filter((row) => matches(row, opts.where, opts.search));
      calls.push({ table: name, kind: "count", where: opts.where, returned: found.length });
      return found.length;
    },
    async findFirst(opts: { where?: Record<string, unknown> } = {}) {
      const row = (await this.findMany(opts))[0];
      return row ? { ...row } : null;
    },
    async create({ data }: { data: Record<string, unknown> }) {
      if (name === "whatsAppBillingMessage" && cycleKeyCollision(rows[name] ?? [], data)) {
        throw new UniqueViolationError("duplicate cycle");
      }
      const row = { id: data.id ?? `new-${(rows[name] ?? []).length}`, ...data };
      rows[name].push(row);
      calls.push({ table: name, kind: "create", returned: 1 });
      return { ...row };
    },
    async update({ where, data }: { where: { id: string }; data: Record<string, unknown> }) {
      const row = (rows[name] ?? []).find((entry) => entry.id === where.id);
      if (!row) throw new Error("Missing test record");
      Object.assign(row, data);
      calls.push({ table: name, kind: "update", where: { id: where.id }, returned: 1 });
      return { ...row };
    },
    async updateManyReturning({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) {
      const matching = (rows[name] ?? []).filter((row) => matches(row, where));
      matching.forEach((row) => Object.assign(row, data));
      calls.push({ table: name, kind: "update", where, returned: matching.length });
      return matching.map((row) => ({ ...row }));
    },
  });

  return {
    rows,
    calls,
    table,
    reset() {
      for (const key of Object.keys(rows)) rows[key] = [];
      calls.length = 0;
    },
  };
}

export const BILLING_TABLES = [
  "receivable",
  "whatsAppBillingTemplate",
  "whatsAppBillingMessage",
  "whatsAppBillingAutomation",
  "collectionInvoice",
  "collectionParent",
  "collectionTaxReturn",
  "auditEvent",
] as const;
