import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decodePdfBase64 } from "@/lib/purchase-import/storage";
import { verifyPurchaseImportSourceToken } from "@/lib/purchase-import/invoke";
import { consumePurchaseImportSourceTokenUse } from "@/lib/purchase-import/source-token-usage";
import { runUnscoped } from "@/lib/tenant-scope";
import { meterRoute } from "@/lib/cpu-meter";

// Firecrawl fetches the stored statement with a short-lived signed token (see firecrawl.ts).
async function handleGET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const payload = verifyPurchaseImportSourceToken(token);
  if (!payload || payload.importId !== id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Limited-use: a leaked URL only yields a few fetches within the TTL.
  const allowed = await consumePurchaseImportSourceTokenUse(payload.jti, payload.exp);
  if (!allowed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const row = await runUnscoped(() =>
    db.bankStatement.findFirst({ where: { id, tenantId: payload.tenantId }, select: "id,fileName,mimeType,fileData" }),
  );
  if (!row?.fileData) {
    return NextResponse.json({ error: "Statement not found" }, { status: 404 });
  }

  return new NextResponse(decodePdfBase64(row.fileData), {
    headers: {
      "Content-Type": row.mimeType || "application/pdf",
      "Cache-Control": "no-store",
    },
  });
}

export const GET = meterRoute("api:bank-statements/[id]/source GET", handleGET);
