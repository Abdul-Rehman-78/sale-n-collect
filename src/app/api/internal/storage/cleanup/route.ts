import { NextResponse } from "next/server";
import { pruneExpiredCollectionPdfCache } from "@/lib/collections/whatsapp-billing/pdf-cache-cleanup";
import { meterRoute } from "@/lib/cpu-meter";
import { bearerTokenFrom, secretsMatch } from "@/lib/email-center/lifecycle/tick";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

async function handlePOST(request: Request) {
  const expected = process.env.EMAIL_TICK_SECRET?.trim() ?? "";
  if (!expected) {
    return NextResponse.json(
      { ok: false, error: "cleanup_not_configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const provided = bearerTokenFrom(request.headers.get("authorization"));
  if (!provided || !secretsMatch(provided, expected)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    ttlDays?: number;
    limit?: number;
    dryRun?: boolean;
  };

  const result = await pruneExpiredCollectionPdfCache({
    ttlDays: typeof body.ttlDays === "number" ? body.ttlDays : undefined,
    limit: typeof body.limit === "number" ? body.limit : undefined,
    dryRun: body.dryRun === true,
  });

  return NextResponse.json(result, {
    status: result.ok ? 200 : 500,
    headers: { "Cache-Control": "no-store" },
  });
}

export const POST = meterRoute("api:internal/storage/cleanup POST", handlePOST);
