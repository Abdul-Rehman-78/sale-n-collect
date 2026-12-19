import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decodePdfBase64 } from "@/lib/purchase-import/storage";
import { verifyPurchaseImportSourceToken } from "@/lib/purchase-import/invoke";
import { consumePurchaseImportSourceTokenUse } from "@/lib/purchase-import/source-token-usage";
import { sanitizeFileName } from "@/lib/sanitize-file-name";
import { runUnscoped } from "@/lib/tenant-scope";
import { meterRoute } from "@/lib/cpu-meter";

async function handleGET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const payload = verifyPurchaseImportSourceToken(token);
  if (!payload || payload.importId !== id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Tokens are limited-use: a leaked URL only yields a few fetches within the TTL.
  const allowed = await consumePurchaseImportSourceTokenUse(payload.jti, payload.exp);
  if (!allowed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const row = await runUnscoped(() =>
    db.purchaseDocumentImport.findFirst({
      where: { id: payload.importId, tenantId: payload.tenantId },
    })
  );

  if (!row?.fileData) {
    return NextResponse.json({ error: "PDF not found" }, { status: 404 });
  }

  const bytes = decodePdfBase64(row.fileData);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": row.mimeType || "application/pdf",
      "Content-Disposition": `inline; filename="${sanitizeFileName(row.fileName)}"`,
      "Cache-Control": "no-store",
    },
  });
}

export const GET = meterRoute("api:purchase-imports/[id]/source GET", handleGET);
