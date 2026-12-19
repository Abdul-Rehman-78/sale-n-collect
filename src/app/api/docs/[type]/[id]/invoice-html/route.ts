import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDocumentByRoute } from "@/actions/documents";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { resolveCompanyForSession } from "@/lib/company-context";
import { documentActionKey, documentViewKey } from "@/lib/permissions";
import { hasPermission } from "@/lib/permissions/require";
import { loadRequestPermissions } from "@/lib/permissions/request-access";
import { renderUtilityBillForDocument } from "@/lib/invoice-templates/utility-bill/server";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * HTML of an invoice that uses a template bundle (the electricity bill). The PDF, email and
 * print preview all load this page, so the printed copy matches the on-screen one.
 */
async function handleGET(
  _request: Request,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  const ctx = await loadRequestPermissions();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const jar = await cookies();
  if (!jar.get(SESSION_COOKIE)?.value) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { type, id } = await params;
  const printKey = documentActionKey(type, "print");
  const viewKey = documentViewKey(type);
  if (!hasPermission(printKey, ctx.resolved) && !hasPermission(viewKey, ctx.resolved)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const doc = await getDocumentByRoute(type, decodeURIComponent(id));
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const company = await resolveCompanyForSession().catch(() => null);
  const result = await renderUtilityBillForDocument(doc, company);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  // On screen the bill sits on white, keeping the same page margin as print.
  const html = `${result.html}<style>@media screen{html,body{background:#fff}}</style>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Inline stylesheet from the bundle; images only from this app and PNG data URLs (QR).
      "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'none'; frame-ancestors 'self'",
    },
  });
}

export const GET = meterRoute("api:docs/[type]/[id]/invoice-html GET", handleGET);
