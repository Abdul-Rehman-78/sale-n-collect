import { describe, expect, it } from "vitest";
import {
  isPartyWhatsAppDocument,
  runPartyDocumentSends,
  summarizePartyCollections,
} from "@/lib/whatsapp/party-document-rules";
import {
  PARTY_DOCUMENT_NOTICE_TYPES,
  WHATSAPP_PARTY_DOCUMENT_BODY,
  WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
  buildPartyDocumentFirstNoticePayload,
  buildPartyDocumentPayload,
  fillPartyDocumentBody,
  fillPartyDocumentFirstNoticeBody,
} from "@/lib/whatsapp/templates";

const sample = {
  partyName: "Acme Traders",
  partyKind: "customer" as const,
  documentLabel: "Tax invoice",
  documentNumber: "SI-0024",
  documentDate: "22 Oct 2026",
  companyName: "Amekit Sales and Collect.",
  totalAmount: "PKR 125,000",
  dueDate: "31 Oct 2026",
  balanceAmount: "PKR 80,000",
};

describe("erp_party_document body", () => {
  it("starts and ends with static text", () => {
    const body = WHATSAPP_PARTY_DOCUMENT_BODY.trim();
    expect(body.startsWith("Hello ")).toBe(true);
    expect(body.endsWith("Thank you for your business.")).toBe(true);
    expect(body.startsWith("{{")).toBe(false);
    expect(body.endsWith("}}")).toBe(false);
  });

  it("fills the preview and the payload with the same values", () => {
    const text = fillPartyDocumentBody(sample);
    expect(text).toBe(
      "Hello Acme Traders. This is your Document notice. Please find your Tax invoice number SI-0024 dated 22 Oct 2026 from Amekit Sales and Collect attached to this message. The total is PKR 125,000. The due date is 31 Oct 2026. The balance is PKR 80,000. Thank you for your business.",
    );
    const payload = buildPartyDocumentPayload({
      to: "+923001234567",
      templateName: "erp_party_document",
      mediaId: "media-1",
      filename: "SI-0024.pdf",
      values: sample,
    });
    const body = payload.template.components.find((component) => component.type === "body") as {
      parameters: Array<{ parameter_name: string; text: string }>;
    };
    const byName = Object.fromEntries(body.parameters.map((param) => [param.parameter_name, param.text]));
    expect(text).toContain(byName.party_name);
    expect(text).toContain(byName.document_number);
    expect(text).toContain(byName.due_date);
    expect(text).toContain(byName.balance_amount);
    expect(byName.company_name).toBe("Amekit Sales and Collect");
    expect(payload.template.name).toBe("erp_party_document");
  });

  it("fills First Notice without a due date, notice type, or balance", () => {
    const body = WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY;
    expect(body).toBe(
      "Respected *{{party_name}}.* \n\nAssalam-o-Alaikum,\n\nIt is to inform you that your Income Tax Return for this Tax Year has been successfully filed.\n\nWe therefore attach herewith our invoice for Professional Services with the following details:\n\n*{{document_label}}*  Number *{{document_number}}*\nDated *{{document_date}}*\nFrom *{{company_name}}*.\n\nThe total is *{{total_amount}}*. \n\nYou are kindly requested to clear the outstanding amount at your earliest convenience by depositing cash at our office or transferring the amount to our designated bank account.\n\nWe sincerely appreciate your trust in our services and look forward to your continued support and valuable referrals.\n\nThanks & Regards,",
    );
    expect(body.startsWith("Respected ")).toBe(true);
    expect(body.endsWith("Thanks & Regards,")).toBe(true);
    expect(body).not.toContain("due_date");
    expect(body).not.toContain("notice_type");
    expect(body).not.toContain("balance_amount");
    const text = fillPartyDocumentFirstNoticeBody(sample);
    expect(text).toContain("Respected *Acme Traders.*");
    expect(text).toContain("*Tax invoice*  Number *SI-0024*");
    expect(text).toContain("From *Amekit Sales and Collect*.");
    expect(text).toContain("The total is *PKR 125,000*.");
    expect(text).not.toContain("due date");
    expect(text).not.toContain("{{");
    const payload = buildPartyDocumentFirstNoticePayload({
      to: "+923001234567",
      templateName: "erp_party_document_first_notice",
      mediaId: "media-1",
      filename: "SI-0024.pdf",
      values: sample,
    });
    expect(payload.template.name).toBe("erp_party_document_first_notice");
    const parameters = (payload.template.components.find((component) => component.type === "body") as {
      parameters: Array<{ parameter_name: string }>;
    }).parameters;
    expect(parameters.map((parameter) => parameter.parameter_name)).toEqual([
      "party_name",
      "document_label",
      "document_number",
      "document_date",
      "company_name",
      "total_amount",
    ]);
  });

  it("keeps Friendly reminder and Overdue notice on the same approved parameter set", () => {
    const approved = "Hello *{{party_name}}.* This is your *{{notice_type}}*. Please find your *{{document_label}}* Number *{{document_number}}* Dated *{{document_date}}* From *{{company_name}}* attached to this message. The total is *{{total_amount}}*. The due date is *{{due_date}}*. The balance is *{{balance_amount}}*. Thank you for your business.";
    const names = (body: string) => [...body.matchAll(/\{\{([a-z_]+)\}\}/g)].map((match) => match[1]);
    expect(names(WHATSAPP_PARTY_DOCUMENT_BODY)).toEqual(names(approved));
    for (const noticeType of [PARTY_DOCUMENT_NOTICE_TYPES.friendly, PARTY_DOCUMENT_NOTICE_TYPES.overdue]) {
      const payload = buildPartyDocumentPayload({
        to: "+923001234567",
        templateName: "erp_party_document",
        mediaId: "media-1",
        filename: "SI-0024.pdf",
        values: { ...sample, noticeType },
      });
      const parameters = (payload.template.components.find((component) => component.type === "body") as {
        parameters: Array<{ parameter_name: string; text: string }>;
      }).parameters;
      expect(parameters.map((parameter) => parameter.parameter_name)).toEqual(names(approved));
      expect(parameters.find((parameter) => parameter.parameter_name === "notice_type")?.text).toBe(noticeType);
    }
  });

  it("uses the same body for reminder notices", () => {
    for (const noticeType of [
      PARTY_DOCUMENT_NOTICE_TYPES.friendly,
      PARTY_DOCUMENT_NOTICE_TYPES.final,
      PARTY_DOCUMENT_NOTICE_TYPES.overdue,
    ]) {
      expect(fillPartyDocumentBody({ ...sample, noticeType })).toContain(`This is your ${noticeType}.`);
    }
  });

  it("uses Not available when due date and balance are empty", () => {
    const text = fillPartyDocumentBody({ ...sample, dueDate: " ", balanceAmount: "" });
    expect(text).toContain("The due date is Not available. The balance is Not available.");
  });
});

