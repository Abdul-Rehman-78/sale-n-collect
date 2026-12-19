import "server-only";

import { bearerTokenFrom, secretsMatch } from "@/lib/email-center/lifecycle/tick";
import {
  runRecurringSchedulerTick,
  type TickOptions,
  type TickResult,
} from "@/lib/collections/recurring/scheduler";

/**
 * HTTP entry for the daily recurring-billing job. pg_cron (via pg_net) posts here only when the database gate
 * says something is due (see recurring_billing_tick_invoke).
 *
 *   503  RECURRING_TICK_SECRET is not set on the server
 *   401  bearer token missing or wrong
 *   500  the tick itself failed (details go to the server log, never to the caller)
 *   200  { ok: true, ...counts, items } — per-item failures are reported in the body, not as an HTTP error
 *
 * `?dryRun=1` (or `{"dryRun": true}`) lists what would run without generating or sending anything.
 */

export type RecurringTickRunner = (options: TickOptions) => Promise<TickResult>;

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

function positiveInt(value: unknown): number | undefined {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : undefined;
}

export async function handleRecurringTick(
  request: Request,
  runner: RecurringTickRunner = runRecurringSchedulerTick,
): Promise<Response> {
  const expected = process.env.RECURRING_TICK_SECRET?.trim() ?? "";
  if (!expected) return json({ ok: false, error: "tick_not_configured" }, 503);

  const provided = bearerTokenFrom(request.headers.get("authorization"));
  if (!provided || !secretsMatch(provided, expected)) return json({ ok: false, error: "unauthorized" }, 401);

  const url = new URL(request.url);
  const body = (await request.json().catch(() => ({}))) as { dryRun?: unknown; limit?: unknown } | null;
  const dryRun = url.searchParams.get("dryRun") === "1" || body?.dryRun === true;
  const limit = positiveInt(url.searchParams.get("limit")) ?? positiveInt(body?.limit);

  try {
    const result = await runner({ dryRun, limit });
    return json({ ok: true, ...result }, 200);
  } catch (error) {
    console.error("[recurring-tick] failed", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "tick_failed" }, 500);
  }
}
