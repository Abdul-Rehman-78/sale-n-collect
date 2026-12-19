import { meterRoute } from "@/lib/cpu-meter";
import { saveDocument } from "@/actions/documents";
import { canUseFastSaveCore, saveDocumentFastCore } from "@/lib/documents/save-document-core";
import type { SaveDocumentInput } from "@/lib/documents/save-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function isSameOriginBrowserRequest(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return false;
  }
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function handlePOST(request: Request) {
  if (!isSameOriginBrowserRequest(request)) {
    return Response.json(
      { ok: false, message: "Cross-origin requests are not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let input: SaveDocumentInput;
  try {
    input = (await request.json()) as SaveDocumentInput;
  } catch {
    return Response.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!input || typeof input !== "object" || typeof input.type !== "string" || !input.action) {
    return Response.json(
      { ok: false, message: "Missing document type or action." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = canUseFastSaveCore(input)
    ? await saveDocumentFastCore(input)
    : await saveDocument(input);

  const status = !result.ok && result.message === "Unauthorized" ? 401 : 200;
  return Response.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const POST = meterRoute("api:docs/save", handlePOST);
