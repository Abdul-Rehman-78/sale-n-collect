import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  attachmentInserts: [] as Record<string, unknown>[],
  messageUpserts: [] as Record<string, unknown>[],
  storageUploads: [] as { path: string; size: number }[],
  adjustCalls: [] as { tenantId: string; category: string; deltaBytes: number; deltaFiles: number }[],
  attachmentInsertErrors: [] as Array<{ code?: string; message?: string } | null>,
}));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinitionForWaba: vi.fn(async () => null),
}));

vi.mock("@/lib/storage-quota/server", () => ({
  adjustCompanyFileStorageBytes: vi.fn(
    async (tenantId: string, category: string, deltaBytes: number, deltaFiles = 0) => {
      state.adjustCalls.push({ tenantId, category, deltaBytes, deltaFiles });
    },
  ),
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Buffer) => {
          state.storageUploads.push({ path, size: bytes.length });
          return { data: { path }, error: null };
        },
      }),
    },
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => ({
          data: table === "WhatsAppConversation" ? { id: "conv-1" } : null,
          error: null,
        }),
        single: async () => ({ data: { id: "conv-1" }, error: null }),
        insert: async (row: Record<string, unknown>) => {
          if (table === "WhatsAppInboxAttachment") {
            state.attachmentInserts.push(row);
            const error = state.attachmentInsertErrors.shift() ?? null;
            return { data: error ? null : row, error };
          }
          return { data: row, error: null };
        },
        upsert: (row: Record<string, unknown>) => {
          if (table === "WhatsAppInboxMessage") {
            state.messageUpserts.push(row);
          }
          return {
            select: () => ({
              single: async () => ({ data: { id: "conv-1" }, error: null }),
            }),
            then: (resolve: (value: unknown) => unknown) =>
              Promise.resolve(resolve({ data: null, error: null })),
          };
        },
        update: () => builder,
      };
      return builder;
    },
  }),
}));

import { recordBusinessSend } from "./record-outbound";

