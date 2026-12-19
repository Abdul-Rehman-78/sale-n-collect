import { describe, expect, it } from "vitest";
import {
  buildPaymentThanksPayload,
  fillPaymentThanksBody,
  formatPaymentThanksAmount,
  partyDocumentPlaceholders,
  paymentThanksTemplateKind,
  paymentThanksVariant,
  WHATSAPP_PAYMENT_THANKS_BODY,
  WHATSAPP_PAYMENT_THANKS_AMOUNT_ONLY_BODY,
  WHATSAPP_PAYMENT_THANKS_BODY_UR,
  WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR,
  paymentThanksBodyHasInvoice,
  WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY,
} from "./templates";

type Params = Array<{ parameter_name: string; text: string }>;
const paramsOf = (payload: ReturnType<typeof buildPaymentThanksPayload>) =>
  (payload.template.components[0] as { parameters: Params }).parameters;

describe("erp_payment_thanks templates", () => {
  it("never start or end with a variable", () => {
    for (const body of [WHATSAPP_PAYMENT_THANKS_BODY, WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY, WHATSAPP_PAYMENT_THANKS_AMOUNT_ONLY_BODY]) {
      expect(body.trim().startsWith("{{")).toBe(false);
      expect(body.trim().endsWith("}}")).toBe(false);
    }
  });

  it("declare only the figures as variables", () => {
    expect(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_BODY)).toEqual(["customer_name", "payment_amount", "invoice_no"]);
    expect(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY)).toEqual([
      "customer_name",
      "payment_amount",
      "invoice_no",
      "remaining_balance",
    ]);
    expect(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_AMOUNT_ONLY_BODY)).toEqual(["customer_name", "payment_amount"]);
  });

  it("picks the template by whether a balance remains", () => {
    expect(paymentThanksVariant(0)).toBe("full");
    expect(paymentThanksVariant(0.005)).toBe("full");
    expect(paymentThanksVariant(2000)).toBe("partial");
    expect(paymentThanksTemplateKind("full")).toBe("payment_thanks");
    expect(paymentThanksTemplateKind("partial")).toBe("payment_thanks_partial");
  });

  it("sends amount and invoice for a fully settled payment", () => {
    const payload = buildPaymentThanksPayload({
      to: "+923001234567",
      templateName: "erp_payment_thanks",
      amount: 5000,
      customerName: "Acme Traders",
      invoiceNo: "COL-0399",
      variant: "full",
    });
    expect(paramsOf(payload)).toEqual([
      { type: "text", parameter_name: "customer_name", text: "Acme Traders" },
      { type: "text", parameter_name: "payment_amount", text: "5,000" },
      { type: "text", parameter_name: "invoice_no", text: "COL-0399" },
    ]);
  });

  it("also sends the remaining balance for a partial payment", () => {
    const payload = buildPaymentThanksPayload({
      to: "+923001234567",
      templateName: "erp_payment_thanks_partial",
      amount: 3000,
      customerName: "Acme",
      invoiceNo: "COL-0400",
      remainingBalance: 2000,
      variant: "partial",
    });
    expect(paramsOf(payload).map((p) => [p.parameter_name, p.text])).toEqual([
      ["customer_name", "Acme"],
      ["payment_amount", "3,000"],
      ["invoice_no", "COL-0400"],
      ["remaining_balance", "2,000"],
    ]);
  });

  it("detects whether Meta still serves the old amount-only body", () => {
    expect(paymentThanksBodyHasInvoice(WHATSAPP_PAYMENT_THANKS_AMOUNT_ONLY_BODY)).toBe(false);
    expect(paymentThanksBodyHasInvoice(WHATSAPP_PAYMENT_THANKS_BODY)).toBe(true);
    expect(paymentThanksBodyHasInvoice(null)).toBe(true);
  });

  it("never sends an empty invoice number", () => {
    const payload = buildPaymentThanksPayload({ to: "+923001234567", templateName: "x", amount: 100, customerName: "A", invoiceNo: "  ", variant: "full" });
    expect(paramsOf(payload)[2].text).toBe("Not available");
  });

  it("keeps the first amount-only shape when no variant is given", () => {
    const payload = buildPaymentThanksPayload({ to: "+923001234567", templateName: "erp_payment_thanks", amount: 50000, customerName: "Acme" });
    expect(paramsOf(payload).map((p) => p.parameter_name)).toEqual(["customer_name", "payment_amount"]);
  });

  it("fills the stored text for each outcome", () => {
    expect(formatPaymentThanksAmount(1250.5)).toBe("1,250.5");
    expect(fillPaymentThanksBody({ amount: 5000, customerName: "Acme", invoiceNo: "COL-1", variant: "full" })).toContain(
      "payment of *PKR 5,000* for invoice *COL-1*.\nYour invoice is now *fully settled*.",
    );
    expect(
      fillPaymentThanksBody({ amount: 3000, customerName: "Acme", invoiceNo: "COL-1", remainingBalance: 2000, variant: "partial" }),
    ).toContain("remaining balance is *PKR 2,000*");
  });

  it("Urdu bodies carry the same variables and sit under the same template names", () => {
    expect(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_BODY_UR).sort()).toEqual(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_BODY).sort());
    expect(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR).sort()).toEqual(partyDocumentPlaceholders(WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY).sort());
    for (const body of [WHATSAPP_PAYMENT_THANKS_BODY_UR, WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR]) {
      expect(body.trim().startsWith("{{")).toBe(false);
      expect(body.trim().endsWith("}}")).toBe(false);
    }
  });

  it("sends the language code ur for the Urdu translation and en otherwise", () => {
    const base = { to: "+923001234567", templateName: "erp_payment_thanks", amount: 5000, customerName: "A", invoiceNo: "COL-1", variant: "full" as const };
    expect(buildPaymentThanksPayload({ ...base, language: "ur" }).template.language).toEqual({ code: "ur" });
    expect(buildPaymentThanksPayload(base).template.language).toEqual({ code: "en" });
    expect(fillPaymentThanksBody({ ...base, language: "ur" })).toContain("*PKR 5,000*");
  });
});
