import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  updated: [] as { where: unknown; data: Record<string, unknown> }[],
  failNext: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/format", () => ({ nowIso: () => "2026-12-11T10:00:00.000Z" }));
vi.mock("@/lib/db", () => ({
  db: {
    whatsAppBillingMessage: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (state.failNext) throw new Error("column documentId does not exist");
        state.created.push(data);
        return data;
      },
      update: async (args: { where: unknown; data: Record<string, unknown> }) => {
        state.updated.push(args);
        return args.data;
      },
    },
  },
}));

import { DOCUMENT_SEND_TRIGGER, recordDocumentSend } from "./document-send-log";

const base = {
  tenantId: "tenant-a",
  documentType: "sale_invoice",
  documentId: "doc-1",
  documentNumber: "SI-0001",
  partyName: "Alpha",
  phone: "+923001234567",
};

describe("recordDocumentSend", () => {
  beforeEach(() => {
    state.created = [];
    state.updated = [];
    state.failNext = false;
  });

  it("logs an accepted send as sent with its message id", async () => {
    await recordDocumentSend({ ...base, ok: true, wamid: "wamid.1", actor: "Sam" });
    expect(state.created).toHaveLength(1);
    expect(state.created[0]).toMatchObject({
      trigger: DOCUMENT_SEND_TRIGGER,
      documentKind: "sale_invoice",
      documentId: "doc-1",
      invoiceNo: "SI-0001",
      receivableId: null,
      templateId: null,
      status: "sent",
      providerMessageId: "wamid.1",
      error: "",
      triggeredBy: "Sam",
    });
  });

  it("logs a failed send with a redacted error so it can be retried", async () => {
    await recordDocumentSend({ ...base, ok: false, error: "Rejected: access_token=SECRET123 bad" });
    expect(state.created[0]).toMatchObject({ status: "failed", providerMessageId: "" });
    expect(String(state.created[0].error)).not.toContain("SECRET123");
  });

  it("updates the same history row on a retry instead of adding a second one", async () => {
    await recordDocumentSend({ ...base, ok: true, wamid: "wamid.2", existingLogId: "log-1" });
    expect(state.created).toHaveLength(0);
    expect(state.updated).toHaveLength(1);
    expect(state.updated[0].where).toEqual({ id: "log-1" });
    expect(state.updated[0].data).toMatchObject({ status: "sent", providerMessageId: "wamid.2", error: "" });
  });

  it("never throws, so an accepted send is not turned into a failure when history cannot be written", async () => {
    state.failNext = true;
    await expect(recordDocumentSend({ ...base, ok: true, wamid: "wamid.3" })).resolves.toBeUndefined();
  });
});
