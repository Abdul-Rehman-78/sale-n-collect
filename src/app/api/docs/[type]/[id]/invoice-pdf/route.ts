import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { loadDocumentByRoute, loadDocumentPrintBundle } from "@/lib/document-detail-load";
import { appBaseUrlFromRequest } from "@/lib/app-base-url";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { LOCALE_COOKIE } from "@/lib/i18n/locale";
import { buildPrintFileName } from "@/lib/document-print";
import { documentInvoiceHtmlHref, documentPrintEmbedHref, usesInvoiceTemplateBundle } from "@/lib/document-routes";
import { invoicePdfResponse } from "@/lib/invoice-pdf-response";
import { renderUtilityBillDocumentPdf, renderUtilityBillPdf } from "@/lib/invoice-templates/utility-bill/pdf";
import { resolveCompanyForSession } from "@/lib/company-context";
import { createHash } from "node:crypto";
import { sanitizeFileName } from "@/lib/sanitize-file-name";
import { db } from "@/lib/db";
import { documentActionKey, documentViewKey } from "@/lib/permissions";
import { hasPermission } from "@/lib/permissions/require";
import { loadRequestPermissions } from "@/lib/permissions/request-access";
import { meterCpu, meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function handleGET(
  request: Request,
  { params }: { params: Promise<{ type: string; id: string }> }
) {
  const ctx = await loadRequestPermissions();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const jar = await cookies();
  const sessionRaw = jar.get(SESSION_COOKIE)?.value;
  if (!sessionRaw) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { type, id } = await params;

  const printKey = documentActionKey(type, "print");
  const viewKey = documentViewKey(type);
  if (!hasPermission(printKey, ctx.resolved) && !hasPermission(viewKey, ctx.resolved)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // One database call gives the document and its party name. Chromium then loads the embed print page,
  // which reads the same bundle itself. `undefined` means the function is missing: read them separately.
  const ref = decodeURIComponent(id);
  const bundle = await loadDocumentPrintBundle(type, ref);
  const doc = bundle ? bundle.doc : bundle === null ? null : await loadDocumentByRoute(type, ref);
  if (!doc) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const party = bundle
    ? bundle.party
    : doc.partyId
      ? await db.party.findFirst({ where: { id: doc.partyId }, select: "id,name" })
      : null;
  const fileName = `${buildPrintFileName(doc.number || "Invoice", party?.name)}.pdf`;

  const baseUrl = appBaseUrlFromRequest();

  // Short hash so the audit can count repeat renders of one document without storing its number (CPU audit #9, S1).
  const docKey = createHash("sha1").update(`${ctx.user.tenantId ?? ""}|${doc.id}`).digest("hex").slice(0, 8);

  if (usesInvoiceTemplateBundle(doc)) {
    const rendered = await meterCpu("invoice-pdf:bundle", async (handle) => {
      handle.meta.docKey = docKey;
      // Direct render: no second document load and no Chromium request back to this app. A Chromium failure
      // (not a bill problem) falls back to the URL render.
      const full = await loadDocumentByRoute(type, ref);
      if (full) {
        const company = await resolveCompanyForSession().catch(() => null);
        const direct = await renderUtilityBillDocumentPdf(full, company);
        if (!("engine" in direct)) {
          handle.meta.path = "direct";
          return direct;
        }
      }
      handle.meta.path = "url";
      return renderUtilityBillPdf(
        `${baseUrl}${documentInvoiceHtmlHref(type, doc)}`,
        sessionRaw,
        jar.get(LOCALE_COOKIE)?.value,
      );
    });
    if (!rendered.ok) {
      return NextResponse.json({ error: rendered.message }, { status: rendered.status });
    }
    return new NextResponse(new Uint8Array(rendered.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${sanitizeFileName(fileName)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const printUrl = `${baseUrl}${documentPrintEmbedHref(type, doc)}`;

  return meterCpu("invoice-pdf:standard", async (handle) => {
    handle.meta.docKey = docKey;
    return invoicePdfResponse({
      printUrl,
      sessionCookie: sessionRaw,
      localeCookie: jar.get(LOCALE_COOKIE)?.value,
      fileName,
      disposition: "attachment",
    });
  });
}

export const GET = meterRoute("api:docs/[type]/[id]/invoice-pdf GET", handleGET);
