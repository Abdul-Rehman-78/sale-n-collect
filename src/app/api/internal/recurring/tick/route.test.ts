import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const tick = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/lib/collections/recurring/scheduler", () => ({ runRecurringSchedulerTick: tick.run }));
vi.mock("@/lib/session-cookie-edge", () => ({ verifySessionCookieEdge: vi.fn(async () => null) }));

import { middleware } from "@/middleware";
import { POST, dynamic, maxDuration, runtime } from "./route";

const SECRET = "recurring-secret-for-tests-0123456789";

beforeEach(() => {
  vi.stubEnv("RECURRING_TICK_SECRET", SECRET);
  tick.run.mockReset().mockResolvedValue({
    today: "2026-12-05", dryRun: false, candidates: 0, generated: 0, sent: 0, skipped: 0, failed: 0, deferred: 0, items: [],
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("recurring tick route", () => {
  it("is a node, force-dynamic route with the 300 second budget", () => {
    expect(runtime).toBe("nodejs");
    expect(maxDuration).toBe(300);
    expect(dynamic).toBe("force-dynamic");
  });

  it("answers 401 to a caller without the bearer token", async () => {
    const res = await POST(new Request("https://erp.test/api/internal/recurring/tick", { method: "POST" }));
    expect(res.status).toBe(401);
    expect(tick.run).not.toHaveBeenCalled();
  });

  it("runs for the bearer token", async () => {
    const res = await POST(
      new Request("https://erp.test/api/internal/recurring/tick", {
        method: "POST",
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(tick.run).toHaveBeenCalledTimes(1);
  });

  it("is reachable without a login session: the middleware does not redirect it", async () => {
    const res = await middleware(
      new NextRequest("http://localhost:3000/api/internal/recurring/tick", { method: "POST" }),
    );
    expect(res.headers.get("location")).toBeNull();
    expect(res.status).not.toBe(307);
    expect(res.status).not.toBe(308);
  });

  it("is still protected when the path is not allow-listed (control)", async () => {
    const res = await middleware(new NextRequest("http://localhost:3000/api/internal/recurring/other", { method: "POST" }));
    expect(res.headers.get("location")).toMatch(/login/);
  });
});
