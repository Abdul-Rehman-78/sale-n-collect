import "server-only";

import { after } from "next/server";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { currentMeterFrame, meterFrames, type MeterFrame, type MeterSample } from "@/lib/cpu-meter-frames";

/**
 * Opt-in CPU metering for the Vercel Fluid Active CPU investigation.
 *
 * Off unless CPU_METER=1 is set on the deployment, so production behaviour and cost are unchanged
 * by default. When on, `meterCpu` records Node CPU, Chromium child CPU, wall time, concurrency and
 * Supabase round trips for a labelled operation and writes it to "CpuMeterSample" (read "CpuMeterSummary").
 *
 * Two kinds of rows:
 * - Heavy operations (cpu >= CPU_METER_MIN_CPU_MS or wall >= CPU_METER_MIN_WALL_MS) get one row per call.
 * - Light operations are aggregated in memory per label and flushed every CPU_METER_AGGREGATE_MS
 *   (default 60 s, also by an unref'd timer so an idle instance still writes its last window) as one row
 *   with `calls` = the number of calls. High-frequency cheap work (session and permission reads, polls) is
 *   counted exactly. If the aggregate or queue caps are hit, the lost samples are written as a
 *   "meter:dropped" row instead of vanishing.
 *
 * Caveats worth knowing when reading the numbers:
 * - Node CPU is process-wide. On Fluid one instance serves several requests at once, so a sample
 *   with peakConcurrent > 1 also contains other requests' CPU. Trust peakConcurrent = 1 rows.
 * - Awaiting I/O (Supabase, PRAL, LLM calls) costs wall time but almost no CPU, so a slow label with
 *   a small cpuMs is not a CPU problem. `meta.db` counts the Supabase round trips under the operation.
 * - `nested = true` rows ran inside another metered operation. The summary view excludes them.
 * - Concurrency is counted per root operation. A nested operation shares its root's tracker, so nesting
 *   alone never makes a row look concurrent; peakConcurrent > 1 means another root ran at the same time.
 */

const ENABLED = process.env.CPU_METER === "1";
const MIN_CPU_MS = numberFromEnv("CPU_METER_MIN_CPU_MS", 5);
const MIN_WALL_MS = numberFromEnv("CPU_METER_MIN_WALL_MS", 250);
const AGGREGATE_FLUSH_MS = numberFromEnv("CPU_METER_AGGREGATE_MS", 60_000);
const MAX_QUEUE = 200;
const MAX_AGGREGATES = 500;

function numberFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export type CpuMeterHandle = {
  /** Extra CPU (ms) that Node cannot see, such as Chromium child processes. */
  addChildCpuMs(ms: number): void;
  /** Free-form context stored with the sample. Keep it small and free of personal data. */
  meta: Record<string, string | number | boolean | null>;
};

export type CpuMeterRow = {
  label: string;
  cpuMs: number;
  childCpuMs: number;
  wallMs: number;
  peakConcurrent: number;
  nested: boolean;
  ok: boolean;
  /** How many calls this row stands for. 1 for a single sample, more for an aggregated flush. */
  calls: number;
  deploymentId: string | null;
  meta: CpuMeterHandle["meta"];
};

type Aggregate = {
  row: CpuMeterRow;
  dbCalls: number;
  dbMs: number;
  errors: number;
};

const active = new Set<MeterSample>();
let queue: CpuMeterRow[] = [];
const aggregates = new Map<string, Aggregate>();
let lastAggregateFlushAt = Date.now();
let drainTimer: ReturnType<typeof setTimeout> | undefined;
let dropped = 0;
let lastWarnAt = 0;
const WARN_THROTTLE_MS = 5 * 60_000;

export function cpuMeterEnabled(): boolean {
  return ENABLED;
}

