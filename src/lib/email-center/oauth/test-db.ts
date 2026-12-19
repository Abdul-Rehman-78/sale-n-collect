/**
 * In-memory stand-in for the Supabase query builder, used by the Gmail OAuth tests.
 * Supports the chain the OAuth modules use: select, insert, upsert, update, delete with eq / lt
 * filters, maybeSingle, and select after a write (returning rows). Failures can be injected per
 * table and operation.
 */

import type { EmailDb } from "@/lib/email-center/store/shared";

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
export type DbOp = "select" | "insert" | "upsert" | "update" | "delete";

export type DbCall = { table: string; op: DbOp; payload?: unknown };

export type FakeDb = {
  /** Pass as the optional client argument, or mock getSupabaseServiceRole to return it. */
  client: EmailDb;
  tables: Tables;
  calls: DbCall[];
  /** The next matching operation returns this error instead of running. */
  failNext(table: string, op: DbOp, message?: string): void;
};

type Result = { data: unknown; error: { message: string } | null };
type Filter = (row: Row) => boolean;

type QueryState = {
  op: DbOp;
  payload: unknown;
  filters: Filter[];
  returning: boolean;
  onConflict: string[];
};

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function createFakeDb(seed: Tables = {}): FakeDb {
  const tables: Tables = {};
  for (const [name, rows] of Object.entries(seed)) {
    tables[name] = rows.map((row) => clone(row));
  }
  const calls: DbCall[] = [];
  const failures: Array<{ table: string; op: DbOp; message: string }> = [];

  function rowsOf(table: string): Row[] {
    if (!tables[table]) tables[table] = [];
    return tables[table];
  }

  function execute(table: string, query: QueryState): Result {
    calls.push({ table, op: query.op, payload: query.payload });
    const failureIndex = failures.findIndex((item) => item.table === table && item.op === query.op);
    if (failureIndex >= 0) {
      const [failure] = failures.splice(failureIndex, 1);
      return { data: null, error: { message: failure.message } };
    }

    const rows = rowsOf(table);
    const matches = (row: Row) => query.filters.every((filter) => filter(row));

    switch (query.op) {
      case "select":
        return { data: rows.filter(matches).map((row) => clone(row)), error: null };
      case "insert": {
        const payloads = Array.isArray(query.payload) ? query.payload : [query.payload];
        const inserted = payloads.map((payload) => clone(payload as Row));
        rows.push(...inserted);
        return { data: query.returning ? inserted.map((row) => clone(row)) : null, error: null };
      }
      case "upsert": {
        const incoming = clone(query.payload as Row);
        const index = rows.findIndex((row) => query.onConflict.every((key) => row[key] === incoming[key]));
        if (index >= 0) {
          rows[index] = { ...rows[index], ...incoming };
        } else {
          rows.push(incoming);
        }
        return { data: null, error: null };
      }
      case "update": {
        const affected = rows.filter(matches);
        for (const row of affected) Object.assign(row, clone(query.payload as Row));
        return { data: query.returning ? affected.map((row) => clone(row)) : null, error: null };
      }
      case "delete": {
        const affected = rows.filter(matches);
        for (const row of affected) rows.splice(rows.indexOf(row), 1);
        return { data: query.returning ? affected.map((row) => clone(row)) : null, error: null };
      }
    }
  }

  function from(table: string) {
    const query: QueryState = { op: "select", payload: undefined, filters: [], returning: false, onConflict: [] };
    const run = (): Result => execute(table, query);

    const builder = {
      select(columns?: string) {
        // After a write, select() asks for the affected rows back. Otherwise it is a plain read.
        void columns;
        if (query.op !== "select") query.returning = true;
        return builder;
      },
      insert(payload: unknown) {
        query.op = "insert";
        query.payload = payload;
        return builder;
      },
      upsert(payload: unknown, options?: { onConflict?: string }) {
        query.op = "upsert";
        query.payload = payload;
        query.onConflict = options?.onConflict ? options.onConflict.split(",") : ["id"];
        return builder;
      },
      update(payload: unknown) {
        query.op = "update";
        query.payload = payload;
        return builder;
      },
      delete() {
        query.op = "delete";
        return builder;
      },
      eq(column: string, value: unknown) {
        query.filters.push((row) => row[column] === value);
        return builder;
      },
      lt(column: string, value: string) {
        query.filters.push((row) => typeof row[column] === "string" && (row[column] as string) < value);
        return builder;
      },
      maybeSingle() {
        const result = run();
        const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data;
        return Promise.resolve({ data, error: result.error });
      },
      then(resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    client: { from } as unknown as EmailDb,
    tables,
    calls,
    failNext(table, op, message = "injected failure") {
      failures.push({ table, op, message });
    },
  };
}
