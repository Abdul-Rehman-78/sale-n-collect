import { beforeEach, describe, expect, it, vi } from "vitest";
import { cancelPendingRoute } from "./inbound-route-store";
import { createFakeSupabase, eqFilters, queriesFor, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

const TABLE = "EmailInboundRoute";

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
});

function routeRow(status: string, tenantId = "tenant-a") {
  return {
    id: "route-1",
    address: "ops@acme.test",
    tenantId,
    channel: "resend_org",
    active: status === "approved",
    requestStatus: status,
    requestedByEmail: "admin@acme.test",
    requestedAt: "2026-11-07T09:00:00+00:00",
    reviewedByEmail: "",
    reviewedAt: null,
    reviewReason: "",
    createdAt: "2026-11-07T09:00:00+00:00",
    updatedAt: "2026-11-07T09:00:00+00:00",
  };
}

describe("cancelPendingRoute", () => {
  it("removes the company's own pending request, conditional on tenant and status", async () => {
    fake.enqueue({ data: routeRow("pending") }, { data: [{ id: "route-1" }] });

    const result = await cancelPendingRoute("tenant-a", "route-1");

    expect(result).toEqual({ ok: true });
    const [, remove] = queriesFor(fake, TABLE);
    expect(remove.ops.map((op) => op.method)).toContain("delete");
    expect(eqFilters(remove)).toEqual(
      expect.arrayContaining([
        ["id", "route-1"],
        ["tenantId", "tenant-a"],
        ["requestStatus", "pending"],
      ]),
    );
  });

  it("refuses an approved route and deletes nothing", async () => {
    fake.enqueue({ data: routeRow("approved") });

    expect(await cancelPendingRoute("tenant-a", "route-1")).toEqual({ ok: false, reason: "not_pending" });
    const queries = queriesFor(fake, TABLE);
    expect(queries).toHaveLength(1);
    expect(queries[0].ops.some((op) => op.method === "delete")).toBe(false);
  });

  it("refuses a rejected or revoked route the same way", async () => {
    for (const status of ["rejected", "revoked"]) {
      fake = createFakeSupabase();
      state.client = fake.client;
      fake.enqueue({ data: routeRow(status) });
      expect(await cancelPendingRoute("tenant-a", "route-1")).toEqual({ ok: false, reason: "not_pending" });
    }
  });

  it("treats another company's route as not found and deletes nothing", async () => {
    fake.enqueue({ data: routeRow("pending", "tenant-b") });

    expect(await cancelPendingRoute("tenant-a", "route-1")).toEqual({ ok: false, reason: "not_found" });
    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("reports not_found when the route does not exist", async () => {
    fake.enqueue({ data: null });

    expect(await cancelPendingRoute("tenant-a", "missing")).toEqual({ ok: false, reason: "not_found" });
  });

  it("reports not_pending when the request was approved between the read and the delete", async () => {
    fake.enqueue({ data: routeRow("pending") }, { data: [] });

    expect(await cancelPendingRoute("tenant-a", "route-1")).toEqual({ ok: false, reason: "not_pending" });
  });

  it("rejects a blank route id before touching the table", async () => {
    await expect(cancelPendingRoute("tenant-a", "  ")).rejects.toThrow("route id is required");
    expect(queriesFor(fake, TABLE)).toHaveLength(0);
  });
});
