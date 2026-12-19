import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailMessageRow } from "@/lib/email-center/contracts";
import { createMessageStore } from "./message-store";
import { EmailStoreError, isUniqueViolation } from "./shared";
import { createFakeSupabase, eqFilters, queriesFor, writePayload, type FakeSupabase } from "./test-support";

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

const TABLE = "EmailMessage";

const ROW: EmailMessageRow = {
  id: "msg-1",
  tenantId: "tenant-a",
  direction: "outbound",
  lane: "manual",
  purpose: "document",
  connectionKey: "resend_send",
  provider: "resend",
  status: "queued",
  fromEmail: "billing@acme.test",
  toEmails: ["buyer@example.com"],
  ccEmails: ["cc@example.com"],
  bccEmails: [],
  subject: "Invoice SI-1",
  providerMessageId: "",
  rfcMessageId: "<a@acme.test>",
  inReplyTo: "",
  referencesHeader: "",
  externalMessageId: "",
  idempotencyKey: "doc-1-send",
  domainType: "sale_invoice",
  domainId: "SI-1",
  usedPlatformFallback: false,
  errorCode: "",
  errorMessage: "",
  sentByUserId: "u1",
  sentAt: null,
  statusUpdatedAt: "2026-11-07T10:00:00.000Z",
  createdAt: "2026-11-07T10:00:00.000Z",
};

describe("message store", () => {
  it("finds a message by idempotency key scoped to the tenant", async () => {
    fake.enqueue({ data: { ...ROW, toEmails: ["buyer@example.com"], sentAt: "2026-11-07T10:01:00+00:00" } });

    const found = await createMessageStore().findByIdempotencyKey("tenant-a", "doc-1-send");

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["idempotencyKey", "doc-1-send"],
      ]),
    );
    expect(found?.toEmails).toEqual(["buyer@example.com"]);
    expect(found?.sentAt).toBe("2026-11-07T10:01:00.000Z");
  });

  it("does not query for a blank idempotency key", async () => {
    expect(await createMessageStore().findByIdempotencyKey("tenant-a", "  ")).toBeNull();
    expect(fake.queries).toHaveLength(0);
  });

  it("inserts a ledger row with its arrays and timestamps", async () => {
    await createMessageStore().insertMessage(ROW);

    const payload = writePayload(queriesFor(fake, TABLE)[0]) ?? {};
    expect(payload).toMatchObject({
      id: "msg-1",
      tenantId: "tenant-a",
      toEmails: ["buyer@example.com"],
      ccEmails: ["cc@example.com"],
      sentAt: null,
      statusUpdatedAt: "2026-11-07T10:00:00.000Z",
    });
  });

  it("reports a duplicate idempotency key as a unique violation", async () => {
    fake.enqueue({ error: { code: "23505", message: "duplicate key value violates unique constraint" } });

    let thrown: unknown;
    try {
      await createMessageStore().insertMessage(ROW);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(EmailStoreError);
    expect(isUniqueViolation(thrown)).toBe(true);
  });

  it("updates status only on the given tenant's row", async () => {
    await createMessageStore().updateMessageStatus("tenant-a", "msg-1", {
      status: "bounced",
      errorCode: "EMAIL_TRANSPORT_FAILED",
      sentAt: "2026-11-07T10:02:00.000Z",
    });

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["id", "msg-1"],
      ]),
    );
    const payload = writePayload(query) ?? {};
    expect(payload).toMatchObject({
      status: "bounced",
      errorCode: "EMAIL_TRANSPORT_FAILED",
      sentAt: "2026-11-07T10:02:00.000Z",
    });
    expect(payload).not.toHaveProperty("providerMessageId");
    expect(payload).toHaveProperty("statusUpdatedAt");
  });

  it("lists a domain thread scoped by tenant and domain, capped at 200 rows", async () => {
    fake.enqueue({ data: [ROW] });

    const rows = await createMessageStore().listForDomain("tenant-a", { domainType: "sale_invoice", domainId: "SI-1" }, 999);

    const [query] = queriesFor(fake, TABLE);
    expect(eqFilters(query)).toEqual(
      expect.arrayContaining([
        ["tenantId", "tenant-a"],
        ["domainType", "sale_invoice"],
        ["domainId", "SI-1"],
      ]),
    );
    expect(query.ops).toContainEqual({ method: "limit", args: [200] });
    expect(rows).toHaveLength(1);
  });

  it("refuses a blank tenant on every method", async () => {
    const store = createMessageStore();
    await expect(store.findByIdempotencyKey("", "k")).rejects.toThrow("tenantId is required");
    await expect(store.listForDomain(" ", { domainType: "x", domainId: "y" }, 10)).rejects.toThrow(
      "tenantId is required",
    );
    expect(fake.queries).toHaveLength(0);
  });
});