export function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Builds a row from raw measurements. Exported for tests. */
export function buildCpuMeterRow(input: {
  label: string;
  cpuMicros: number;
  childCpuMs: number;
  wallMs: number;
  peakConcurrent: number;
  nested: boolean;
  ok: boolean;
  meta: CpuMeterHandle["meta"];
  deploymentId?: string | null;
}): CpuMeterRow {
  return {
    label: input.label,
    cpuMs: roundMs(input.cpuMicros / 1000),
    childCpuMs: roundMs(Math.max(0, input.childCpuMs)),
    wallMs: roundMs(input.wallMs),
    peakConcurrent: Math.max(1, input.peakConcurrent),
    nested: input.nested,
    ok: input.ok,
    calls: 1,
    deploymentId: input.deploymentId ?? null,
    meta: input.meta,
  };
}

/** True when a single sample is heavy enough to be written on its own rather than aggregated. */
export function shouldRecord(row: Pick<CpuMeterRow, "cpuMs" | "childCpuMs" | "wallMs">): boolean {
  return row.cpuMs + row.childCpuMs >= MIN_CPU_MS || row.wallMs >= MIN_WALL_MS;
}

async function flush(): Promise<void> {
  if (!queue.length) return;
  const rows = queue;
  queue = [];
  try {
    const { error } = await getSupabaseServiceRole().from("CpuMeterSample").insert(rows);
    if (error) throw new Error(error.message);
  } catch (err) {
    // Metering must never break a request, and a transient blip must not blackhole it forever:
    // every flush() still attempts the insert, only the warning log is throttled.
    const now = Date.now();
    if (now - lastWarnAt >= WARN_THROTTLE_MS) {
      lastWarnAt = now;
      console.warn("[cpu-meter] could not write samples:", err instanceof Error ? err.message : err);
    }
  }
}

function pushRow(row: CpuMeterRow): void {
  if (queue.length >= MAX_QUEUE) {
    const evicted = queue.shift();
    dropped += evicted?.calls ?? 1;
  }
  queue.push(row);
}

function addToAggregate(row: CpuMeterRow, dbCalls: number, dbMs: number): void {
  const key = `${row.label}|${row.nested ? 1 : 0}|${row.peakConcurrent > 1 ? 1 : 0}`;
  const current = aggregates.get(key);
  if (!current) {
    if (aggregates.size >= MAX_AGGREGATES) {
      dropped += 1;
      return;
    }
    aggregates.set(key, { row: { ...row }, dbCalls, dbMs, errors: row.ok ? 0 : 1 });
    return;
  }
  current.row.calls += 1;
  current.row.cpuMs = roundMs(current.row.cpuMs + row.cpuMs);
  current.row.childCpuMs = roundMs(current.row.childCpuMs + row.childCpuMs);
  current.row.wallMs = roundMs(current.row.wallMs + row.wallMs);
  current.row.peakConcurrent = Math.max(current.row.peakConcurrent, row.peakConcurrent);
  current.dbCalls += dbCalls;
  current.dbMs += dbMs;
  if (!row.ok) current.errors += 1;
}

function drainAggregates(): void {
  lastAggregateFlushAt = Date.now();
  if (drainTimer) clearTimeout(drainTimer);
  drainTimer = undefined;
  for (const { row, dbCalls, dbMs, errors } of aggregates.values()) {
    // An aggregated flush may exceed MAX_QUEUE (that cap protects against failed writes piling up).
    queue.push({ ...row, ok: errors === 0, meta: { db: dbCalls, dbMs: roundMs(dbMs), errors, agg: true } });
  }
  aggregates.clear();
  if (dropped > 0) {
    queue.push({
      label: "meter:dropped",
      cpuMs: 0,
      childCpuMs: 0,
      wallMs: 0,
      peakConcurrent: 1,
      nested: false,
      ok: true,
      calls: dropped,
      deploymentId: process.env.VERCEL_DEPLOYMENT_ID ?? null,
      meta: { agg: true },
    });
    dropped = 0;
  }
}

