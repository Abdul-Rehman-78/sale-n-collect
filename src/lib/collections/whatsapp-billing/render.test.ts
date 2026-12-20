import { describe, expect, it } from "vitest";
import {
  BILLING_FIRST_NOTICE_TEMPLATE_NAME,
  BILLING_PARTY_TEMPLATE_NAME,
  DEFAULT_BILLING_TEMPLATES,
  billingNoticeType,
  compareBillingNotices,
  fillApprovedBillingBody,
  renderBillingTemplate,
  templateParameterValues,
} from "@/lib/collections/whatsapp-billing/render";

const vars = {
  party_name: "Al-Noor",
  invoice_no: "RCV-1",
  amount: "PKR 10,000",
  balance: "PKR 4,000",
  due_date: "01/10/2026",
  days_overdue: "3",
  company_name: "Amekit Sales and Collect",
  payment_instructions: "Pay by transfer.",
};

describe("renderBillingTemplate", () => {
  it("fills known placeholders and leaves unknown tokens", () => {
    const body = "Hi {party_name}, invoice {invoice_no} balance {balance}. {not_a_field}";
    expect(renderBillingTemplate(body, vars)).toBe(
      "Hi Al-Noor, invoice RCV-1 balance PKR 4,000. {not_a_field}",
    );
  });

  it("maps variables in the saved order for the Meta template", () => {
    expect(templateParameterValues(["balance", "party_name"], vars)).toEqual(["PKR 4,000", "Al-Noor"]);
  });

  it("collapses newlines so a parameter stays valid for Meta", () => {
    expect(templateParameterValues(["party_name"], { party_name: "Al\nNoor" })).toEqual(["Al Noor"]);
  });

  it("ships starter templates that only use known placeholders", () => {
    for (const template of DEFAULT_BILLING_TEMPLATES) {
      const invoicePdf = template.name === "Invoice PDF";
      if (!invoicePdf) {
        // Invoice PDF keeps Meta's {{named}} body; the notices use {single} tokens.
        const rendered = renderBillingTemplate(template.body, vars);
        expect(rendered).not.toMatch(/\{[a-z_]+\}/);
      }
      expect(templateParameterValues(template.variableKeys, vars)).toHaveLength(template.variableKeys.length);
      expect(template.metaTemplateName).toBe(
        template.name === "First Notice"
          ? BILLING_FIRST_NOTICE_TEMPLATE_NAME
          : invoicePdf
            ? "erp_document_pdf"
            : BILLING_PARTY_TEMPLATE_NAME,
      );
      expect(billingNoticeType(template.name)).toBe(template.name);
    }
  });

  it("fills the approved Meta body and keeps unknown tokens", () => {
    const body =
      "Hello {{party_name}}. This is your {{notice_type}}. The total is {{total_amount}}. {{not_a_field}}";
    expect(
      fillApprovedBillingBody(body, {
        party_name: "Al-Noor Traders",
        notice_type: "Friendly reminder",
        total_amount: "Rs 150,000",
      }),
    ).toBe("Hello Al-Noor Traders. This is your Friendly reminder. The total is Rs 150,000. {{not_a_field}}");
  });

  it("rejects a notice that is not on erp_party_document", () => {
    expect(billingNoticeType("Custom blast")).toBeNull();
    expect(billingNoticeType("Final notice")).toBeNull();
    expect(billingNoticeType("First Notice")).toBe("First Notice");
    expect(["Overdue notice", "Friendly reminder", "First Notice"].sort(compareBillingNotices)).toEqual([
      "First Notice",
      "Friendly reminder",
      "Overdue notice",
    ]);
    expect(billingNoticeType(" friendly reminder ")).toBe("Friendly reminder");
  });

  it("recognises Invoice PDF as the fourth notice, sorted last", () => {
    expect(billingNoticeType(" invoice pdf ")).toBe("Invoice PDF");
    const sorted = ["Invoice PDF", "Overdue notice", "First Notice", "Friendly reminder"].sort(compareBillingNotices);
    expect(sorted).toEqual(["First Notice", "Friendly reminder", "Overdue notice", "Invoice PDF"]);
  });
});
