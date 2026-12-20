import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: { company: { findFirst: async () => null }, appSetting: { findFirst: async () => null } } }));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: (fn: () => unknown) => fn() }));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: vi.fn(async (name: string) => {
    if (name === "erp_password_changed" || name === "salesflow_auth") {
      return { state: "approved" as const, rawStatus: "APPROVED" };
    }
    if (name === "jadeedx_invite") {
      return { state: "not_found" as const };
    }
    return { state: "not_found" as const };
  }),
  getMetaMessageTemplateDefinition: vi.fn(async (name: string) => {
    if (name === "erp_password_changed") {
      return {
        name,
        language: "en",
        status: "APPROVED",
        bodyText:
          "Hello {{user_name}}, your {{company_name}} password was changed on Amekit Sales and Collect. Contact your administrator if this was not you.",
        buttons: [],
      };
    }
    if (name === "salesflow_auth") {
      return {
        name,
        language: "en",
        status: "APPROVED",
        bodyText: "{{1}} is your verification code. For your security, do not share this code.",
        buttons: [{ kind: "copy_code", label: "Copy code", value: "" }],
      };
    }
    return null;
  }),
}));

import { TEMPLATE_CATALOG, type TemplateId } from "./template-catalog-list";
import { buildTemplatePreview, renderWhatsAppBody } from "./template-catalog";
import { CANONICAL_PLATFORM_TEMPLATES } from "@/lib/templates/catalog";
import { isRetiredBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { buildSignupOtpPayload } from "@/lib/whatsapp/templates";

describe("template catalog previews", () => {
  it("lists every active canonical platform template in TEMPLATE_CATALOG; the retired electricity bill is left out", () => {
    const catalogIds = new Set(TEMPLATE_CATALOG.map((t) => t.id));
    const active = CANONICAL_PLATFORM_TEMPLATES.filter((seed) => !isRetiredBillTemplateId(seed.id));
    for (const seed of active) {
      expect(catalogIds.has(seed.id as TemplateId)).toBe(true);
    }
    expect(catalogIds.has("inv_fbr_utility_bill" as TemplateId)).toBe(false);
    expect(TEMPLATE_CATALOG.length).toBe(active.length);
  });

  it.each(TEMPLATE_CATALOG.map((t) => [t.id, t.channel] as const))("renders %s", async (id, channel) => {
    const preview = await buildTemplatePreview(id as TemplateId);
    expect(preview.channel).toBe(channel);
    if (preview.channel === "email") {
      expect(preview.subject.length).toBeGreaterThan(0);
      expect(preview.html.toLowerCase()).toContain("<!doctype html>");
      if (id === "email_document_followup") {
        expect(preview.html).toContain("#FA806B");
      } else if (id === "email_document_followup_isp") {
        expect(preview.html).toContain("#901878");
        expect(preview.html).toContain("ISP Engineering");
        expect(preview.html).toContain('width="96"');
        expect(preview.html).toContain("data:image/png;base64,");
        expect(preview.html).not.toMatch(/Visit Us|Book a Call/i);
      } else if (id === "doc_email_bill_electricity" || id === "doc_email_bill_rental") {
        // Lake City bill emails have their own layout, with the logo inline.
        expect(preview.html).toContain("data:image/png;base64,");
        expect(preview.html).toContain('alt="Lake City"');
        expect(preview.html).not.toContain("#274b3f");
      } else {
        expect(preview.html).toContain("#274b3f");
        expect(preview.html).not.toContain("#1a5c3a");
      }
      expect(preview.text.length).toBeGreaterThan(0);
    } else if (preview.channel === "whatsapp") {
      expect(preview.bodyText).not.toMatch(/\{\{/);
      expect(preview.bodySource).toBeDefined();
    } else {
      expect(preview.channel).toBe("invoice");
      expect(preview.title.length).toBeGreaterThan(0);
      expect(preview.html.toLowerCase()).toContain("<!doctype html>");
    }
  });

  it.each([
    ["doc_email_bill_electricity", "Electricity bill for Nov 2026", "(Electricity Bill) for the M/O Nov 2026"],
    ["doc_email_bill_rental", "Rental bill for Nov 2026", "(Rental Bill) for the M/O Nov 2026"],
  ] as const)("fills the month and signature in %s", async (id, subject, line) => {
    const preview = await buildTemplatePreview(id);
    if (preview.channel !== "email") throw new Error("expected email");
    expect(preview.subject).toContain(subject);
    expect(preview.text).toContain(line);
    expect(preview.text).toContain("Lake City Management(Pvt)Ltd");
    expect(preview.text).not.toMatch(/\{\{/);
    expect(preview.text).toContain("Customer Name: Acme Traders (Pvt.) Ltd.");
    expect(preview.text).toContain("Invoice Number: SI-0024");
  });

  it("renders inv_fbr_tax_standard using the production FBR Tax Invoice print layout", async () => {
    const preview = await buildTemplatePreview("inv_fbr_tax_standard");
    if (preview.channel !== "invoice") throw new Error("expected invoice");
    expect(preview.html).toContain("data-invoice-print");
    expect(preview.html).toContain("TAX INVOICE");
    expect(preview.html).toContain("FBR Digital Invoicing System");
    expect(preview.html).toContain("inv-grid");
    expect(preview.html).toContain("8414.5110");
  });

  it("renders Collections invoices using renderCollectionInvoiceHtml and Flyer using collectionFlyerDocument", async () => {
    const colPreview = await buildTemplatePreview("inv_col_payment_request");
    if (colPreview.channel !== "invoice") throw new Error("expected invoice");
    expect(colPreview.html).toContain("class=\"sheet\"");
    expect(colPreview.html).toContain("class=\"amount-cell\"");
    expect(colPreview.html).toContain("PAYMENT REQUEST");

    const flyerPreview = await buildTemplatePreview("inv_col_flyer_mab");
    if (flyerPreview.channel !== "invoice") throw new Error("expected invoice");
    expect(flyerPreview.html).toContain("data:image/jpeg;base64,");
  });

  it("uses Meta body text for erp_password_changed when WABA sync is available", async () => {
    const preview = await buildTemplatePreview("wa_password_changed", { name: "Moiz", companyName: "Acme", role: "staff" });
    expect(preview.channel).toBe("whatsapp");
    if (preview.channel !== "whatsapp") return;
    expect(preview.bodySource).toBe("meta");
    expect(preview.bodyText).toContain("Hello Moiz");
    expect(preview.bodyText).toContain("Acme");
  });

  it("shows the signup code in the WhatsApp copy-code button", async () => {
    const preview = await buildTemplatePreview("wa_signup_otp");
    expect(preview.channel).toBe("whatsapp");
    if (preview.channel !== "whatsapp") return;
    expect(preview.bodySource).toBe("meta");
    expect(preview.bodyText.startsWith("482913 is your verification code")).toBe(true);
    expect(preview.buttons).toEqual([{ kind: "copy_code", label: "Copy code", value: "482913" }]);
  });

  it("fills named placeholders for the invite template", async () => {
    const preview = await buildTemplatePreview("wa_invite", { name: "Ali", companyName: "Acme", role: "admin" });
    if (preview.channel !== "whatsapp") throw new Error("expected whatsapp");
    expect(preview.bodyText).toContain("join Acme as Admin");
    expect(preview.buttons[0]?.kind).toBe("url");
  });

  it("fills the default document preview without a doubled period", async () => {
    const preview = await buildTemplatePreview("wa_document_pdf");
    if (preview.channel !== "whatsapp") throw new Error("expected whatsapp");
    expect(preview.bodyText).toContain("Please see the attached *Tax invoice* *SI-0024*");
    expect(preview.bodyText).toContain("From *Acme Traders (Pvt.) Ltd*.");
    expect(preview.bodyText).not.toContain("Ltd..");
    expect(preview.documentFileName).toBe("SI-0024.pdf");
  });

  it("previews the AI handoff template using a contact name parameter", async () => {
    const preview = await buildTemplatePreview("wa_ai_handoff", { name: "Sara", companyName: "Acme", role: "staff" });
    if (preview.channel !== "whatsapp") throw new Error("expected whatsapp");
    expect(preview.templateName).toBe("erp_ai_handoff");
    expect(preview.bodyText).toContain("Client: Acme customer");
    expect(preview.bodyText).not.toMatch(/\{\{/);
  });

  it("fills document WhatsApp body with sample values and no placeholders", async () => {
    const preview = await buildTemplatePreview("wa_document_pdf", {
      name: "Moiz",
      companyName: "Acme",
      role: "staff",
      documentNumber: "PO-0009",
      totalFormatted: "PKR 99",
      partyOrCompanyName: "Beta Ltd",
    });
    if (preview.channel !== "whatsapp") throw new Error("expected whatsapp");
    expect(preview.bodyText).toContain("*Tax invoice* *PO-0009*");
    expect(preview.bodyText).toContain("From *Beta Ltd*.");
    expect(preview.bodyText).toContain("*PKR 99*");
    expect(preview.bodyText).not.toMatch(/\{\{/);
    expect(preview.documentFileName).toBe("PO-0009.pdf");
    expect(preview.bodySource).toBe("fallback");
  });

  it("uses the sample company in the email invitation", async () => {
    const preview = await buildTemplatePreview("email_invitation", { name: "Ali", companyName: "Zeta Ltd", role: "staff" });
    if (preview.channel !== "email") throw new Error("expected email");
    expect(preview.subject).toContain("Zeta Ltd");
  });

  it("renders positional and named placeholders", () => {
    const payload = buildSignupOtpPayload({ to: "923001234567", code: "111222", templateName: "salesflow_auth" });
    expect(renderWhatsAppBody("{{1}} is your code", payload)).toBe("111222 is your code");
    expect(renderWhatsAppBody("{{unknown}}", payload)).toBe("{{unknown}}");
  });
});

describe("non-persisted studio drafts", () => {
  it("renders a draft heading without changing the saved invoice", async () => {
    const before = await buildTemplatePreview("inv_fbr_tax_standard");
    const draft = await buildTemplatePreview("inv_fbr_tax_standard", undefined, { draftDefinition: { heading: "DRAFT ONLY" } });
    expect(draft.channel === "invoice" && draft.html).toContain("DRAFT ONLY");
    expect(await buildTemplatePreview("inv_fbr_tax_standard")).toEqual(before);
  });

  it("substitutes draft email variables through the existing renderer", async () => {
    const preview = await buildTemplatePreview("doc_email_sale_invoice", { name: "Ali", companyName: "Acme", role: "admin", documentNumber: "SI-42", partyOrCompanyName: "Buyer" }, { draftDefinition: { subject: "Invoice {{invoice_number}}", bodyText: "Hello {{party_name}}" } });
    expect(preview.channel).toBe("email");
    if (preview.channel !== "email") throw new Error("Expected email");
    expect(preview.subject).toBe("Invoice SI-42");
    expect(preview.text).toBe("Hello Buyer");
  });

  it("previews platform email copy and company collection branding", async () => {
    const email = await buildTemplatePreview("email_signup_otp", undefined, { draftDefinition: { headline: "Draft verification" } });
    expect(email.channel === "email" && email.html).toContain("Draft verification");
    const invoice = await buildTemplatePreview("inv_col_standard", undefined, { tenantId: "sample", draftDefinition: { heading: "Company copy", accentColor: "#123456" } });
    expect(invoice.channel === "invoice" && invoice.html).toContain("Company copy");
    expect(invoice.channel === "invoice" && invoice.html).toContain("#123456");
  });

  it("rejects edits to Meta copy, fixed shells, and platform-only company fields", async () => {
    await expect(buildTemplatePreview("wa_signup_otp", undefined, { draftDefinition: { bodyText: "Changed" } })).rejects.toThrow("cannot be customized");
    await expect(buildTemplatePreview("email_document_followup", undefined, { draftDefinition: { subject: "Changed" } })).rejects.toThrow("cannot be customized");
    await expect(buildTemplatePreview("email_signup_otp", undefined, { tenantId: "sample", draftDefinition: { subject: "Changed" } })).rejects.toThrow("cannot be customized");
  });
});
