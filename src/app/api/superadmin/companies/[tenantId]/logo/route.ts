import { requireSuperadmin } from "@/lib/auth/session";
import { SIDEBAR_LOGO_KEY } from "@/lib/app-settings";
import { meterRoute } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";

export const runtime = "nodejs";

const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

/** Serves the logo shown in the company ERP sidebar (My Company) to the superadmin company header. 404 when none is uploaded. */
async function handle(_request: Request, context: { params: Promise<{ tenantId: string }> }) {
  await requireSuperadmin();
  const tenantId = (await context.params).tenantId?.trim();
  if (!tenantId || tenantId === PLATFORM_TENANT) return new Response(null, { status: 404 });

  const row = await runUnscoped(() =>
    db.appSetting.findFirst({ where: { tenantId, key: SIDEBAR_LOGO_KEY } }),
  );
  const match = DATA_URL.exec(row?.value?.trim() ?? "");
  if (!match) return new Response(null, { status: 404 });

  const bytes = Buffer.from(match[2]!.replace(/\s+/g, ""), "base64");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": match[1]!.toLowerCase(),
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const GET = meterRoute("api:superadmin/companies/[tenantId]/logo GET", handle);
