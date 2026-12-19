import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decodePdfBase64 } from "@/lib/purchase-import/storage";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import { importModuleOf } from "@/lib/purchase-import/constants";
import { loadRequestPermissions } from "@/lib/permissions/request-access";
import { sanitizeFileName } from "@/lib/sanitize-file-name";
import { meterRoute } from "@/lib/cpu-meter";

const PURCHASE_VIEW = "purchases.import.view" as PermissionKey;
const SALE_VIEW = "sales.import.view" as PermissionKey;

async function handleGET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await loadRequestPermissions();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const row = await db.purchaseDocumentImport.findFirst({ where: { id } });
  if (!row?.fileData) {
    const canSee =
      hasPermission(PURCHASE_VIEW, ctx.resolved) || hasPermission(SALE_VIEW, ctx.resolved);
    if (!canSee) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "PDF not found" }, { status: 404 });
  }
  const viewKey = importModuleOf(row.documentType) === "sale" ? SALE_VIEW : PURCHASE_VIEW;
  if (!hasPermission(viewKey, ctx.resolved)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const bytes = decodePdfBase64(row.fileData);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": row.mimeType || "application/pdf",
      "Content-Disposition": `inline; filename="${sanitizeFileName(row.fileName)}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export const GET = meterRoute("api:purchase-imports/[id]/pdf GET", handleGET);