/** Writes the pending aggregate window even when no further metered call arrives (idle instance). */
function scheduleDrain(): void {
  if (drainTimer) return;
  drainTimer = setTimeout(() => {
    drainTimer = undefined;
    drainAggregates();
    void flush();
  }, AGGREGATE_FLUSH_MS);
  drainTimer.unref?.();
}

function enqueue(row: CpuMeterRow, dbCalls: number, dbMs: number): void {
  if (shouldRecord(row)) pushRow(row);
  else {
    addToAggregate(row, dbCalls, dbMs);
    scheduleDrain();
  }
  if (Date.now() - lastAggregateFlushAt >= AGGREGATE_FLUSH_MS) drainAggregates();
  if (!queue.length) return;
  try {
    // Runs after the response is sent, so metering adds no latency.
    after(flush);
  } catch {
    // Outside a request scope (scripts, tests, background work).
    void flush();
  }
}

/**
 * Runs `run` and records the CPU it used. Returns whatever `run` returns and rethrows its errors.
 * With CPU_METER unset this is a plain call.
 */
export async function meterCpu<T>(label: string, run: (handle: CpuMeterHandle) => Promise<T>): Promise<T> {
  let childCpuMs = 0;
  const handle: CpuMeterHandle = {
    meta: {},
    addChildCpuMs(ms) {
      if (Number.isFinite(ms) && ms > 0) childCpuMs += ms;
    },
  };
  if (!ENABLED) return run(handle);

  const parent = currentMeterFrame();
  // Only root operations count toward concurrency; nested ones share their root's tracker.
  const sample: MeterSample = parent?.sample ?? { peak: 1 };
  const frame: MeterFrame = { label, parent, sample, dbCalls: 0, dbMs: 0 };
  if (!parent) {
    active.add(sample);
    for (const other of active) other.peak = Math.max(other.peak, active.size);
  }

  const cpuStart = process.cpuUsage();
  const wallStart = performance.now();
  let ok = true;
  try {
    return await meterFrames.run(frame, () => run(handle));
  } catch (err) {
    ok = false;
    throw err;
  } finally {
    const cpu = process.cpuUsage(cpuStart);
    const wallMs = performance.now() - wallStart;
    if (!parent) active.delete(sample);
    try {
      handle.meta.db = frame.dbCalls;
      handle.meta.dbMs = roundMs(frame.dbMs);
      enqueue(
        buildCpuMeterRow({
          label,
          cpuMicros: cpu.user + cpu.system,
          childCpuMs,
          wallMs,
          peakConcurrent: sample.peak,
          nested: parent !== undefined,
          ok,
          meta: handle.meta,
          deploymentId: process.env.VERCEL_DEPLOYMENT_ID ?? null,
        }),
        frame.dbCalls,
        frame.dbMs,
      );
    } catch {
      // Never let bookkeeping change the result of the operation.
    }
  }
}

/**
 * Counts a cache read as a zero-cost operation, so the summary shows how often each cache answered
 * ("cache:<name> hit") against how often it had to load ("cache:<name> miss"). Inert unless CPU_METER=1.
 */
export function cacheMeterHooks(name: string): { onHit: () => void; onMiss: () => void } {
  const count = (outcome: "hit" | "miss") => () => {
    if (!ENABLED) return;
    void meterCpu(`cache:${name} ${outcome}`, async () => undefined);
  };
  return { onHit: count("hit"), onMiss: count("miss") };
}

/**
 * Wraps a route handler: `export const GET = meterRoute("api:foo", async (request) => ...)`.
 * `label` may be a function of the handler arguments for catch-all routes that want one label per endpoint
 * (it must return from a small fixed set, never from raw URL segments).
 */
export function meterRoute<A extends unknown[]>(
  label: string | ((...args: A) => string | Promise<string>),
  handler: (...args: A) => Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args: A) =>
    meterCpu(typeof label === "string" ? label : await label(...args), async (handle) => {
      const response = await handler(...args);
      handle.meta.status = response.status;
      return response;
    });
}
