import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  approveRoute,
  createInboundRouteStore,
  rejectRoute,
  requestRoute,
  revokeRoute,
} from "./inbound-route-store";
import { createFakeSupabase, eqFilters, queriesFor, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

const LIVE_INDEX_ERROR = {
  code: "23505",
  message: 'duplicate key value violates unique constraint "email_inbound_route_live_address_key"',
};

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const TABLE = "EmailInboundRoute";

function routeRow(status: string, overrides: Record<string, unknown> = {}) {
  return {
    id: "route-1",
    address: "ops@acme.test",
    tenantId: "tenant-a",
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
    ...overrides,
  };
}

describe("inbound route lookup", () => {
  it("matches only approved and active routes, case-insensitively", async () => {
    fake.enqueue({ data: [{ tenantId: "tenant-a", channel: "resend_org" }] });

    const route = await createInboundRouteStore().findApprovedRouteForAddress("  Ops@Acme.TEST ");

    const [query] = queriesFor(fake, TABLE);
    expect(query.ops).toContainEqual({ method: "ilike", args: ["address", "ops@acme.test"] });
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["requestStatus", "approved"],
        ["active", true],
      ]),
    );
    expect(route).toEqual({ tenantId: "tenant-a", channel: "resend_org" });
  });

  it("escapes LIKE wildcards in the address so it matches literally", async () => {
    await createInboundRouteStore().findApprovedRouteForAddress("a_b%@x.test");

    const [query] = queriesFor(fake, TABLE);
    expect(query.ops).toContainEqual({ method: "ilike", args: ["address", "a\\_b\\%@x.test"] });
  });

  it("returns null when no approved route holds the address", async () => {
    expect(await createInboundRouteStore().findApprovedRouteForAddress("nobody@acme.test")).toBeNull();
  });
});

describe("requestRoute", () => {
  it("inserts a pending, inactive request for the tenant", async () => {
    fake.enqueue({ data: routeRow("pending") });

    const result = await requestRoute("tenant-a", "Ops@Acme.test", "resend_org", "admin@acme.test");

    const payload = writePayload(queriesFor(fake, TABLE)[0]) ?? {};
    expect(payload).toMatchObject({
      address: "ops@acme.test",
      tenantId: "tenant-a",
      channel: "resend_org",
      requestStatus: "pending",
      active: false,
      requestedByEmail: "admin@acme.test",
    });
    expect(typeof payload.id).toBe("string");
    expect(result.ok).toBe(true);
  });

  it("returns a typed conflict when a live route already holds the address", async () => {
    fake.enqueue({ error: LIVE_INDEX_ERROR });

    const result = await requestRoute("tenant-a", "ops@acme.test", "resend_org", "admin@acme.test");

    expect(result).toEqual({ ok: false, reason: "address_in_use" });
  });

  it("rethrows unrelated database errors", async () => {
    fake.enqueue({ error: { code: "08006", message: "connection lost" } });
    await expect(requestRoute("tenant-a", "ops@acme.test", "imap", "a@acme.test")).rejects.toThrow(
      "connection lost",
    );
  });

  it("rejects an invalid address or channel without writing", async () => {
    expect(await requestRoute("tenant-a", "not-an-email", "resend_org", "a@acme.test")).toEqual({
      ok: false,
      reason: "invalid_address",
    });
    expect(
      await requestRoute("tenant-a", "ops@acme.test", "carrier_pigeon" as never, "a@acme.test"),
    ).toEqual({ ok: false, reason: "invalid_channel" });
    expect(fake.queries).toHaveLength(0);
  });
});

describe("route review transitions", () => {
  it("approves a pending route and activates it", async () => {
    fake.enqueue({ data: routeRow("pending") }, { data: [routeRow("approved")] });

    const result = await approveRoute("route-1", "superadmin@salesandcollect.com");

    const [, update] = queriesFor(fake, TABLE);
    expect(eqFilters(update)).toEqual(
      expect.arrayContaining([
        ["id", "route-1"],
        ["requestStatus", "pending"],
      ]),
    );
    expect(writePayload(update)).toMatchObject({
      requestStatus: "approved",
      active: true,
      reviewedByEmail: "superadmin@salesandcollect.com",
    });
    expect(result.ok).toBe(true);
  });

  it("refuses to approve a route that is not pending", async () => {
    fake.enqueue({ data: routeRow("approved") });

    expect(await approveRoute("route-1", "superadmin@salesandcollect.com")).toEqual({
      ok: false,
      reason: "invalid_transition",
    });
    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("reports not_found for an unknown route", async () => {
    expect(await approveRoute("missing", "superadmin@salesandcollect.com")).toEqual({ ok: false, reason: "not_found" });
  });

  it("reports invalid_transition when a concurrent reviewer moved the route first", async () => {
    fake.enqueue({ data: routeRow("pending") }, { data: [] });

    expect(await approveRoute("route-1", "superadmin@salesandcollect.com")).toEqual({
      ok: false,
      reason: "invalid_transition",
    });
  });

  it("rejects a pending route with a required reason", async () => {
    fake.enqueue({ data: routeRow("pending") }, { data: [routeRow("rejected", { reviewReason: "Not our domain" })] });

    const result = await rejectRoute("route-1", "superadmin@salesandcollect.com", " Not our domain ");

    const [, update] = queriesFor(fake, TABLE);
    expect(writePayload(update)).toMatchObject({
      requestStatus: "rejected",
      active: false,
      reviewReason: "Not our domain",
    });
    expect(result.ok).toBe(true);
  });

  it("requires a reason to reject, and checks it before reading the route", async () => {
    expect(await rejectRoute("route-1", "superadmin@salesandcollect.com", "   ")).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(fake.queries).toHaveLength(0);
  });

  it("refuses to reject an approved route", async () => {
    fake.enqueue({ data: routeRow("approved") });

    expect(await rejectRoute("route-1", "superadmin@salesandcollect.com", "Too late")).toEqual({
      ok: false,
      reason: "invalid_transition",
    });
  });

  it("revokes an approved route and deactivates it", async () => {
    fake.enqueue({ data: routeRow("approved") }, { data: [routeRow("revoked")] });

    const result = await revokeRoute("route-1", "superadmin@salesandcollect.com", "Abuse report");

    const [, update] = queriesFor(fake, TABLE);
    expect(eqFilters(update)).toContainEqual(["requestStatus", "approved"]);
    expect(writePayload(update)).toMatchObject({ requestStatus: "revoked", active: false, reviewReason: "Abuse report" });
    expect(result.ok).toBe(true);
  });

  it("refuses to revoke a route that is only pending", async () => {
    fake.enqueue({ data: routeRow("pending") });

    expect(await revokeRoute("route-1", "superadmin@salesandcollect.com", "Abuse report")).toEqual({
      ok: false,
      reason: "invalid_transition",
    });
    expect(queriesFor(fake, TABLE)).toHaveLength(1);
  });

  it("requires a reason to revoke", async () => {
    expect(await revokeRoute("route-1", "superadmin@salesandcollect.com", "")).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(fake.queries).toHaveLength(0);
  });
});
