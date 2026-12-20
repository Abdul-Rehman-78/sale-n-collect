import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { renderCollectionInvoiceHtml } from "@/lib/collections/invoice-html";
import { collectionPrintErrorHtml } from "@/lib/collections/print-error-html";
import { loadCollectionInvoicePrintData } from "@/lib/collections/print-data";
import { currentTenantId } from "@/lib/tenant-scope";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";

const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

function htmlError(status: number, title: string, detail: string) {
  return new NextResponse(collectionPrintErrorHtml(title, detail), {
    status,
    headers: HTML_HEADERS,
  });
}

/** Full-page HTML used by the in-app preview iframe and the Chromium PDF renderer. */
async function handleGET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return htmlError(401, "Sign in required", "Open Amekit Sales and Collect and sign in, then refresh this preview.");
  }

  const tenantId = await currentTenantId();
  if (!tenantId) {
    return htmlError(
      403,
      "Company not selected",
      "Choose a company in the ERP (or use Exit company in the superadmin console) and try again.",
    );
  }

  const { id } = await context.params;
  const data = await loadCollectionInvoicePrintData(id);
  if (!data) {
    return htmlError(
      404,
      "Invoice not found",
      "This collection invoice is missing or is not available for the current company.",
    );
  }

  return new NextResponse(renderCollectionInvoiceHtml(data), {
    headers: HTML_HEADERS,
  });
}

export const GET = meterRoute("api:collections/invoices/[id]/print GET", handleGET);
