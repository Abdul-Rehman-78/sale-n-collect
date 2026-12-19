import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-operation frames for the CPU meter (src/lib/cpu-meter.ts), kept in their own module so the
 * Supabase clients can count round trips without importing the meter (which imports the clients).
 *
 * Each metered operation pushes a frame. A Supabase request adds one to the innermost frame and to
 * every parent, so a top-level row shows the round trips of everything that ran under it.
 */

/** Concurrency tracker shared by a root operation and every operation nested under it. */
export type MeterSample = { peak: number };

export type MeterFrame = {
  label: string;
  parent: MeterFrame | undefined;
  sample: MeterSample;
  dbCalls: number;
  dbMs: number;
};

export const meterFrames = new AsyncLocalStorage<MeterFrame>();

export function currentMeterFrame(): MeterFrame | undefined {
  return meterFrames.getStore();
}

/** Counts one database round trip of `ms` wall time against the running operation and its parents. */
export function recordDbCall(ms: number): void {
  for (let frame = meterFrames.getStore(); frame; frame = frame.parent) {
    frame.dbCalls += 1;
    frame.dbMs += ms;
  }
}

/**
 * A fetch that reports each request to the meter. Passed to the Supabase clients only when
 * CPU_METER=1, so the default path is the stock fetch.
 */
export const countingFetch: typeof fetch = (input, init) => {
  const started = performance.now();
  return globalThis.fetch(input, init).finally(() => recordDbCall(performance.now() - started));
};