describe("recordBusinessSend", () => {
  beforeEach(() => {
    state.attachmentInserts = [];
    state.messageUpserts = [];
    state.storageUploads = [];
    state.adjustCalls = [];
    state.attachmentInsertErrors = [];
  });

  it("stores pointer-only attachments with zero whatsapp-inbox upload when attachmentSource is provided", async () => {
    const pdf = Buffer.from("%PDF-1.4 collection invoice bytes");
    await recordBusinessSend({
      source: "own",
      tenantId: "tenant-a",
      phoneNumberId: "phone-1",
      to: "+923001234567",
      wamid: "wamid.123",
      payload: { template: { name: "erp_party_document_first_notice" } },
      text: "COL-100",
      pdf,
      filename: "COL-100_Alpha.pdf",
      mediaId: "meta-media-1",
      attachmentSource: {
        kind: "collection_invoice",
        ref: {
          collectionInvoiceId: "inv-1",
          receivableId: "rcv-1",
          invoiceNo: "COL-100",
          partyName: "Alpha",
        },
      },
    });

    expect(state.storageUploads).toHaveLength(0);
    expect(state.adjustCalls).toHaveLength(0);
    expect(state.attachmentInserts).toHaveLength(1);
    expect(state.attachmentInserts[0]).toMatchObject({
      tenantId: "tenant-a",
      phoneNumberId: "phone-1",
      storagePath: "",
      mime: "application/pdf",
      filename: "COL-100_Alpha.pdf",
      size: 0,
      state: "ready",
      sourceKind: "collection_invoice",
      sourceRef: {
        collectionInvoiceId: "inv-1",
        receivableId: "rcv-1",
        invoiceNo: "COL-100",
        partyName: "Alpha",
      },
    });
    expect(state.messageUpserts).toHaveLength(1);
    expect((state.messageUpserts[0].payload as Record<string, unknown>).attachmentId).toBe(
      state.attachmentInserts[0].id,
    );
  });

  it("uploads raw PDFs without attachmentSource (e.g., fixture tests)", async () => {
    const pdf = Buffer.from("%PDF-1.4 fixture");
    await recordBusinessSend({
      source: "own",
      tenantId: "tenant-a",
      phoneNumberId: "phone-1",
      to: "+923001234567",
      wamid: "wamid.456",
      payload: { template: { name: "erp_document_pdf" } },
      text: "Fixture",
      pdf,
      filename: "fixture.pdf",
      mediaId: "meta-media-2",
    });

    expect(state.storageUploads).toHaveLength(1);
    expect(state.adjustCalls).toEqual([
      {
        tenantId: "tenant-a",
        category: "whatsappMediaBytes",
        deltaBytes: pdf.length,
        deltaFiles: 1,
      },
    ]);
    expect(state.attachmentInserts[0]).toMatchObject({
      size: pdf.length,
      state: "ready",
    });
    expect(String(state.attachmentInserts[0].storagePath)).toContain("tenant-a/phone-1/");
  });

  it("falls back to uploading the raw PDF when sourceKind/sourceRef columns are missing (pre-migration)", async () => {
    state.attachmentInsertErrors = [
      { message: "Could not find the 'sourceKind' column of 'WhatsAppInboxAttachment' in the schema cache" },
      null,
    ];
    const pdf = Buffer.from("%PDF-1.4 collection invoice bytes");
    await recordBusinessSend({
      source: "own",
      tenantId: "tenant-a",
      phoneNumberId: "phone-1",
      to: "+923001234567",
      wamid: "wamid.789",
      payload: { template: { name: "erp_party_document_first_notice" } },
      text: "COL-100",
      pdf,
      filename: "COL-100_Alpha.pdf",
      mediaId: "meta-media-3",
      attachmentSource: {
        kind: "collection_invoice",
        ref: { collectionInvoiceId: "inv-1", receivableId: "rcv-1" },
      },
    });

    expect(state.attachmentInserts).toHaveLength(2);
    expect(state.storageUploads).toHaveLength(1);
    expect(state.adjustCalls).toEqual([
      { tenantId: "tenant-a", category: "whatsappMediaBytes", deltaBytes: pdf.length, deltaFiles: 1 },
    ]);
    expect(state.attachmentInserts[1]).toMatchObject({ storagePath: state.storageUploads[0].path, size: pdf.length });
    expect(state.messageUpserts).toHaveLength(1);
  });

  it("does not mistake an unrelated schema-cache error for a missing sourceKind/sourceRef column", async () => {
    state.attachmentInsertErrors = [{ message: "permission denied for schema cache" }];
    const pdf = Buffer.from("%PDF-1.4 collection invoice bytes");
    await recordBusinessSend({
      source: "own",
      tenantId: "tenant-a",
      phoneNumberId: "phone-1",
      to: "+923001234567",
      wamid: "wamid.999",
      payload: { template: { name: "erp_party_document_first_notice" } },
      text: "COL-100",
      pdf,
      filename: "COL-100_Alpha.pdf",
      mediaId: "meta-media-4",
      attachmentSource: {
        kind: "collection_invoice",
        ref: { collectionInvoiceId: "inv-1", receivableId: "rcv-1" },
      },
    });

    // The unrelated error is not treated as a missing-column signal, so no legacy fallback
    // upload is attempted and the whole record is dropped (recordBusinessSend never throws).
    expect(state.attachmentInserts).toHaveLength(1);
    expect(state.storageUploads).toHaveLength(0);
    expect(state.messageUpserts).toHaveLength(0);
  });

  it("records platform-number sends so a company on the shared number sees what it sent", async () => {
    await recordBusinessSend({
      source: "platform",
      tenantId: "tenant-a",
      phoneNumberId: "platform-phone",
      to: "+923001234567",
      wamid: "wamid.platform",
      payload: { template: { name: "erp_party_document" } },
      text: "Alpha · Sale invoice · SI-1",
      attachmentSource: {
        kind: "erp_document",
        ref: { documentType: "sale_invoice", documentId: "doc-1", partyName: "Alpha" },
      },
    });
    expect(state.messageUpserts).toHaveLength(1);
    expect(state.messageUpserts[0]).toMatchObject({
      tenantId: "tenant-a",
      phoneNumberId: "platform-phone",
      providerMessageId: "wamid.platform",
      direction: "outbound",
      status: "sent",
    });
    expect(state.attachmentInserts[0]).toMatchObject({ sourceKind: "erp_document", storagePath: "" });
    expect(state.storageUploads).toHaveLength(0);
  });

  it("ignores any other account source", async () => {
    await recordBusinessSend({
      source: "something_else",
      tenantId: "tenant-a",
      phoneNumberId: "phone-1",
      to: "+923001234567",
      wamid: "wamid.other",
      payload: { template: { name: "erp_party_document" } },
      text: "x",
    });
    expect(state.messageUpserts).toHaveLength(0);
  });
});