describe("party document lists", () => {
  it("keeps posted customer documents and drops drafts, cancellations, and purchase types", () => {
    expect(isPartyWhatsAppDocument("customer", { type: "sale_order", status: "posted", cancelled: false })).toBe(true);
    expect(isPartyWhatsAppDocument("customer", { type: "sale_quotation", status: "posted", cancelled: false })).toBe(true);
    expect(isPartyWhatsAppDocument("customer", { type: "delivery_challan", status: "posted", cancelled: false })).toBe(true);
    expect(isPartyWhatsAppDocument("customer", { type: "sale_invoice", status: "draft", cancelled: false })).toBe(false);
    expect(isPartyWhatsAppDocument("customer", { type: "sale_invoice", status: "posted", cancelled: true })).toBe(false);
    expect(isPartyWhatsAppDocument("customer", { type: "purchase_order", status: "posted", cancelled: false })).toBe(false);
  });

  it("keeps posted vendor invoices and orders only", () => {
    expect(isPartyWhatsAppDocument("vendor", { type: "purchase_invoice", status: "posted", cancelled: false })).toBe(true);
    expect(isPartyWhatsAppDocument("vendor", { type: "purchase_order", status: "posted", cancelled: false })).toBe(true);
    expect(isPartyWhatsAppDocument("vendor", { type: "sale_invoice", status: "posted", cancelled: false })).toBe(false);
  });
});

describe("summarizePartyCollections", () => {
  const base = {
    partyName: "Acme",
    dueDate: "2026-11-02",
    amountTotal: 100,
    amountPaid: 0,
    status: "sent",
    deletedAt: null,
  };

  it("uses the earliest due date and the outstanding sum", () => {
    const summary = summarizePartyCollections({
      partyId: "party-1",
      partyName: "Acme Traders",
      receivables: [
        { ...base, partyId: "party-1", dueDate: "2026-12-01", amountTotal: 500, amountPaid: 100 },
        { ...base, partyId: "party-1", dueDate: "2026-10-15", amountTotal: 200, amountPaid: 0 },
        { ...base, partyId: "other", partyName: "Acme Traders", amountTotal: 9000 },
      ],
    });
    expect(summary.dueDate).toBe("15 Oct 2026");
    expect(summary.balanceAmount).toContain("600");
  });

  it("matches an unlinked receivable by name and ignores a different party id", () => {
    const summary = summarizePartyCollections({
      partyId: "party-1",
      partyName: "Acme Traders",
      receivables: [
        { ...base, partyId: null, partyName: " acme traders ", amountTotal: 40, amountPaid: 10 },
        { ...base, partyId: "other", partyName: "Acme Traders", amountTotal: 500 },
        { ...base, partyId: "party-1", status: "paid", amountTotal: 80 },
        { ...base, partyId: "party-1", status: "written_off" },
        { ...base, partyId: "party-1", deletedAt: "2026-10-01" },
      ],
    });
    expect(summary.balanceAmount).toContain("30");
  });

  it("says Not available when nothing matches", () => {
    const summary = summarizePartyCollections({
      partyId: "party-1",
      partyName: "Acme",
      receivables: [],
    });
    expect(summary).toEqual({ dueDate: "Not available", balanceAmount: "Not available" });
  });
});

describe("runPartyDocumentSends", () => {
  it("continues after a failure and skips a document that is no longer posted", async () => {
    const results = await runPartyDocumentSends({
      orderedIds: ["a", "b", "c"],
      isPosted: (id) => id !== "c",
      send: async (id) => (id === "a" ? { ok: false, message: "Meta rejected the message." } : { ok: true }),
    });
    expect(results).toEqual([
      { documentId: "a", status: "failed", message: "Meta rejected the message." },
      { documentId: "b", status: "sent" },
      { documentId: "c", status: "skipped", message: "This document is no longer posted." },
    ]);
  });
});
