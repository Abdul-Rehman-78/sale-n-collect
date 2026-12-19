import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { searchEditorParties } from "@/lib/lookups";
import { currentTenantId } from "@/lib/tenant-scope";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";

/**
 * Party search for the document editors' pickers. A plain route instead of a server action: the browser runs
 * server actions one at a time, so a search would wait behind the editor's full lookup load.
 */
async function handleGET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const tenantId = await currentTenantId();
  if (!tenantId) return NextResponse.json({ error: "Company not selected." }, { status: 403 });

  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") === "vendor" ? "vendor" : "customer";
  const query = (url.searchParams.get("q") ?? "").slice(0, 80);
  const parties = await searchEditorParties(kind, query);
  return NextResponse.json({ parties }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = meterRoute("api:editor/parties GET", handleGET);
