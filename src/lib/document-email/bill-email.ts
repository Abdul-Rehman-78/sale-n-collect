import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildLakeCityBillEmailHtml,
  LAKE_CITY_BILL_LOGO_CID,
  LAKE_CITY_BILL_LOGO_PUBLIC_PATH,
} from "@/lib/document-email/lake-city-bill-shell";
import type { SendMailAttachment } from "@/lib/email/company-mail";
import { RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { resolveEffectiveTemplate } from "@/lib/templates/service";

export const BILL_EMAIL_ELECTRICITY_TEMPLATE_ID = "doc_email_bill_electricity";
export const BILL_EMAIL_RENTAL_TEMPLATE_ID = "doc_email_bill_rental";

export const BILL_EMAIL_TEMPLATE_IDS = [BILL_EMAIL_ELECTRICITY_TEMPLATE_ID, BILL_EMAIL_RENTAL_TEMPLATE_ID] as const;

/** The email template for a bill, by the invoice template the bill prints with. Backup bills have none. */
const BACKUP_BILL_TEMPLATE_ID = "inv_fbr_backup_generation_bill";

export function billEmailTemplateIdFor(invoiceTemplateId: string | null | undefined): string | null {
  // The backup generation bill is an electricity bill for generator units, so it gets the electricity email.
  if (invoiceTemplateId === UTILITY_BILL_TEMPLATE_ID || invoiceTemplateId === BACKUP_BILL_TEMPLATE_ID) return BILL_EMAIL_ELECTRICITY_TEMPLATE_ID;
  if (invoiceTemplateId === RENTAL_BILL_TEMPLATE_ID) return BILL_EMAIL_RENTAL_TEMPLATE_ID;
  return null;
}

export type GrantedBillEmailTemplate = {
  templateId: string;
  name?: string;
  subject: string;
  bodyText: string;
};

/**
 * A bill email template by id, for this company, or null when the id is not a bill template, superadmin has
 * not granted it to the company, or it has no text.
 */
export async function resolveGrantedBillEmailTemplateById(
  tenantId: string,
  templateId: string | null | undefined,
): Promise<GrantedBillEmailTemplate | null> {
  if (!templateId || !(BILL_EMAIL_TEMPLATE_IDS as readonly string[]).includes(templateId)) return null;
  const resolved = await resolveEffectiveTemplate(tenantId, templateId).catch(() => null);
  if (!resolved?.granted) return null;
  const def = resolved.effectiveDefinition;
  const subject = typeof def.subject === "string" ? def.subject.trim() : "";
  const bodyText = typeof def.bodyText === "string" ? def.bodyText.trim() : "";
  if (!subject || !bodyText) return null;
  return { templateId, subject, bodyText, name: resolved.template.name };
}

/**
 * The bill email wording for this company and bill, or null when the document is not an electricity or
 * rental bill, superadmin has not granted the template to the company, or the template has no text.
 */
export async function resolveGrantedBillEmailTemplate(
  tenantId: string,
  invoiceTemplateId: string | null | undefined,
): Promise<GrantedBillEmailTemplate | null> {
  return resolveGrantedBillEmailTemplateById(tenantId, billEmailTemplateIdFor(invoiceTemplateId));
}

/** Every bill email template granted to the company, for the template picker in the send dialog. */
export async function listGrantedBillEmailTemplates(tenantId: string): Promise<GrantedBillEmailTemplate[]> {
  const all = await Promise.all(BILL_EMAIL_TEMPLATE_IDS.map((id) => resolveGrantedBillEmailTemplateById(tenantId, id)));
  return all.filter((item): item is GrantedBillEmailTemplate => item !== null);
}

let logoCache: Promise<Buffer> | null = null;

export function loadLakeCityBillLogo(): Promise<Buffer> {
  logoCache ??= readFile(path.join(process.cwd(), "public", LAKE_CITY_BILL_LOGO_PUBLIC_PATH)).catch((error) => {
    logoCache = null;
    throw error;
  });
  return logoCache;
}

export async function lakeCityBillLogoAttachment(): Promise<SendMailAttachment> {
  return {
    filename: "lake-city-logo.png",
    content: await loadLakeCityBillLogo(),
    contentId: LAKE_CITY_BILL_LOGO_CID,
    contentType: "image/png",
  };
}

/** Data URL of the logo, for previews where cid: images do not resolve. */
export async function lakeCityBillLogoDataUrl(): Promise<string> {
  return `data:image/png;base64,${(await loadLakeCityBillLogo()).toString("base64")}`;
}

/** The Lake City bill email HTML as it is sent: the logo is an inline cid: image. */
export function buildLakeCityBillSendHtml(bodyText: string, subject: string): string {
  return buildLakeCityBillEmailHtml({ bodyText, logoSrc: `cid:${LAKE_CITY_BILL_LOGO_CID}`, preheader: subject });
}

/** The same email for the in-app preview, with the logo inlined as a data URL. */
export async function buildLakeCityBillPreviewHtml(bodyText: string, subject: string): Promise<string> {
  return buildLakeCityBillEmailHtml({ bodyText, logoSrc: await lakeCityBillLogoDataUrl(), preheader: subject });
}

/** True when the HTML shows the inline Lake City logo, so the sender must attach it. */
export function referencesLakeCityBillLogo(html: string): boolean {
  return html.includes(`cid:${LAKE_CITY_BILL_LOGO_CID}`);
}
