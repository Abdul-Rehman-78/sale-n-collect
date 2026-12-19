import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildDocumentFollowupPreviewHtml } from "@/lib/document-email/followup-shell/build";
import { middleHtmlToPlainText } from "@/lib/document-email/followup-shell/plain-text";
import type { DocumentEmailBrandId } from "@/lib/document-email/followup-shell/theme";
import type { DocumentFollowupFooterSnapshot } from "@/lib/document-email/followup-shell/types";
import type { TemplateContext } from "@/lib/document-email/types";
import type { DocumentTemplateSample, TemplatePreviewSample } from "@/lib/superadmin/template-catalog-list";
import { resolveDocumentTemplateSample } from "@/lib/superadmin/template-catalog-list";
import { buildDocumentPdfWhatsAppBodyText } from "@/lib/whatsapp/document-pdf-preview-body";

const PREVIEW_DOCUMENT_LABEL = "Tax invoice";

export function documentFollowupSampleMergeContext(doc: DocumentTemplateSample): TemplateContext {
  return {
    company_name: doc.partyOrCompanyName,
    party_name: "Sample Customer",
    doc_number: doc.documentNumber,
    invoice_number: doc.documentNumber,
    doc_date: "12 Oct 2026",
    total_amount: doc.totalFormatted,
    currency: "PKR",
    due_date: "26 Oct 2026",
    bank_details: "",
    signature: "",
    items_table: "",
    items_table_text: "",
  };
}

export const DOCUMENT_FOLLOWUP_SAMPLE_MIDDLE = `<p>Dear {{party_name}},</p>
<p>Please find attached invoice {{invoice_number}} dated {{doc_date}} for {{total_amount}}.</p>
<p>Thank you for your business.</p>`;

export function documentFollowupSampleSubject(doc: DocumentTemplateSample): string {
  return `Invoice ${doc.documentNumber} – ${doc.totalFormatted}`;
}

export function documentFollowupFooterFromSample(doc: DocumentTemplateSample): DocumentFollowupFooterSnapshot {
  return {
    name: doc.partyOrCompanyName,
    ntn: "2046004",
    strn: "",
    address: "Plot 14, S.I.T.E., Karachi",
    province: "Sindh",
    phone: "021-111-667-667",
    landline: "",
  };
}

export const COMPANY_PREVIEW_LOGO_SRC = "__jadeedx_company_logo__";

export type CompanyDocumentPreviewInput = {
  name: string;
  ntn: string;
  strn: string;
  address: string;
  province: string;
  phone: string;
  landline: string;
  logoDataUrl?: string | null;
};

const COMPANY_PREVIEW_DOC: DocumentTemplateSample = {
  documentNumber: "SI-0024",
  totalFormatted: "PKR 1,250,000",
  partyOrCompanyName: "",
};

async function buildGrantedEmailPreview(
  company: CompanyDocumentPreviewInput,
  doc: DocumentTemplateSample,
  brand: DocumentEmailBrandId,
  companyLogoSrc?: string,
): Promise<{ subject: string; html: string }> {
  const mergeContext = documentFollowupSampleMergeContext(doc);
  const footer: DocumentFollowupFooterSnapshot = {
    name: company.name.trim() || "Company",
    ntn: company.ntn.trim(),
    strn: company.strn.trim(),
    address: company.address.trim(),
    province: company.province.trim(),
    phone: company.phone.trim(),
    landline: company.landline.trim(),
  };
  const subject = documentFollowupSampleSubject(doc);
  const html = await buildDocumentFollowupPreviewHtml({
    subject,
    middleHtml: DOCUMENT_FOLLOWUP_SAMPLE_MIDDLE,
    mergeContext,
    footer,
    logoOverrideBytes: companyLogoSrc ? null : company.logoDataUrl?.trim() || null,
    companyLogoSrc,
    brand,
  });
  return { subject, html };
}

