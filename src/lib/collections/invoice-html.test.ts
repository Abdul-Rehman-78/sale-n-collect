import { describe, expect, it } from "vitest";
import { validateImportRow } from "./csv";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "./invoice-html";
import { DEFAULT_TEMPLATE_LAYOUT } from "./templates";
import { collectionCompanyBankDetails } from "./company-bank-details";

function invoice(taxId?: string | null): CollectionInvoicePrintData {
  return {
    invoiceNo: "COL-1",
    templateId: "standard",
    type: "standard",
    issueDate: "2026-10-01",
    dueDate: "2026-10-31",
    partyName: "Alpha Traders",
    contactName: "Ayesha Khan",
    taxId,
    subtotal: 1000,
    tax: 0,
    total: 1000,
    version: 1,
    status: "final",
    lines: [{ description: "Website milestone", qty: 1, rate: 1000, amount: 1000 }],
    company: { name: "Jadeed Co", address: "Lahore", phone: "", secondaryPhone: "", logoUrl: "" },
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showBankDetails: false, terms: "", headerText: "", footerText: "" },
    flyer: null,
  };
}

describe("collection invoice tax id", () => {
  it("keeps MAB payment instructions exclusive to that company and above the first-page footer", () => {
    expect(collectionCompanyBankDetails("")).toBe("");
    expect(collectionCompanyBankDetails(null)).toBe("");
    for (const templateId of ["standard", "payment_request", "statement", "reminder", "proforma", "claim"]) {
      const bankDetails = collectionCompanyBankDetails("MCB Islamic Bank Limited\nTitle: Muhammad Aslam Bhatti & Company\nAccount Number: 1621004869100001\nIBAN Number: PK93MCIB1621004869100001");
      const html = renderCollectionInvoiceHtml({
        ...invoice(), templateId, type: templateId, flyer: "mab-consultancy",
        layout: { ...DEFAULT_TEMPLATE_LAYOUT, bankDetails },
      });
      const bank = html.indexOf('<div class="bank"');
      const footer = html.indexOf('<div class="foot">');
      const flyer = html.indexOf('<div class="sheet sheet-mkt"');
      expect(bank).toBeGreaterThan(html.indexOf('<div class="page-bottom">'));
      expect(footer).toBeGreaterThan(bank);
      expect(flyer).toBeGreaterThan(footer);
      expect(html.match(/PK93MCIB1621004869100001/g)).toHaveLength(1);
      expect(html).toContain('<div class="bank-strong">MCB Islamic Bank Limited</div>');
      expect(html).toContain('<div class="bank-sub">Muhammad Aslam Bhatti &amp; Company</div>');
      expect(html).toContain('<div class="bank-num">1621004869100001</div>');
      expect(html).toContain('<div class="bank-num">PK93MCIB1621004869100001</div>');
      expect(html).toContain("How to pay · Bank transfer");
    }
  });
  it("addresses the invoice to the contact person and omits the line when blank", () => {
    expect(renderCollectionInvoiceHtml(invoice())).toContain("Attention: Ayesha Khan");
    expect(renderCollectionInvoiceHtml({ ...invoice(), contactName: "  " })).not.toContain("Attention");
  });

  it("prints current charges, previous balance and the payable total on every structure", () => {
    for (const templateId of ["standard", "payment_request", "statement", "reminder", "proforma", "claim"]) {
      const html = renderCollectionInvoiceHtml({
        ...invoice(), templateId, type: templateId, subtotal: 1000, previousBalance: 400, total: 1400,
      });
      expect(html).toContain("Current charges");
      expect(html).toContain("Previous balance");
      expect(html).toContain("1,400");
      expect(html.indexOf("Previous balance")).toBeLessThan(html.indexOf(">Total"));
    }
  });

  it("shows no previous balance row when there is none, or on a quotation", () => {
    for (const data of [invoice(), { ...invoice(), previousBalance: 0 }, { ...invoice(), type: "quotation", templateId: "quotation", previousBalance: 400 }]) {
      const html = renderCollectionInvoiceHtml(data);
      expect(html).not.toContain("Previous balance");
      expect(html).not.toContain("Current charges");
    }
  });

  it("omits a blank tax id from the invoice", () => {
    for (const value of ["", "   ", null, undefined]) {
      const html = renderCollectionInvoiceHtml(invoice(value));
      expect(html).not.toContain('class="tax-id"');
      expect(html).not.toContain("NTN");
      expect(html).not.toContain("CNIC");
    }
  });

  it("includes a saved NTN with the NTN label", () => {
    const html = renderCollectionInvoiceHtml(invoice("1234567-8"));
    expect(html).toContain('<div class="tax-id">NTN 1234567</div>');
    expect(html).not.toContain("CNIC");
  });

  it("includes a saved CNIC with the CNIC label", () => {
    const html = renderCollectionInvoiceHtml(invoice("42101-1234567-1"));
    expect(html).toContain('<div class="tax-id">CNIC 42101-1234567-1</div>');
    expect(html).not.toContain("NTN");
  });

  it("uses the quotation party label when selected", () => {
    const html = renderCollectionInvoiceHtml({
      ...invoice(),
      templateId: "quotation",
      type: "quotation",
      showQuotationNote: true,
      quotationNote: "Prices are valid for 30 days.",
    });
    expect(html).toContain('<div class="label">Quotation for</div>');
    expect(html).not.toContain('<div class="label">Billed to</div>');
    expect(html).toContain('<div class="quotation-note"><span class="quotation-note-label">Note:</span> Prices are valid for 30 days.</div>');
    expect(html.indexOf('<div class="quotation-note"')).toBeLessThan(html.indexOf('<div class="foot">'));
  });

  it("omits page 2 when the company has no flyer", () => {
    const html = renderCollectionInvoiceHtml(invoice());
    expect(html).not.toContain("data-invoice-services");
    expect(html).not.toContain("Muhammad Aslam Bhatti");
  });

  it("renders the From block as name, address, then the WhatsApp contact row", () => {
    const html = renderCollectionInvoiceHtml({
      ...invoice(),
      company: {
        name: "MAB Consultants",
        address: "House 3, Street 79, Lahore Cantt",
        phone: "+92 335 2003222",
        secondaryPhone: "0333-4811539",
        logoUrl: "",
      },
    });
    const nameIndex = html.indexOf('<div class="brand-name">MAB Consultants</div>');
    const contactIndex = html.indexOf('<div class="brand-contact">');
    const addressIndex = html.indexOf('<div class="brand-meta">House 3, Street 79, Lahore Cantt</div>');
    expect(nameIndex).toBeGreaterThan(-1);
    expect(addressIndex).toBeGreaterThan(nameIndex);
    expect(contactIndex).toBeGreaterThan(addressIndex);

    expect(html).toContain('href="https://wa.me/923352003222"');
    expect(html).toContain('href="https://wa.me/923334811539"');
    expect(html.match(/class="brand-wa-num"/g)).toHaveLength(2);
    expect(html).not.toContain("wa-icon");
    expect(html).not.toContain("tel-icon");
    expect(html).toContain('<span class="brand-wa-sep">·</span>');
    expect(html).toContain("(Tel / WhatsApp)");
    expect(html).toContain('<span class="words-label">Amount in words</span>');
    expect(html).not.toContain("mailto:");
    expect(html).not.toContain("abdullah.mughal9777@gmail.com");
  });

  it("omits the contact row when phone and email are blank", () => {
    const html = renderCollectionInvoiceHtml(invoice());
    expect(html).not.toContain('class="brand-contact"');
  });

  it("adds the assigned consultancy page for every structure", () => {
    for (const templateId of ["standard", "payment_request", "statement", "reminder", "proforma", "claim"]) {
      const html = renderCollectionInvoiceHtml({
        ...invoice(),
        templateId,
        type: templateId,
        flyer: "mab-consultancy",
      });
      expect(html).toContain('data-invoice-services');
      const marker = '<div class="sheet sheet-mkt" data-invoice-services>';
      const page2 = html.slice(html.indexOf(marker));
      expect(page2).toContain("Tax, Corporate &amp; Financial Services");
      expect(page2).toContain("Practical expertise for every stage of your business.");
      expect(page2).toContain("Income Tax");
      expect(page2).toContain("Return Filing");
      expect(page2).toContain("Digital Solutions for Business");
      expect(page2).toContain("FBR Digital Invoicing");
      expect(page2).not.toContain("OUR SERVICES");
      expect(page2).not.toContain("COL-1");
      expect(page2).not.toContain("Jadeed Co");
      expect(page2).toContain("Muhammad Aslam Bhatti");
      expect(page2).toContain("0333-4811539");
      expect(page2).toContain("Muhammad Haris Bhatti");
      expect(page2).toContain("0323-4673966");
      expect(page2).toContain("Maqbool Chambers");
      expect(page2).toContain("LTBA");
      expect(page2).toContain("PIPFA");
      expect(page2).toContain("ICMA Pakistan");
      expect(html).toContain("break-before: page");
    }
  });
});

describe("bulk import tax id", () => {
  it("allows a blank CNIC or NTN and stores a typed value", () => {
    const blank = validateImportRow(2, { party_name: "Alpha", amount: "1000" });
    expect(blank.errors).toEqual([]);
    expect(blank.values.tax_id).toBe("");

    const ntn = validateImportRow(2, { party_name: "Alpha", amount: "1000", tax_id: "12345678" });
    expect(ntn.errors).toEqual([]);
    expect(ntn.values.tax_id).toBe("1234567");

    const cnic = validateImportRow(2, { party_name: "Alpha", amount: "1000", tax_id: "4210112345671" });
    expect(cnic.errors).toEqual([]);
    expect(cnic.values.tax_id).toBe("42101-1234567-1");
  });

  it("rejects a partial tax id", () => {
    const row = validateImportRow(2, { party_name: "Alpha", amount: "1000", tax_id: "123" });
    expect(row.errors).toContain("Enter a 7-digit NTN or 13-digit CNIC.");
  });
});
