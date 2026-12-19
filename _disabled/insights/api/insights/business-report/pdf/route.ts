import { NextResponse } from "next/server";
import { generateBusinessReportPdfBuffer } from "@/actions/business-report";
import type { ReportPeriodPreset } from "@/lib/analytics/report-period";
import { PermissionDeniedError, type PermissionKey } from "@/lib/permissions";
import { loadRequestPermissions, requireRequestPermission } from "@/lib/permissions/request-access";
import { meterRoute } from "@/lib/cpu-meter";

function parsePreset(value: string | null): ReportPeriodPreset {
  if (value === "daily" || value === "monthly" || value === "yearly") return value;
  return "monthly";
}

async function handlePOST(request: Request) {
  const ctx = await loadRequestPermissions();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await requireRequestPermission("main.ai.view" as PermissionKey);
    await requireRequestPermission("main.ai.report" as PermissionKey);
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw err;
  }

  let body: { preset?: string; fyId?: string; includeAi?: boolean } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const preset = parsePreset(body.preset ?? null);
  const { buffer, filename } = await generateBusinessReportPdfBuffer({
    preset,
    fyId: body.fyId,
    includeAi: Boolean(body.includeAi),
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export const POST = meterRoute("api:insights/business-report/pdf POST", handlePOST);
