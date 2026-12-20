import { describe, expect, it, vi } from "vitest";

const listConnectionStates = vi.fn();
const queries: { table: string; calls: [string, ...unknown[]][] }[] = [];
let queryResult: { data: unknown; error: unknown } = { data: [], error: null };

vi.mock("server-only", () => ({}));
vi.mock("./server", () => ({ mailboxActor: vi.fn() }));
vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({ connections: { listConnectionStates } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from(table: string) {
      const entry = { table, calls: [] as [string, ...unknown[]][] };
      queries.push(entry);
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "or", "order", "limit", "maybeSingle"]) {
        chain[method] = (...args: unknown[]) => {
          entry.calls.push([method, ...args]);
          return method === "limit" || method === "maybeSingle" ? Promise.resolve(queryResult) : chain;
        };
      }
      return chain;
    },
  }),
}));

import {
  listPlatformSent,
  loadPlatformSentMessage,
  platformSentSnapshot,
  sanitizeSentHtml,
  toMailboxMessage,
  usesPlatformEmail,
} from "./platform-sent";

const ACTOR = { userId: "u1", tenantId: "acme", role: "admin" };

function raw(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    subject: `Invoice ${id}`,
    fromEmail: "hi@platform.test",
    toEmails: ["buyer@example.test"],
    ccEmails: [],
    status: "delivered",
    errorCode: "",
    bodyText: "Dear buyer",
    createdAt: "2026-12-14T10:00:00.000Z",
    sentAt: "2026-12-14T10:00:01.000Z",
    ...overrides,
  };
}

function eqs(index = queries.length - 1) {
  return queries[index]!.calls.filter(([m]) => m === "eq").map(([, c, v]) => [c, v]);
}

describe("usesPlatformEmail", () => {
  const row = (overrides: Record<string, unknown>) => ({
    tenantId: "acme",
    connectionKey: "resend_send",
    capabilities: ["send"],
    active: true,
    ...overrides,
  });

  it("is true when the company has no active send route", async () => {
    listConnectionStates.mockResolvedValue([row({ active: false })]);
    expect(await usesPlatformEmail("acme")).toBe(true);
    listConnectionStates.mockResolvedValue([]);
    expect(await usesPlatformEmail("acme")).toBe(true);
  });

  it("is false when the company has an active send route, ready or not", async () => {
    listConnectionStates.mockResolvedValue([row({})]);
    expect(await usesPlatformEmail("acme")).toBe(false);
  });

  it("ignores another company's route and receive-only rows", async () => {
    listConnectionStates.mockResolvedValue([row({ tenantId: "other" }), row({ capabilities: ["receive"] })]);
    expect(await usesPlatformEmail("acme")).toBe(true);
  });
});

describe("listPlatformSent", () => {
  it("scopes to the actor's company, outbound, platform route and customer lanes", async () => {
    queryResult = { data: [raw("m1")], error: null };
    await listPlatformSent(ACTOR);
    const query = queries.at(-1)!;
    expect(query.table).toBe("EmailMessage");
    expect(eqs()).toEqual([
      ["tenantId", "acme"],
      ["direction", "outbound"],
      ["usedPlatformFallback", true],
    ]);
    expect(query.calls).toContainEqual(["in", "lane", ["manual", "automation"]]);
  });

  it("returns a cursor only when another page exists", async () => {
    queryResult = { data: [raw("m3"), raw("m2"), raw("m1")], error: null };
    const page = await listPlatformSent(ACTOR, { limit: 2 });
    expect(page.rows.map((r) => r.id)).toEqual(["m3", "m2"]);
    expect(page.nextCursor).toEqual(expect.any(String));
    queryResult = { data: [raw("m1")], error: null };
    expect((await listPlatformSent(ACTOR, { limit: 2 })).nextCursor).toBeNull();
  });

  it("strips filter delimiters from a search term", async () => {
    queryResult = { data: [], error: null };
    await listPlatformSent(ACTOR, { q: 'a,b)"%_{x}' });
    const or = queries.at(-1)!.calls.find(([m]) => m === "or")!;
    // Delimiters in the term cannot add filters: only the two intended clauses remain.
    expect(or[1]).toBe("subject.ilike.%a b x%,toEmails.cs.{abx}");
  });

  it("ignores a tampered cursor", async () => {
    queryResult = { data: [], error: null };
    await listPlatformSent(ACTOR, { cursor: "not-a-cursor" });
    expect(queries.at(-1)!.calls.some(([m]) => m === "or")).toBe(false);
  });

  it("fails closed with a generic message on a storage error", async () => {
    queryResult = { data: null, error: { message: "relation x does not exist" } };
    await expect(listPlatformSent(ACTOR)).rejects.toThrow("Email storage is unavailable.");
  });
});

describe("loadPlatformSentMessage", () => {
  it("scopes the single read to the company and sanitises the body", async () => {
    queryResult = { data: raw("m1", { bodyHtml: '<p>Hi</p><script>alert(1)</script><a href="javascript:x()">x</a>' }), error: null };
    const message = await loadPlatformSentMessage(ACTOR, "m1");
    expect(eqs()).toEqual(expect.arrayContaining([["tenantId", "acme"], ["id", "m1"], ["usedPlatformFallback", true]]));
    expect(message?.html).toContain("<p>Hi</p>");
    expect(message?.html).not.toMatch(/script|javascript:/);
  });

  it("rejects malformed ids without querying", async () => {
    const before = queries.length;
    expect(await loadPlatformSentMessage(ACTOR, "a' or '1'='1")).toBeNull();
    expect(queries.length).toBe(before);
  });

  it("returns null when the row is not found", async () => {
    queryResult = { data: null, error: null };
    expect(await loadPlatformSentMessage(ACTOR, "missing")).toBeNull();
  });
});

describe("toMailboxMessage / snapshot", () => {
  it("maps a ledger row to a sent message with status and failure copy", async () => {
    queryResult = { data: [raw("m1", { status: "failed", errorCode: "AUTH_EXPIRED" })], error: null };
    const snap = await platformSentSnapshot(ACTOR);
    expect(snap.sendOnly).toBe(true);
    expect(snap.accounts).toHaveLength(1);
    expect(snap.accounts[0]).toMatchObject({ canSend: false, name: "Amekit Sales and Collect Email" });
    expect(snap.messages[0]).toMatchObject({
      folder: "sent",
      toEmails: ["buyer@example.test"],
      html: "",
      snippet: "Dear buyer",
      delivery: { status: "failed", error: expect.stringContaining("Sign-in expired") },
    });
  });

  it("marks rows without a stored body (sent before bodies were kept)", () => {
    const message = toMailboxMessage(
      {
        id: "m1",
        subject: "Invoice m1",
        fromEmail: "hi@platform.test",
        toEmails: ["buyer@example.test"],
        ccEmails: [],
        status: "sent",
        errorCode: "",
        bodyText: "",
        bodyHtml: "",
        attachments: [],
        rfcMessageId: "",
        createdAt: "2026-12-14T10:00:00.000Z",
        sentAt: null,
      },
      { withBody: true },
    );
    expect(message.contentStored).toBe(false);
  });
});

describe("sanitizeSentHtml", () => {
  it("keeps layout markup and drops executable content", () => {
    const out = sanitizeSentHtml('<table><tr><td style="color:red">x</td></tr></table><img src="javascript:alert(1)" onerror="x()">');
    expect(out).toContain("<td");
    expect(out).not.toMatch(/javascript:|onerror/);
  });
});
