import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: vi.fn(),
}));

import { getMetaMessageTemplateDefinition } from "@/lib/whatsapp/meta-message-templates";
import { buildDocumentPdfWhatsAppBodyText } from "@/lib/whatsapp/document-pdf-preview-body";

describe("buildDocumentPdfWhatsAppBodyText", () => {
  it("uses Meta template wording and keeps WhatsApp bold markers after filling params", async () => {
    vi.mocked(getMetaMessageTemplateDefinition).mockResolvedValue({
      name: "erp_document_pdf",
      language: "en",
      bodyText:
        "Please see the attached *{{document_label}}* {{document_number}} from *{{company_name}}*. Total: *{{total_amount}}*. Thank you.",
      buttons: [],
    });

    const body = await buildDocumentPdfWhatsAppBodyText({
      templateName: "erp_document_pdf",
      label: "Sale order",
      documentNumber: "SO-0001",
      companyName: "ISP Engineering",
      totalFormatted: "Rs 2,265,600",
    });

    expect(body).toContain("*Sale order*");
    expect(body).toContain("SO-0001");
    expect(body).toContain("*ISP Engineering*");
    expect(body).toContain("*Rs 2,265,600*");
    expect(body).not.toContain("{{document_label}}");
  });
});
