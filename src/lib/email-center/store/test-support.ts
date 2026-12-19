/**
 * Recording fake for the Supabase query builder, used by the store tests.
 * Every chained call is recorded on its query. Each awaited or terminal call
 * consumes the next queued result (default: { data: null, error: null }).
 */

export type FakeOp = { method: string; args: unknown[] };
export type FakeQuery = { table: string; ops: FakeOp[] };
export type FakeResult = { data?: unknown; error?: unknown; count?: number | null };
export type FakeRpcCall = { name: string; args: Record<string, unknown> };

const CHAIN_METHODS = [
  "select",
  "insert",
  "upsert",
  "update",
  "delete",
  "eq",
  "neq",
  "ilike",
  "in",
  "order",
  "limit",
] as const;

const WRITE_METHODS = ["insert", "upsert", "update"];

export type FakeSupabase = ReturnType<typeof createFakeSupabase>;

export function createFakeSupabase() {
  const queries: FakeQuery[] = [];
  const rpcs: FakeRpcCall[] = [];
  const queue: FakeResult[] = [];

  function next(): FakeResult {
    return queue.shift() ?? { data: null, error: null };
  }

  function settle(result: FakeResult) {
    return { data: result.data ?? null, error: result.error ?? null, count: result.count ?? null };
  }

  function from(table: string) {
    const query: FakeQuery = { table, ops: [] };
    queries.push(query);
    const chain: Record<string, unknown> = {};
    for (const method of CHAIN_METHODS) {
      chain[method] = (...args: unknown[]) => {
        query.ops.push({ method, args });
        return chain;
      };
    }
    chain.maybeSingle = async () => {
      query.ops.push({ method: "maybeSingle", args: [] });
      return settle(next());
    };
    chain.single = async () => {
      query.ops.push({ method: "single", args: [] });
      return settle(next());
    };
    chain.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(settle(next())).then(resolve, reject);
    return chain;
  }

  function rpc(name: string, args: Record<string, unknown>) {
    rpcs.push({ name, args });
    return {
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(settle(next())).then(resolve, reject),
    };
  }

  return {
    client: { from, rpc },
    queries,
    rpcs,
    enqueue(...results: FakeResult[]) {
      queue.push(...results);
    },
  };
}

export function queriesFor(fake: FakeSupabase, table: string): FakeQuery[] {
  return fake.queries.filter((query) => query.table === table);
}

/** Eq filters applied to a query, as [column, value] pairs. */
export function eqFilters(query: FakeQuery): Array<[string, unknown]> {
  return query.ops
    .filter((op) => op.method === "eq")
    .map((op) => [op.args[0], op.args[1]] as [string, unknown]);
}

/** The payload of the query's insert, upsert or update call. */
export function writePayload(query: FakeQuery | undefined): Record<string, unknown> | undefined {
  const op = query?.ops.find((candidate) => WRITE_METHODS.includes(candidate.method));
  return op?.args[0] as Record<string, unknown> | undefined;
}

/** The options passed to the query's upsert call (for example onConflict). */
export function writeOptions(query: FakeQuery | undefined): Record<string, unknown> | undefined {
  const op = query?.ops.find((candidate) => WRITE_METHODS.includes(candidate.method));
  return op?.args[1] as Record<string, unknown> | undefined;
}

export function hasWrite(query: FakeQuery | undefined): boolean {
  return Boolean(query?.ops.some((candidate) => WRITE_METHODS.includes(candidate.method)));
}