/** Read-only company settings preview using live print logo and invoice footer fields. */
export async function buildCompanyDocumentMessagePreviews(
  company: CompanyDocumentPreviewInput,
  grants: readonly string[],
  options?: { companyLogoSrc?: string },
): Promise<{
  emailPreviewHtml?: string;
  emailPreviewSubject?: string;
  ispEmailPreviewHtml?: string;
  ispEmailPreviewSubject?: string;
  whatsAppBody?: string;
}> {
  const doc: DocumentTemplateSample = { ...COMPANY_PREVIEW_DOC, partyOrCompanyName: company.name.trim() || "Company" };
  const out: {
    emailPreviewHtml?: string;
    emailPreviewSubject?: string;
    ispEmailPreviewHtml?: string;
    ispEmailPreviewSubject?: string;
    whatsAppBody?: string;
  } = {};

  if (grants.includes("document-followup")) {
    const preview = await buildGrantedEmailPreview(company, doc, "jadeedx", options?.companyLogoSrc);
    out.emailPreviewSubject = preview.subject;
    out.emailPreviewHtml = preview.html;
  }

  if (grants.includes("document-followup-isp")) {
    const preview = await buildGrantedEmailPreview(company, doc, "isp", options?.companyLogoSrc);
    out.ispEmailPreviewSubject = preview.subject;
    out.ispEmailPreviewHtml = preview.html;
  }

  if (grants.includes("document-whatsapp")) {
    out.whatsAppBody = await buildDocumentPdfWhatsAppPreviewBody(doc);
  }

  return out;
}

/** Sample company footer logo on the platform Templates page (live sends use the tenant print logo). */
async function catalogPreviewFooterLogoBytes(brand?: DocumentEmailBrandId): Promise<Buffer | null> {
  if (brand !== "isp") return null;
  try {
    return await readFile(path.join(process.cwd(), "public", "isp-logo.png"));
  } catch {
    return null;
  }
}

/** Branded document follow-up email preview (superadmin catalog + company settings). */
export async function buildDocumentFollowupCatalogEmailPreview(
  sample: TemplatePreviewSample,
  logoOverrideBytes?: Buffer | string | null,
  brand?: DocumentEmailBrandId,
): Promise<{ subject: string; html: string; text: string }> {
  const doc = resolveDocumentTemplateSample(sample);
  const mergeContext = documentFollowupSampleMergeContext(doc);
  const subject = documentFollowupSampleSubject(doc);
  const middleHtml = DOCUMENT_FOLLOWUP_SAMPLE_MIDDLE;
  const footerLogo =
    logoOverrideBytes !== undefined ? logoOverrideBytes : await catalogPreviewFooterLogoBytes(brand);
  const html = await buildDocumentFollowupPreviewHtml({
    subject,
    middleHtml,
    mergeContext,
    footer: documentFollowupFooterFromSample(doc),
    logoOverrideBytes: footerLogo,
    brand,
  });
  const mergedMiddle = middleHtml.replace(/\{\{party_name\}\}/g, mergeContext.party_name ?? "Sample Customer")
    .replace(/\{\{invoice_number\}\}/g, doc.documentNumber)
    .replace(/\{\{doc_date\}\}/g, mergeContext.doc_date ?? "")
    .replace(/\{\{total_amount\}\}/g, doc.totalFormatted);
  const text = middleHtmlToPlainText(mergedMiddle);
  return { subject, html, text };
}

/** WhatsApp document PDF template preview body (Meta wording + formatting when synced). */
export async function buildDocumentPdfWhatsAppPreviewBody(doc: DocumentTemplateSample): Promise<string> {
  return buildDocumentPdfWhatsAppBodyText({
    label: PREVIEW_DOCUMENT_LABEL,
    documentNumber: doc.documentNumber,
    companyName: doc.partyOrCompanyName,
    totalFormatted: doc.totalFormatted,
    filename: `${doc.documentNumber.replace(/[^\w.-]+/g, "_") || "document"}.pdf`,
  });
}
