import "server-only";

import { after } from "next/server";

/**
 * Schedules non-blocking background work after the HTTP response is sent.
 * Uses Next.js `after()` inside a request scope so serverless instances stay alive
 * until the task completes, and falls back to a fire-and-forget microtask in scripts/tests.
 */
export function scheduleBackground(fn: () => Promise<unknown> | unknown): void {
  const run = async () => {
    try {
      await fn();
    } catch {
      // Best-effort background work must never surface unhandled rejections.
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
