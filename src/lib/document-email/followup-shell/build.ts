import "server-only";

import { extractDocumentFollowupMiddleBody } from "@/lib/document-email/followup-shell/extract";
import {
  bufferToDataUrl,
  companyLogoAttachment,
  loadHeaderLogoAttachment,
  parseCompanyLogoBytes,
} from "@/lib/document-email/followup-shell/logo";
import {
  mergeFollowupMiddleHtml,
  mergeFollowupPlainBody,
  mergeFollowupSubject,
} from "@/lib/document-email/followup-shell/merge";
import { middleHtmlToPlainText } from "@/lib/document-email/followup-shell/plain-text";
import { sanitizeFollowupMiddleHtml } from "@/lib/document-email/followup-shell/sanitize";
import { documentEmailBrand } from "@/lib/document-email/followup-shell/theme";
import type {
  BuildDocumentFollowupEmailPackageInput,
  BuildDocumentFollowupPreviewInput,
  DocumentFollowupEmailPackage,
} from "@/lib/document-email/followup-shell/types";
import { wrapDocumentFollowupEmail } from "@/lib/document-email/followup-shell/wrap";
import type { SendMailAttachment } from "@/lib/email/company-mail";

function resolveCompanyLogoBuffer(
  footer: BuildDocumentFollowupEmailPackageInput["footer"],
  logoOverrideBytes?: Buffer | string | null,
): Buffer | null {
  const raw = logoOverrideBytes ?? footer.logoBytes ?? null;
  if (!raw) return null;
  return parseCompanyLogoBytes(raw);
}

function buildHtmlMiddlePipeline(middleHtml: string, input: BuildDocumentFollowupEmailPackageInput): string {
  const extracted = extractDocumentFollowupMiddleBody(middleHtml);
  const sanitized = sanitizeFollowupMiddleHtml(extracted);
  return mergeFollowupMiddleHtml(sanitized, input.mergeContext);
}

/**
 * Build the branded document follow-up email package (Salesflow card + CID logos).
 */
export async function buildDocumentFollowupEmailPackage(
  input: BuildDocumentFollowupEmailPackageInput,
): Promise<DocumentFollowupEmailPackage> {
  const subject = mergeFollowupSubject(input.subject, input.mergeContext);

  if (input.mode === "plain") {
    const body = input.bodyText ?? "";
    const text = mergeFollowupPlainBody(body, input.mergeContext);
    return { subject, html: "", text, attachments: [] };
  }

  const middleHtml = input.middleHtml ?? "";
  const mergedMiddle = buildHtmlMiddlePipeline(middleHtml, input);
  const text = middleHtmlToPlainText(mergedMiddle);
  const preheader = (input.preheader ?? subject).trim();

  const brand = documentEmailBrand(input.brand);
  const headerAttachment = await loadHeaderLogoAttachment(brand);
  const attachments: SendMailAttachment[] = [headerAttachment];

  let companyLogoCid: string | null = null;
  const logoBuf = resolveCompanyLogoBuffer(input.footer, input.logoOverrideBytes);
  if (logoBuf) {
    const companyAtt = companyLogoAttachment(logoBuf);
    attachments.push(companyAtt);
    companyLogoCid = `cid:${companyAtt.contentId}`;
  }

  const html = wrapDocumentFollowupEmail({
    middleHtml: mergedMiddle,
    preheader,
    footer: input.footer,
    headerLogoSrc: `cid:${brand.headerLogoCid}`,
    companyLogoSrc: companyLogoCid,
    brand,
  });

  return { subject, html, text, attachments };
}

/**
 * Preview HTML with inline data URLs instead of CID (iframe / admin preview only).
 */
export async function buildDocumentFollowupPreviewHtml(
  input: BuildDocumentFollowupPreviewInput,
): Promise<string> {
  const mergedMiddle = buildHtmlMiddlePipeline(input.middleHtml, {
    mode: "html",
    subject: input.subject,
    middleHtml: input.middleHtml,
    mergeContext: input.mergeContext,
    footer: input.footer,
    logoOverrideBytes: input.logoOverrideBytes,
    preheader: input.preheader,
  });
  const subject = mergeFollowupSubject(input.subject, input.mergeContext);
  const preheader = (input.preheader ?? subject).trim();

  const brand = documentEmailBrand(input.brand);
  const headerAttachment = await loadHeaderLogoAttachment(brand);
  const headerDataUrl = bufferToDataUrl(headerAttachment.content, headerAttachment.contentType ?? "image/png");

  let companyLogoSrc: string | null = null;
  if (input.companyLogoSrc !== undefined) {
    companyLogoSrc = input.companyLogoSrc;
  } else {
    const logoBuf = resolveCompanyLogoBuffer(input.footer, input.logoOverrideBytes);
    if (logoBuf) {
      const att = companyLogoAttachment(logoBuf);
      companyLogoSrc = bufferToDataUrl(att.content, att.contentType ?? "image/png");
    }
  }

  return wrapDocumentFollowupEmail({
    middleHtml: mergedMiddle,
    preheader,
    footer: input.footer,
    headerLogoSrc: headerDataUrl,
    companyLogoSrc,
    brand,
  });
}
