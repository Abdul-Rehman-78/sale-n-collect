import { describe, expect, it } from "vitest";
import { plainTextToEmailHtml } from "@/lib/document-email/placeholders";
import {
  buildBrandedDocumentEmailClientPayload,
  buildLegacyDocumentEmailSendPayload,
  mintBrandedDocumentSendIdempotencyKey,
  resolveWhatsAppChannelState,
} from "@/components/email/document-send-payloads";

describe("buildLegacyDocumentEmailSendPayload", () => {
  it("posts legacy bodyHtml from plain text, not a branded middle payload", () => {
    const payload = buildLegacyDocumentEmailSendPayload({
      documentType: "sale_invoice",
      documentId: "doc-1",
      to: "buyer@example.com",
      fromEmail: "billing@company.com",
      subject: "Invoice SI-001",
      bodyText: "Hello\nLine two",
      bodyHtmlFromPlain: plainTextToEmailHtml,
    });
    expect(payload.bodyHtml).toContain("<br");
    expect(payload.bodyText).toBe("Hello\nLine two");
    expect(payload).not.toHaveProperty("middleHtml");
    expect(payload).not.toHaveProperty("clientIdempotencyKey");
    expect(payload).not.toHaveProperty("mode");
  });
});

describe("buildBrandedDocumentEmailClientPayload", () => {
  it("includes middleHtml, footer, mode html, and idempotency key for HTML sends", () => {
    const key = "fixed-idempotency-key";
    const payload = buildBrandedDocumentEmailClientPayload({
      documentType: "sale_invoice",
      documentId: "doc-1",
      clientIdempotencyKey: key,
      mode: "html",
      to: "buyer@example.com",
      cc: [],
      subject: "Invoice",
      middleHtml: "<p>Hello</p>",
      bodyText: "Hello",
      footer: {
        name: "Acme",
        ntn: "1234567",
        address: "Lahore",
        province: "Punjab",
        phone: "03001234567",
      },
    });
    expect(payload.mode).toBe("html");
    expect(payload.clientIdempotencyKey).toBe(key);
    expect(payload.middleHtml).toBe("<p>Hello</p>");
    expect(payload.footer.name).toBe("Acme");
    expect(payload).not.toHaveProperty("bodyHtml");
  });

  it("reuses the same idempotency key across two payload builds (double-click safe)", () => {
    const key = mintBrandedDocumentSendIdempotencyKey();
    const first = buildBrandedDocumentEmailClientPayload({
      documentType: "sale_invoice",
      documentId: "doc-1",
      clientIdempotencyKey: key,
      mode: "html",
      to: "a@b.com",
      cc: [],
      subject: "S",
      middleHtml: "<p>A</p>",
      bodyText: "A",
      footer: { name: "Co", ntn: "1", address: "A", province: "P", phone: "1" },
    });
    const second = buildBrandedDocumentEmailClientPayload({
      documentType: "sale_invoice",
      documentId: "doc-1",
      clientIdempotencyKey: key,
      mode: "html",
      to: "a@b.com",
      cc: [],
      subject: "S",
      middleHtml: "<p>A</p>",
      bodyText: "A",
      footer: { name: "Co", ntn: "1", address: "A", province: "P", phone: "1" },
    });
    expect(first.clientIdempotencyKey).toBe(second.clientIdempotencyKey);
  });
});

describe("resolveWhatsAppChannelState", () => {
  it("disables WhatsApp when grant is missing", () => {
    expect(
      resolveWhatsAppChannelState({
        typeAllowed: true,
        grantEnabled: false,
        templateApproved: true,
      }).disabled,
    ).toBe(true);
  });

  it("disables WhatsApp when Meta approval is missing", () => {
    expect(
      resolveWhatsAppChannelState({
        typeAllowed: true,
        grantEnabled: true,
        templateApproved: false,
      }).disabled,
    ).toBe(true);
  });

  it("enables WhatsApp when grant and approval are present", () => {
    expect(
      resolveWhatsAppChannelState({
        typeAllowed: true,
        grantEnabled: true,
        templateApproved: true,
      }),
    ).toEqual({ disabled: false, reasonKey: null });
  });
});
