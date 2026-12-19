import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isDocumentWhatsAppAllowed,
  sendDocumentWhatsApp,
  sendDocumentWhatsAppWithFixturePdf,
  whatsappDocumentPdfFixtureBytes,
} from "./send-document";
import { buildDocumentPdfPayload } from "./templates";

vi.mock("@/lib/superadmin/message-template-grants", () => ({
  assertMessageTemplateGrant: vi.fn(),
}));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: vi.fn(),
  getMetaTemplateApprovalForWaba: vi.fn(),
}));

vi.mock("@/lib/whatsapp/upload-media", () => ({
  uploadWhatsAppDocument: vi.fn(),
}));

const resolveCompanyWhatsAppSendingAccount = vi.fn();
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: (...args: unknown[]) => resolveCompanyWhatsAppSendingAccount(...args),
}));

vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: vi.fn(),
}));

import { assertMessageTemplateGrant } from "@/lib/superadmin/message-template-grants";
import { getMetaTemplateApproval, getMetaTemplateApprovalForWaba } from "@/lib/whatsapp/meta-message-templates";
import { uploadWhatsAppDocument } from "@/lib/whatsapp/upload-media";

const TO = "+923001234567";
const FIXTURE_PDF = Buffer.from("%PDF-1.4 fixture");

describe("whatsappDocumentPdfFixtureBytes", () => {
  it("builds a real one-page PDF", () => {
    const pdf = whatsappDocumentPdfFixtureBytes("Sample SI-0024");
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("xref");
    expect(text).toContain("%%EOF");
    expect(text).toContain("Sample SI-0024");
    expect(pdf.length).toBeGreaterThan(200);
  });
});

describe("isDocumentWhatsAppAllowed", () => {
  it("allows commercial print document types", () => {
    expect(isDocumentWhatsAppAllowed("sale_invoice")).toBe(true);
    expect(isDocumentWhatsAppAllowed("purchase_order")).toBe(true);
  });

  it("rejects payment_reminder", () => {
    expect(isDocumentWhatsAppAllowed("payment_reminder")).toBe(false);
  });
});

describe("buildDocumentPdfPayload", () => {
  it("uses a document header and named body parameters", () => {
    const payload = buildDocumentPdfPayload({
      to: TO,
      templateName: "erp_document_pdf",
      mediaId: "media_123",
      filename: "SI-0024_Acme.pdf",
      label: "Tax invoice",
      documentNumber: "SI-0024",
      companyName: "Acme Traders (Pvt.) Ltd.",
      totalFormatted: "PKR 1,250,000",
    });

    expect(payload.template.components).toEqual([
      {
        type: "header",
        parameters: [
          {
            type: "document",
            document: { id: "media_123", filename: "SI-0024_Acme.pdf" },
          },
        ],
      },
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "document_label", text: "Tax invoice" },
          { type: "text", parameter_name: "document_number", text: "SI-0024" },
          { type: "text", parameter_name: "company_name", text: "Acme Traders (Pvt.) Ltd" },
          { type: "text", parameter_name: "total_amount", text: "PKR 1,250,000" },
        ],
      },
    ]);
  });
});

