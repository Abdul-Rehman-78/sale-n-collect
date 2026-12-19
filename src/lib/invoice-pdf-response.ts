import "server-only";
import { NextResponse } from "next/server";
import { renderInvoicePdfWithChromium } from "@/lib/invoice-pdf-chromium";
import { sanitizeFileName } from "@/lib/sanitize-file-name";

/**
 * Renders a sale document's print page to PDF with the caller's session and returns it as a
 * Response. `inline` lets a browser preview the PDF in an iframe; `attachment` downloads it.
 * Shared by the document PDF route and the fiscalize approval review route.
 */
export async function invoicePdfResponse(input: {
  printUrl: string;
  sessionCookie: string;
  localeCookie?: string;
  fileName: string;
  disposition: "inline" | "attachment";
}): Promise<NextResponse> {
  try {
    const pdf = await renderInvoicePdfWithChromium(input.printUrl, input.sessionCookie, input.localeCookie);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${input.disposition}; filename="${sanitizeFileName(input.fileName)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("invoice-pdf-chromium failed", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "PDF generation failed" },
      { status: 500 },
    );
  }
}
