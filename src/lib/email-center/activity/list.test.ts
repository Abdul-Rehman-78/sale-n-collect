import { describe, expect, it } from "vitest";

import {
  ACTIVITY_PAGE_SIZE,
  clampActivityLimit,
  decodeActivityCursor,
  encodeActivityCursor,
  listActivity,
  type ActivityDb,
} from "./list";

type Call = { method: string; args: unknown[] };

/** Chainable fake of the Supabase query builder. Awaiting it resolves to `result`. */
function fakeClient(result: { data: unknown; error: { message: string } | null }) {
  const calls: Call[] = [];
  const tables: string[] = [];
  const builder: Record<string, unknown> = {};
  const chain = (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  for (const method of ["select", "eq", "order", "or"]) builder[method] = chain(method);
  builder.limit = (...args: unknown[]) => {
    calls.push({ method: "limit", args });
    return Promise.resolve(result);
  };
  const client = {
    from: (table: string) => {
      tables.push(table);
      return builder;
    },
  } as unknown as ActivityDb;
  return { client, calls, tables };
}

function ledgerRow(id: string, createdAt: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    direction: "outbound",
    lane: "manual",
    purpose: "document",
    connectionKey: "managed_send",
    status: "sent",
    fromEmail: "billing@acme.pk",
    toEmails: ["buyer@example.com"],
    subject: "Invoice SI-0001",
    errorCode: "",
    createdAt,
    sentAt: createdAt,
    ...extra,
  };
}

describe("listActivity", () => {
  it("always filters by the explicit tenant and orders newest first", async () => {
    const { client, calls, tables } = fakeClient({ data: [], error: null });
    await listActivity("tenant_a", {}, client);

    expect(tables).toEqual(["EmailMessage"]);
    expect(calls).toContainEqual({ method: "eq", args: ["tenantId", "tenant_a"] });
    expect(calls).toContainEqual({ method: "order", args: ["createdAt", { ascending: false }] });
    expect(calls).toContainEqual({ method: "order", args: ["id", { ascending: false }] });
  });

  it("requests one extra row to detect a next page, using the 25-row default", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    await listActivity("tenant_a", {}, client);
    expect(calls.at(-1)).toEqual({ method: "limit", args: [ACTIVITY_PAGE_SIZE + 1] });
  });

  it("returns a cursor when more rows exist and drops the extra row", async () => {
    const rows = Array.from({ length: 26 }, (_, index) =>
      ledgerRow(`msg_${index}`, `2026-11-07T10:${String(59 - index).padStart(2, "0")}:00.000Z`),
    );
    const { client } = fakeClient({ data: rows, error: null });
    const page = await listActivity("tenant_a", {}, client);

    expect(page.rows).toHaveLength(25);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeActivityCursor(page.nextCursor)).toEqual({
      createdAt: "2026-11-07T10:35:00.000Z",
      id: "msg_24",
    });
  });

  it("returns no cursor on the last page", async () => {
    const { client } = fakeClient({ data: [ledgerRow("msg_1", "2026-11-07T10:00:00.000Z")], error: null });
    const page = await listActivity("tenant_a", {}, client);
    expect(page.nextCursor).toBeNull();
    expect(page.rows[0]).toMatchObject({ id: "msg_1", direction: "outbound", status: "sent" });
  });

  it("applies a keyset filter when a valid cursor is supplied", async () => {
    const cursor = encodeActivityCursor({ createdAt: "2026-11-07T10:00:00.000Z", id: "msg_9" });
    const { client, calls } = fakeClient({ data: [], error: null });
    await listActivity("tenant_a", { cursor }, client);

    const orCall = calls.find((call) => call.method === "or");
    expect(orCall).toBeDefined();
    expect(String(orCall?.args[0])).toContain('createdAt.lt."2026-11-07T10:00:00.000Z"');
    expect(String(orCall?.args[0])).toContain('id.lt."msg_9"');
  });

  it("ignores a tampered cursor instead of putting it into the filter", async () => {
    const forged = Buffer.from(
      JSON.stringify({ c: '2026-11-07T10:00:00Z"),(id.eq.1', i: "x" }),
      "utf8",
    ).toString("base64url");
    const { client, calls } = fakeClient({ data: [], error: null });
    await listActivity("tenant_a", { cursor: forged }, client);
    expect(calls.some((call) => call.method === "or")).toBe(false);
  });

  it("flags a failed outbound row with a transient code as retryable only", async () => {
    const { client } = fakeClient({
      data: [
        ledgerRow("msg_a", "2026-11-07T10:02:00.000Z", { status: "failed", errorCode: "EMAIL_TRANSPORT_FAILED" }),
        ledgerRow("msg_b", "2026-11-07T10:01:00.000Z", { status: "failed", errorCode: "SCOPE_MISSING" }),
        ledgerRow("msg_c", "2026-11-07T10:00:00.000Z", { direction: "inbound", status: "received" }),
      ],
      error: null,
    });
    const page = await listActivity("tenant_a", {}, client);
    expect(page.rows.map((row) => row.retryable)).toEqual([true, false, false]);
  });

  it("throws a readable error when the query fails", async () => {
    const { client } = fakeClient({ data: null, error: { message: "permission denied" } });
    await expect(listActivity("tenant_a", {}, client)).rejects.toThrow("load email activity: permission denied");
  });

  it("rejects an empty tenant id", async () => {
    const { client } = fakeClient({ data: [], error: null });
    await expect(listActivity("  ", {}, client)).rejects.toThrow("requires a tenantId");
  });
});

describe("cursor and limit helpers", () => {
  it("round-trips a cursor and rejects malformed input", () => {
    const cursor = { createdAt: "2026-11-07T10:00:00.123+00:00", id: "msg_1" };
    expect(decodeActivityCursor(encodeActivityCursor(cursor))).toEqual(cursor);
    expect(decodeActivityCursor("not-base64-json")).toBeNull();
    expect(decodeActivityCursor(null)).toBeNull();
  });

  it("clamps page sizes to 1..100 and defaults invalid values to 25", () => {
    expect(clampActivityLimit(undefined)).toBe(25);
    expect(clampActivityLimit(0)).toBe(1);
    expect(clampActivityLimit(500)).toBe(100);
    expect(clampActivityLimit(Number.NaN)).toBe(25);
  });
});