describe("sendDocumentWhatsAppWithFixturePdf", () => {
  beforeEach(() => {
    vi.stubEnv("WHATSAPP_ENABLED", "true");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "meta-access-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
    vi.mocked(getMetaTemplateApproval).mockResolvedValue({ state: "approved" });
    vi.mocked(getMetaTemplateApprovalForWaba).mockResolvedValue({ state: "approved" });
    vi.mocked(uploadWhatsAppDocument).mockResolvedValue({ ok: true, mediaId: "media_abc" });
    resolveCompanyWhatsAppSendingAccount.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function jsonResponse(status: number, body: unknown) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("returns ok: false when WhatsApp is disabled without throwing", async () => {
    vi.stubEnv("WHATSAPP_ENABLED", "false");
    const fetchImpl = vi.fn();
    const result = await sendDocumentWhatsAppWithFixturePdf({
      phone: "03001234567",
      pdf: FIXTURE_PDF,
      label: "Tax invoice",
      documentNumber: "SI-0024",
      companyName: "Acme",
      totalFormatted: "PKR 1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: false, message: "WhatsApp is disabled." });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns ok: false when the template is not approved without throwing", async () => {
    vi.mocked(getMetaTemplateApproval).mockResolvedValue({ state: "pending" });
    const fetchImpl = vi.fn();
    const result = await sendDocumentWhatsAppWithFixturePdf({
      phone: "03001234567",
      pdf: FIXTURE_PDF,
      label: "Tax invoice",
      documentNumber: "SI-0024",
      companyName: "Acme",
      totalFormatted: "PKR 1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({
      ok: false,
      message: "WhatsApp document template is not approved yet.",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uploads PDF then posts the template message", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("/media")) {
        return jsonResponse(200, { id: "unused" });
      }
      return jsonResponse(200, { messages: [{ id: "wamid.DOC" }] });
    });

    const result = await sendDocumentWhatsAppWithFixturePdf({
      phone: "03001234567",
      pdf: FIXTURE_PDF,
      filename: "SI-0024_Acme.pdf",
      label: "Tax invoice",
      documentNumber: "SI-0024",
      companyName: "Acme Traders (Pvt.) Ltd.",
      totalFormatted: "PKR 1,250,000",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ ok: true, wamid: "wamid.DOC" });
    expect(uploadWhatsAppDocument).toHaveBeenCalledWith(FIXTURE_PDF, expect.objectContaining({ fetchImpl }));
    const messageCall = (
      fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>
    ).find((c) => c[0].includes("/messages"));
    expect(messageCall).toBeDefined();
    const body = JSON.parse(String(messageCall![1].body));
    expect(body.template.components[0].parameters[0].document.id).toBe("media_abc");
    expect(body.template.components[1].parameters[2]).toEqual({
      type: "text",
      parameter_name: "company_name",
      text: "Acme Traders (Pvt.) Ltd",
    });
  });

  it("uses the company token when that account is ready, even if the platform switch is off", async () => {
    vi.stubEnv("WHATSAPP_ENABLED", "false");
    vi.mocked(getMetaTemplateApprovalForWaba).mockResolvedValue({ state: "approved" });
    resolveCompanyWhatsAppSendingAccount.mockResolvedValue({
      status: "ready",
      source: "own",
      accessToken: "company-token",
      phoneNumberId: "999",
      wabaId: "888",
      tenantId: "tenant-a",
    });
    const fetchImpl = vi.fn(async () => jsonResponse(200, { messages: [{ id: "wamid.CO" }] }));
    const result = await sendDocumentWhatsAppWithFixturePdf({
      tenantId: "tenant-a",
      phone: "03001234567",
      pdf: FIXTURE_PDF,
      label: "Tax invoice",
      documentNumber: "SI-0024",
      companyName: "Acme",
      totalFormatted: "PKR 1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: true, wamid: "wamid.CO" });
    expect(getMetaTemplateApproval).not.toHaveBeenCalled();
    expect(uploadWhatsAppDocument).toHaveBeenCalledWith(
      FIXTURE_PDF,
      expect.objectContaining({ accessToken: "company-token", phoneNumberId: "999" }),
    );
    const messageCall = (fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>).find((call) =>
      call[0].includes("/messages"),
    );
    expect(messageCall?.[1].headers).toMatchObject({ Authorization: "Bearer company-token" });
  });

  it("does not fall back to the platform number when the company account is not ready", async () => {
    resolveCompanyWhatsAppSendingAccount.mockResolvedValue({ status: "skipped", reason: "company_not_ready" });
    const fetchImpl = vi.fn();
    const result = await sendDocumentWhatsAppWithFixturePdf({
      tenantId: "tenant-a",
      phone: "03001234567",
      pdf: FIXTURE_PDF,
      label: "Tax invoice",
      documentNumber: "SI-0024",
      companyName: "Acme",
      totalFormatted: "PKR 1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: false, message: "This company's WhatsApp account is not ready." });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(uploadWhatsAppDocument).not.toHaveBeenCalled();
  });
});

describe("sendDocumentWhatsApp", () => {
  beforeEach(() => {
    vi.stubEnv("WHATSAPP_ENABLED", "true");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "meta-access-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
    vi.mocked(getMetaTemplateApproval).mockResolvedValue({ state: "approved" });
    vi.mocked(assertMessageTemplateGrant).mockResolvedValue(undefined);
    vi.mocked(uploadWhatsAppDocument).mockResolvedValue({ ok: true, mediaId: "media_abc" });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("rejects payment_reminder before document load", async () => {
    const { getDocumentByRoute } = await import("@/actions/documents");

    const result = await sendDocumentWhatsApp({
      tenantId: "tenant-a",
      documentType: "payment_reminder",
      documentId: "PR-001",
      phone: "03001234567",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("document type");
    }
    expect(getDocumentByRoute).not.toHaveBeenCalled();
  });

  it("returns grant error when document-whatsapp is not enabled", async () => {
    vi.mocked(assertMessageTemplateGrant).mockRejectedValue(
      new Error("This messaging template is not enabled for your company."),
    );

    const result = await sendDocumentWhatsApp({
      tenantId: "tenant-a",
      documentType: "sale_invoice",
      documentId: "SI-0024",
      phone: "03001234567",
    });

    expect(result).toEqual({
      ok: false,
      message: "This messaging template is not enabled for your company.",
    });
  });
});
