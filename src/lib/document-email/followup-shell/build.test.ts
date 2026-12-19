import { describe, expect, it } from "vitest";
import {
  buildDocumentFollowupEmailPackage,
  buildDocumentFollowupPreviewHtml,
} from "@/lib/document-email/followup-shell/build";
import { extractDocumentFollowupMiddleBody } from "@/lib/document-email/followup-shell/extract";
import { FollowupLogoError, parseCompanyLogoBytes } from "@/lib/document-email/followup-shell/logo";
import { DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID } from "@/lib/document-email/followup-shell/theme";
import type { DocumentFollowupFooterSnapshot } from "@/lib/document-email/followup-shell/types";
import type { TemplateContext } from "@/lib/document-email/types";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const baseFooter = (): DocumentFollowupFooterSnapshot => ({
  name: "Acme Traders (Pvt.) Ltd.",
  ntn: "1234567",
  strn: "",
  address: "12 Main Boulevard, Lahore",
  province: "Punjab",
  phone: "+923001234567",
  landline: "",
});

const baseCtx = (): TemplateContext => ({
  company_name: "Acme Traders (Pvt.) Ltd.",
  party_name: "Beta Corp",
  doc_number: "SI-0024",
  invoice_number: "SI-0024",
  total_amount: "Rs 1,250,000",
  currency: "PKR",
  items_table: `<table cellpadding="0"><tr><td>Server item</td></tr></table>`,
  items_table_text: "Server item | 1 pcs",
});

describe("buildDocumentFollowupEmailPackage", () => {
  it("extracts middle from a full HTML document before wrap", async () => {
    const injected = `<p>Hello {{party_name}}</p><table><tr><td>evil</td></tr></table>`;
    const full = await buildDocumentFollowupPreviewHtml({
      subject: "Invoice {{invoice_number}}",
      middleHtml: injected,
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    const extracted = extractDocumentFollowupMiddleBody(full);
    expect(extracted).toContain("Hello Beta Corp");
    expect(extracted).not.toContain("<table");
    expect(extracted).not.toContain("evil");
  });

  it("includes coral bar and company copyright, not Visit Us CTAs", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Invoice {{invoice_number}}",
      middleHtml: "<p>Hello</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    expect(pkg.html).toContain("#FA806B");
    expect(pkg.html).toContain("©");
    expect(pkg.html).toContain("Acme Traders (Pvt.) Ltd.");
    expect(pkg.html).not.toMatch(/Visit Us/i);
    expect(pkg.html).not.toMatch(/Book a Call/i);
  });

  it("omits blank STRN and landline rows", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Test",
      middleHtml: "<p>Body</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    expect(pkg.html).toContain("NTN");
    expect(pkg.html).not.toContain("STRN");
    expect(pkg.html).not.toContain("Landline");
  });

  it("includes STRN and landline when provided", async () => {
    const footer = { ...baseFooter(), strn: "STRN-99", landline: "042-1111111" };
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Test",
      middleHtml: "<p>Body</p>",
      mergeContext: baseCtx(),
      footer,
    });
    expect(pkg.html).toContain("STRN");
    expect(pkg.html).toContain("STRN-99");
    expect(pkg.html).toContain("Landline");
    expect(pkg.html).toContain("042-1111111");
  });

  it("strips unknown placeholders from middle and subject", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Doc {{doc_number}} {{not_a_real_token}}",
      middleHtml: "<p>Hi {{party_name}} {{unknown_x}}</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    expect(pkg.subject).toBe("Doc SI-0024");
    expect(pkg.html).toContain("Hi Beta Corp");
    expect(pkg.html).not.toContain("unknown_x");
    expect(pkg.html).not.toContain("not_a_real_token");
  });

  it("injects items_table only from server merge context", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Invoice",
      middleHtml: "<p>Lines:</p>{{items_table}}",
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    expect(pkg.html).toContain("Server item");
    expect(pkg.text).toContain("Server item");

    const withoutTable = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Invoice",
      middleHtml: "<p>Lines:</p>{{items_table}}",
      mergeContext: { ...baseCtx(), items_table: "" },
      footer: baseFooter(),
    });
    expect(withoutTable.html).not.toContain("Server item");
  });

  it("plain mode returns no HTML shell or inline attachments", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "plain",
      subject: "Invoice {{invoice_number}}",
      bodyText: "Dear {{party_name}},\n\nThanks.",
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    expect(pkg.html).toBe("");
    expect(pkg.attachments).toEqual([]);
    expect(pkg.text).toContain("Dear Beta Corp");
    expect(pkg.subject).toBe("Invoice SI-0024");
  });

  it("rejects SVG logos", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', "utf8");
    expect(() => parseCompanyLogoBytes(svg)).toThrow(FollowupLogoError);
    expect(() =>
      parseCompanyLogoBytes("data:image/svg+xml;base64,PHN2Zy8+"),
    ).toThrow(/SVG/i);
  });

  it("turns a data URL logo into a company CID attachment", async () => {
    const dataUrl = `data:image/png;base64,${PNG_1X1.toString("base64")}`;
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Invoice",
      middleHtml: "<p>Hi</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
      logoOverrideBytes: dataUrl,
    });
    const companyAtt = pkg.attachments.find((a) => a.contentId === DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID);
    expect(companyAtt).toBeDefined();
    expect(pkg.html).toContain(`cid:${DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID}`);
    expect(pkg.html).not.toMatch(/data:image\//i);
  });

  it("preview HTML inlines logo bytes as data URLs", async () => {
    const dataUrl = `data:image/png;base64,${PNG_1X1.toString("base64")}`;
    const html = await buildDocumentFollowupPreviewHtml({
      subject: "Invoice",
      middleHtml: "<p>Hi</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
      logoOverrideBytes: dataUrl,
    });
    expect(html).toMatch(/data:image\/png;base64,/);
    expect(html).not.toContain(`cid:${DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID}`);
  });

  it("attaches jadeedx-services-logo CID for HTML sends", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Invoice",
      middleHtml: "<p>Hi</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
    });
    expect(pkg.attachments.some((a) => a.contentId === "jadeedx-services-logo")).toBe(true);
    expect(pkg.html).toContain('cid:jadeedx-services-logo');
  });

  it("builds the ISP Engineering shell with logo magenta and no footer CTAs", async () => {
    const pkg = await buildDocumentFollowupEmailPackage({
      mode: "html",
      subject: "Invoice",
      middleHtml: "<p>Hi</p>",
      mergeContext: baseCtx(),
      footer: baseFooter(),
      brand: "isp",
    });
    expect(pkg.html).toContain("#901878");
    expect(pkg.html).toContain("#909090");
    expect(pkg.html).toContain('alt="ISP Engineering"');
    expect(pkg.html).toContain("cid:isp-logo");
    expect(pkg.attachments.some((a) => a.contentId === "isp-logo")).toBe(true);
    expect(pkg.html).not.toMatch(/Visit Us|Book a Call/i);
    expect(pkg.html).toContain("Acme Traders (Pvt.) Ltd.");
  });
});

describe("extractDocumentFollowupMiddleBody", () => {
  it("returns fragment unchanged when input is not a full document", () => {
    expect(extractDocumentFollowupMiddleBody("<p>Only middle</p>")).toBe("<p>Only middle</p>");
  });
});
