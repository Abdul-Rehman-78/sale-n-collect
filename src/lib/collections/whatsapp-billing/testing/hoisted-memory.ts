import { vi } from "vitest";

const state = vi.hoisted(() => {
  const BILLING_TABLES = [
    "receivable",
    "whatsAppBillingTemplate",
    "whatsAppBillingMessage",
    "whatsAppBillingAutomation",
    "collectionInvoice",
    "collectionParent",
    "collectionTaxReturn",
    "receivableStatusHistory",
    "auditEvent",
  ] as const;
  const rows: Record<string, Record<string, unknown>[]> = Object.fromEntries(BILLING_TABLES.map((name) => [name, []]));
  const flags = { requireExplicitInvoices: false };

  /** Billing sends need a final invoice. Tests that assert the missing-invoice path opt out. */
  function ensureFinalInvoices(where?: Record<string, unknown>) {
    if (flags.requireExplicitInvoices) return;
    const idFilter = where?.receivableId;
    const ids = idFilter && typeof idFilter === "object" && "in" in idFilter
      ? (idFilter as { in?: unknown[] }).in
      : undefined;
    if (!Array.isArray(ids)) return;
    const tenantId = where?.tenantId;
    const existing = new Set(
      (rows.collectionInvoice ?? [])
        .filter((row) => tenantId === undefined || row.tenantId === tenantId)
        .map((row) => row.receivableId),
    );
    for (const id of ids) {
      if (existing.has(id)) continue;
      const receivable = (rows.receivable ?? []).find((row) => row.id === id && (tenantId === undefined || row.tenantId === tenantId));
      if (!receivable) continue;
      rows.collectionInvoice.push({
        id: `synthetic-${String(tenantId ?? "tenant")}-${String(id)}`,
        tenantId: tenantId ?? receivable.tenantId,
        receivableId: id,
        invoiceNo: String(receivable.referenceNo ?? `COL-${String(id)}`),
        status: "final",
        createdAt: "2026-10-03T00:00:00.000Z",
        mergedIntoId: null,
      });
      existing.add(id);
    }
  }
  const calls: {
    table: string;
    kind: "findMany" | "count" | "create" | "update";
    where?: Record<string, unknown>;
    range?: { from: number; to: number };
    returned: number;
  }[] = [];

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

  const table = (name: string) => ({
    async findMany(opts: {
      where?: Record<string, unknown>;
      range?: { from: number; to: number };
      take?: number;
      orderBy?: Record<string, "asc" | "desc">;
      search?: { columns: string[]; term: string };
    } = {}) {
      if (name === "collectionInvoice") ensureFinalInvoices(opts.where);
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
    async count(opts: { where?: Record<string, unknown>; search?: { columns: string[]; term: string } } = {}) {
      const found = (rows[name] ?? []).filter((row) => matches(row, opts.where, opts.search));
      calls.push({ table: name, kind: "count", where: opts.where, returned: found.length });
      return found.length;
    },
    async findFirst(opts: { where?: Record<string, unknown> } = {}) {
      const row = (await this.findMany(opts))[0];
      return row ? { ...row } : null;
    },
    async create({ data }: { data: Record<string, unknown> }) {
      if (name === "whatsAppBillingTemplate") {
        const dup = (rows[name] ?? []).some((row) => row.tenantId === data.tenantId && row.name === data.name);
        if (dup) {
          const err = new Error("duplicate template name 23505");
          throw err;
        }
      }
      if (name === "whatsAppBillingMessage") {
        const dup = (rows[name] ?? []).some(
          (row) =>
            row.tenantId === data.tenantId && row.receivableId === data.receivableId && row.cycleKey === data.cycleKey,
        );
        if (dup) {
          const err = new Error("duplicate cycle");
          (err as Error & { code: string }).code = "23505";
          throw err;
        }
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

  const memory = {
    rows,
    calls,
    table,
    get requireExplicitInvoices() { return flags.requireExplicitInvoices; },
    set requireExplicitInvoices(value: boolean) { flags.requireExplicitInvoices = value; },
    reset() {
      flags.requireExplicitInvoices = false;
      for (const key of Object.keys(rows)) rows[key] = [];
      calls.length = 0;
    },
  };

  return { memory, BILLING_TABLES: [...BILLING_TABLES] };
});

export function getBillingTestHarness() {
  return state;
}

export function billingDbMockExports() {
  const { memory, BILLING_TABLES } = state;
  return {
    db: Object.fromEntries(BILLING_TABLES.map((name) => [name, memory.table(name)])),
  };
}
