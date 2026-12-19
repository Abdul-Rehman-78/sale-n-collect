import "server-only";

import { renderHtmlToPdf, renderInvoicePdfWithChromium } from "@/lib/invoice-pdf-chromium";
import { pdfPageCount } from "@/lib/invoice-templates/utility-bill/pdf-pages";
import { renderUtilityBillForDocument } from "@/lib/invoice-templates/utility-bill/server";

export type UtilityBillPdfResult =
  | { ok: true; pdf: Buffer }
  | { ok: false; status: number; message: string };

/**
 * Renders a bill's HTML page to PDF with the caller's session and checks it is exactly one page.
 * A bill that spills onto a second sheet is rejected rather than printed clipped or shrunk.
 */
export async function renderUtilityBillPdf(
  htmlUrl: string,
  sessionCookie: string,
  localeCookie?: string,
): Promise<UtilityBillPdfResult> {
  let pdf: Buffer;
  try {
    pdf = await renderInvoicePdfWithChromium(htmlUrl, sessionCookie, localeCookie);
  } catch (error) {
    console.error("[utility-bill] PDF render failed", error instanceof Error ? error.message : error);
    return { ok: false, status: 500, message: "PDF generation failed" };
  }
  return requireOnePage(pdf);
}

function requireOnePage(pdf: Buffer): UtilityBillPdfResult {
  const pages = pdfPageCount(pdf);
  if (pages !== 1) {
    return {
      ok: false,
      status: 422,
      message: `The bill renders on ${pages} pages. It must fit on one A4 sheet; shorten the company text or remove lines.`,
    };
  }
  return { ok: true, pdf };
}

/**
 * Renders a bill straight from its document: the same HTML the `invoice-html` route serves, printed from memory
 * with no session cookie (CPU audit #9, S1). The page route no longer loads the document and company a second
 * time through an HTTP request from Chromium. `engine: "failed"` means Chromium itself failed (not the bill), so
 * the caller can fall back to rendering the URL.
 */
export async function renderUtilityBillDocumentPdf(
  doc: Parameters<typeof renderUtilityBillForDocument>[0],
  company: Parameters<typeof renderUtilityBillForDocument>[1],
): Promise<UtilityBillPdfResult | { ok: false; engine: "failed" }> {
  const rendered = await renderUtilityBillForDocument(doc, company);
  if (!rendered.ok) return rendered;
  let pdf: Buffer;
  try {
    pdf = await renderHtmlToPdf(rendered.html);
  } catch (error) {
    console.error("[utility-bill] direct PDF render failed", error instanceof Error ? error.message : error);
    return { ok: false, engine: "failed" };
  }
  return requireOnePage(pdf);
}
