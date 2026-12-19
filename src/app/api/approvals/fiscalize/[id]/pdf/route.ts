import { NextResponse } from "next/server";
import { readCachedCollectionPdfAtPath } from "@/lib/collections/whatsapp-billing/document-pdf";
import { resolveRequestSession } from "@/lib/auth/request-session";
import { buildPrintFileName } from "@/lib/document-print";
import { db } from "@/lib/db";
import { canViewFiscalizeApproval } from "@/lib/fiscalize-approval";
import { permissionUserForSession } from "@/lib/permissions/request-access";
import { resolvePermissionsForRequest } from "@/lib/permissions/resolve";
import { renderAndStoreErpDocumentPdf, erpDocumentPdfCachePath } from "@/lib/whatsapp/inbox/dynamic-attachment";
import { sanitizeFileName } from "@/lib/sanitize-file-name";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Invoice PDF for an approval review. Access follows the approval (requester, assigned admin, or
 * anyone who can view sale invoices), not the document route's print permission. Served inline
 * so the review page can preview it; `?download=1` returns it as an attachment instead.
 *
 * Database round trips, in order: the session (one read, no profile lookup), then the approval, the
 * document and the permissions together, then the party and the stored PDF together. Permissions are
 * usually cached across requests, so they add no round trip on a warm instance. `?doc=<id>` names the
 * document so the lookups can run together; it is only used when it matches the approval's document.
 */
async function handleGET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await resolveRequestSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const url = new URL(request.url);
  const download = url.searchParams.get("download") === "1";
  const documentHint = url.searchParams.get("doc")?.trim() || null;
  const tenantId = session.tenantId;

  const permissionUser = await permissionUserForSession(session);
  const [resolved, approval, hintedDoc] = await Promise.all([
    resolvePermissionsForRequest(permissionUser),
    db.fiscalizeApproval.findFirst({ where: { id, tenantId } }),
    documentHint ? db.document.findFirst({ where: { id: documentHint, tenantId } }) : Promise.resolve(null),
  ]);
  if (!approval || !canViewFiscalizeApproval(approval, session.id, resolved)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const doc =
    hintedDoc && hintedDoc.id === approval.documentId
      ? hintedDoc
      : await db.document.findFirst({ where: { id: approval.documentId, tenantId } });
  if (!doc || doc.type !== "sale_invoice") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const cachePath = erpDocumentPdfCachePath(tenantId, "sale_invoice", doc);
  const [stored, party] = await Promise.all([
    readCachedCollectionPdfAtPath(cachePath),
    doc.partyId ? db.party.findFirst({ where: { id: doc.partyId } }) : Promise.resolve(null),
  ]);
  const partyName = party?.name ?? "";
  const fileName = `${buildPrintFileName(doc.number || "Invoice", partyName)}.pdf`;

  let content: Buffer | null = stored?.length ? stored : null;
  if (!content) {
    const rendered = await renderAndStoreErpDocumentPdf({
      tenantId,
      documentType: "sale_invoice",
      doc,
      partyName,
      filename: fileName,
      cachePath,
    });
    content = rendered?.content ?? null;
  }
  if (!content) {
    return NextResponse.json(
      { error: "The invoice PDF could not be prepared. Try again." },
      { status: 500 },
    );
  }

  return new NextResponse(new Uint8Array(content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(content.byteLength),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${sanitizeFileName(fileName)}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const GET = meterRoute("api:approvals/fiscalize/[id]/pdf GET", handleGET);
