import { beforeEach, describe, expect, it, vi } from "vitest";

const partyUpdate = vi.fn(async (_input?: unknown) => ({}));
const documents = new Map<string, { id: string; tenantId: string; partyId: string; type: string; status: string; cancelled: boolean; number: string; date: string; grandTotal: number }>();

vi.mock("@/lib/db", () => ({
  db: {
    party: {
      findFirst: async () => ({
        id: "party-1",
        tenantId: "tenant-a",
        kind: "customer",
        name: "Acme Traders",
        phone: "",
      }),
      update: (input: unknown) => partyUpdate(input),
    },
    document: {
      findFirst: async ({ where }: { where: { id: string } }) => documents.get(where.id) ?? null,
      findMany: async () => [],
    },
    receivable: { findMany: async () => [] },
  },
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }),
}));

vi.mock("@/lib/superadmin/message-template-grants", () => ({
  assertMessageTemplateGrant: async () => undefined,
}));

const resolveAccount = vi.fn();
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: (...args: unknown[]) => resolveAccount(...args),
}));

const approval = vi.fn();
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: (...args: unknown[]) => approval(...args),
  getMetaTemplateApprovalForWaba: async () => ({ state: "approved" }),
}));

vi.mock("@/lib/document-email/send-document-email", () => ({
  loadDocumentPdfAttachment: async (_type: string, doc: { number: string }) => ({
    filename: `${doc.number}.pdf`,
    content: Buffer.from("%PDF"),
  }),
}));

const upload = vi.fn();
vi.mock("@/lib/whatsapp/upload-media", () => ({
  uploadWhatsAppDocument: (...args: unknown[]) => upload(...args),
}));

import { sendPartyWhatsAppDocuments } from "@/lib/whatsapp/party-document-send";

function posted(id: string, status = "posted") {
  documents.set(id, {
    id,
    tenantId: "tenant-a",
    partyId: "party-1",
    type: "sale_invoice",
    status,
    cancelled: false,
    number: id.toUpperCase(),
    date: "2026-10-22",
    grandTotal: 1000,
  });
}

beforeEach(() => {
  documents.clear();
  partyUpdate.mockClear();
  upload.mockReset();
  upload.mockResolvedValue({ ok: true, mediaId: "media-1" });
  resolveAccount.mockReset();
  resolveAccount.mockResolvedValue({
    status: "ready",
    source: "platform",
    accessToken: "token",
    phoneNumberId: "123456",
    wabaId: null,
    tenantId: "tenant-a",
  });
  approval.mockReset();
  approval.mockResolvedValue({ state: "approved" });
});

describe("sendPartyWhatsAppDocuments", () => {
  it("rejects more than 25 documents before saving the phone", async () => {
    const result = await sendPartyWhatsAppDocuments({
      tenantId: "tenant-a",
      partyId: "party-1",
      phone: "03001234567",
      documentIds: Array.from({ length: 26 }, (_, index) => `doc-${index}`),
    });
    expect(result).toEqual({ ok: false, message: "Select at most 25 documents." });
    expect(partyUpdate).not.toHaveBeenCalled();
  });

  it("saves the phone and continues after one document fails", async () => {
    posted("a");
    posted("b");
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const filename = body.template.components[0].parameters[0].document.filename as string;
      if (filename.startsWith("A")) {
        return new Response(JSON.stringify({ error: { code: 131026 } }), { status: 400 });
      }
      return new Response(JSON.stringify({ messages: [{ id: "wamid.B" }] }), { status: 200 });
    });
    const result = await sendPartyWhatsAppDocuments({
      tenantId: "tenant-a",
      partyId: "party-1",
      phone: "03001234567",
      documentIds: ["a", "b"],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(partyUpdate).toHaveBeenCalledWith({ where: { id: "party-1" }, data: { phone: "+923001234567" } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.results.map((row) => row.status)).toEqual(["failed", "sent"]);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("does not send when the template is not approved", async () => {
    approval.mockResolvedValue({ state: "not_found" });
    posted("a");
    const fetchImpl = vi.fn();
    const result = await sendPartyWhatsAppDocuments({
      tenantId: "tenant-a",
      partyId: "party-1",
      phone: "03001234567",
      documentIds: ["a"],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({
      ok: false,
      code: "not_approved",
      message: "erp_party_document must be approved on this WhatsApp account.",
    });
    expect(partyUpdate).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not fall back when the company account is not ready", async () => {
    resolveAccount.mockResolvedValue({ status: "skipped", reason: "company_not_ready" });
    posted("a");
    const result = await sendPartyWhatsAppDocuments({
      tenantId: "tenant-a",
      partyId: "party-1",
      phone: "03001234567",
      documentIds: ["a"],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe("This company's WhatsApp account is not ready.");
    expect(partyUpdate).not.toHaveBeenCalled();
  });

  it("skips a document that is no longer posted and still sends the next one", async () => {
    posted("a", "draft");
    posted("b");
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.B" }] }), { status: 200 }));
    const result = await sendPartyWhatsAppDocuments({
      tenantId: "tenant-a",
      partyId: "party-1",
      phone: "03001234567",
      documentIds: ["a", "b"],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.results.map((row) => row.status)).toEqual(["skipped", "sent"]);
  });
});
