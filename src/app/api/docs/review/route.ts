import { meterRoute } from "@/lib/cpu-meter";
import {
  reviewPurchaseDocument,
  reviewSaleDocument,
  reviewSaleInvoice,
} from "@/actions/documents";
import { reviewDocumentFastCore } from "@/lib/documents/save-document-core";
import type { SaveDocumentInput } from "@/lib/documents/save-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

type ReviewKind = "sale_invoice" | "purchase_document" | "sale_document";

function isReviewKind(value: unknown): value is ReviewKind {
  return value === "sale_invoice" || value === "purchase_document" || value === "sale_document";
}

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
      { ok: false, issues: [], message: "Cross-origin requests are not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { kind?: unknown; form?: SaveDocumentInput };
  try {
    body = (await request.json()) as { kind?: unknown; form?: SaveDocumentInput };
  } catch {
    return Response.json(
      { ok: false, issues: [], message: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isReviewKind(body?.kind) || !body?.form || typeof body.form !== "object") {
    return Response.json(
      { ok: false, issues: [], message: "Missing review type or document payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result =
    process.env.VITEST !== "true"
      ? await reviewDocumentFastCore(body.form, body.kind)
      : body.kind === "sale_invoice"
        ? await reviewSaleInvoice(body.form)
        : body.kind === "purchase_document"
          ? await reviewPurchaseDocument(body.form)
          : await reviewSaleDocument(body.form);

  const status = !result.ok && result.message === "Unauthorized" ? 401 : 200;
  return Response.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const POST = meterRoute("api:docs/review", handlePOST);
