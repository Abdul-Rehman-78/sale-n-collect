import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/collections/recurring/scheduler", () => ({ runRecurringSchedulerTick: vi.fn() }));

import { handleRecurringTick } from "./tick-handler";
import type { TickResult } from "./scheduler";

const SECRET = "recurring-secret-for-tests-0123456789";

const RESULT: TickResult = {
  today: "2026-12-05", dryRun: false, candidates: 2, generated: 1, sent: 1, skipped: 0, failed: 0, deferred: 0,
  items: [{ kind: "generate", tenantId: "acme", planId: "p1", runId: "r1", status: "generated", message: "COL-1 generated." }],
};

const runner = vi.fn();

function req(opts: { auth?: string; query?: string; body?: unknown } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.auth !== undefined) headers.authorization = opts.auth;
  return new Request(`https://erp.test/api/internal/recurring/tick${opts.query ?? ""}`, {
    method: "POST",
    headers,
    body: opts.body === undefined ? "{}" : JSON.stringify(opts.body),
  });
}

beforeEach(() => {
  vi.stubEnv("RECURRING_TICK_SECRET", SECRET);
  runner.mockReset().mockResolvedValue(RESULT);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("recurring tick handler", () => {
  it("returns 503 when the secret is not configured, and never runs", async () => {
    vi.stubEnv("RECURRING_TICK_SECRET", "");
    const res = await handleRecurringTick(req({ auth: `Bearer ${SECRET}` }), runner);
    expect(res.status).toBe(503);
    expect(runner).not.toHaveBeenCalled();
  });

  it("does not fall back to the email tick secret", async () => {
    vi.stubEnv("RECURRING_TICK_SECRET", "");
    vi.stubEnv("EMAIL_TICK_SECRET", SECRET);
    const res = await handleRecurringTick(req({ auth: `Bearer ${SECRET}` }), runner);
    expect(res.status).toBe(503);
    expect(runner).not.toHaveBeenCalled();
  });

  it.each([
    ["no header", undefined],
    ["empty bearer", "Bearer "],
    ["wrong scheme", `Basic ${SECRET}`],
    ["wrong token", "Bearer not-the-secret"],
    ["the token with a suffix", `Bearer ${SECRET}x`],
  ])("returns 401 for %s, and never runs", async (_label, auth) => {
    const res = await handleRecurringTick(req({ auth }), runner);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "unauthorized" });
    expect(runner).not.toHaveBeenCalled();
  });

  it("runs the tick with the right token and returns the counts", async () => {
    const res = await handleRecurringTick(req({ auth: `Bearer ${SECRET}` }), runner);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ ok: true, generated: 1, sent: 1, candidates: 2 });
    expect(runner).toHaveBeenCalledWith({ dryRun: false, limit: undefined });
  });

  it("passes dryRun from the query string or the body", async () => {
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, query: "?dryRun=1" }), runner);
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, body: { dryRun: true } }), runner);
    expect(runner).toHaveBeenNthCalledWith(1, { dryRun: true, limit: undefined });
    expect(runner).toHaveBeenNthCalledWith(2, { dryRun: true, limit: undefined });
  });

  it("only treats an explicit true as a dry run", async () => {
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, body: { dryRun: "yes" } }), runner);
    expect(runner).toHaveBeenCalledWith({ dryRun: false, limit: undefined });
  });

  it("accepts a positive integer limit and ignores nonsense", async () => {
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, query: "?limit=10" }), runner);
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, body: { limit: 5 } }), runner);
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, query: "?limit=-3" }), runner);
    await handleRecurringTick(req({ auth: `Bearer ${SECRET}`, body: { limit: "lots" } }), runner);
    expect(runner.mock.calls.map((c) => c[0].limit)).toEqual([10, 5, undefined, undefined]);
  });

  it("copes with an empty or invalid body", async () => {
    const bad = new Request("https://erp.test/api/internal/recurring/tick", {
      method: "POST",
      headers: { authorization: `Bearer ${SECRET}` },
      body: "not json",
    });
    expect((await handleRecurringTick(bad, runner)).status).toBe(200);
    const empty = new Request("https://erp.test/api/internal/recurring/tick", {
      method: "POST",
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect((await handleRecurringTick(empty, runner)).status).toBe(200);
  });

  it("returns 500 without leaking the error when the tick throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    runner.mockRejectedValue(new Error("connect ECONNREFUSED db.internal:5432 password=hunter2"));
    const res = await handleRecurringTick(req({ auth: `Bearer ${SECRET}` }), runner);
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: false, error: "tick_failed" });
    expect(text).not.toMatch(/hunter2|ECONNREFUSED/);
    expect(log).toHaveBeenCalled();
  });
});
