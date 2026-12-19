import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionStateRow } from "@/lib/email-center/contracts";
import { createConnectionStateStore } from "./connection-state-store";
import { createFakeSupabase, eqFilters, queriesFor, writeOptions, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const TABLE = "EmailConnectionState";

function stateRow(overrides: Partial<ConnectionStateRow> = {}): ConnectionStateRow {
  return {
    tenantId: "tenant-a",
    connectionKey: "resend_send",
    capabilities: ["send"],
    active: true,
    health: "ready",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "fp",
    redactedIdentity: "re_****",
    outboundIdentityEmail: "billing@acme.test",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: "2026-11-07T10:00:00.000Z",
    deliveryInboxEmail: "",
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [{ id: "dns", status: "passed", checkedAt: "2026-11-07T10:00:00.000Z" }],
    lastVerifiedAt: "2026-11-07T10:00:00.000Z",
    updatedByEmail: "admin@acme.test",
    updatedAt: "2026-11-07T10:00:00.000Z",
    ...overrides,
  };
}

describe("connection state store reads", () => {
  it("reads one connection scoped by tenantId and connectionKey", async () => {
    fake.enqueue({
      data: {
        ...stateRow(),
        capabilities: ["send", "not_a_capability"],
        health: "bogus",
        diagnosticStages: [{ id: "dns", status: "passed", message: "ok", checkedAt: "2026-11-07T10:00:00+00:00" }],
        outboundIdentityVerifiedAt: "2026-11-07T10:00:00+00:00",
      },
    });

    const row = await createConnectionStateStore().getConnectionState("tenant-a", "resend_send");

    expect(eqFilters(queriesFor(fake, TABLE)[0])).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["connectionKey", "resend_send"],
      ]),
    );
    expect(row?.capabilities).toEqual(["send"]);
    expect(row?.health).toBe("not_configured");
    expect(row?.diagnosticStages).toEqual([
      { id: "dns", status: "passed", message: "ok", checkedAt: "2026-11-07T10:00:00.000Z" },
    ]);
  });

  it("returns null when the connection does not exist", async () => {
    expect(await createConnectionStateStore().getConnectionState("tenant-a", "smtp_send")).toBeNull();
  });

  it("lists every connection of one tenant", async () => {
    fake.enqueue({ data: [stateRow(), stateRow({ connectionKey: "gmail_send", active: false })] });

    const rows = await createConnectionStateStore().listConnectionStates("tenant-a");

    expect(eqFilters(queriesFor(fake, TABLE)[0])).toContainEqual(["tenantId", "tenant-a"]);
    expect(rows.map((row) => row.connectionKey)).toEqual(["resend_send", "gmail_send"]);
  });
});

describe("connection state store writes", () => {
  it("upserts on (tenantId, connectionKey) and keeps the diagnostic stages as an array", async () => {
    await createConnectionStateStore().upsertConnectionState(stateRow({ active: false, health: "needs_verification" }));

    const [query] = queriesFor(fake, TABLE);
    const payload = writePayload(query) ?? {};
    expect(writeOptions(query)).toEqual({ onConflict: "tenantId,connectionKey" });
    expect(payload).toMatchObject({ tenantId: "tenant-a", connectionKey: "resend_send", health: "needs_verification" });
    expect(payload.diagnosticStages).toEqual([{ id: "dns", status: "passed", checkedAt: "2026-11-07T10:00:00.000Z" }]);
  });

  it("activates a send route through the atomic Postgres function", async () => {
    await createConnectionStateStore().activateSendRoute("tenant-a", "resend_send");

    expect(fake.rpcs).toEqual([
      {
        name: "email_activate_send_route",
        args: { p_tenant: "tenant-a", p_connection_key: "resend_send" },
      },
    ]);
  });

  it("surfaces the database refusal when the target is not ready", async () => {
    fake.enqueue({ error: { message: "email connection resend_send is not ready (health: degraded)", code: "55000" } });

    await expect(createConnectionStateStore().activateSendRoute("tenant-a", "resend_send")).rejects.toThrow(
      "not ready",
    );
  });

  it("refuses a blank tenant before calling the function", async () => {
    await expect(createConnectionStateStore().activateSendRoute(" ", "resend_send")).rejects.toThrow(
      "tenantId is required",
    );
    expect(fake.rpcs).toHaveLength(0);
  });
});
