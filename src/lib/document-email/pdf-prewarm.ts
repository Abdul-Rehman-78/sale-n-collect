import "server-only";

import { getDocumentByRoute } from "@/actions/documents";
import { loadDocumentPdfAttachment } from "@/lib/document-email/send-document-email";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";

/**
 * Renders a document's email PDF while the send dialog is open, so the Send click does not wait for
 * Chromium. The copy is only reused when the document has not changed since (same `updatedAt`) and
 * is under a few minutes old. It is held in this server's memory, so a different server instance
 * simply renders on send as before.
 */
type PdfAttachment = Awaited<ReturnType<typeof loadDocumentPdfAttachment>>;
type Entry = { updatedAt: string; expiresAt: number; pdf: Promise<PdfAttachment> };

const TTL_MS = 3 * 60_000;
const MAX_ENTRIES = 30;
const cache = new Map<string, Entry>();

function cacheKey(tenantId: string, documentType: string, documentId: string) {
  return `${tenantId}:${documentType}:${documentId}`;
}

function evictExpired() {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/**
 * Starts the render without waiting for it. The promise is wrapped so `await` returns at once; the
 * caller keeps the request alive with `after`.
 */
export async function startPdfPrewarm(documentType: string, documentRef: string): Promise<{ pdf: Promise<PdfAttachment> } | null> {
  const tenantId = await requireTenantId("Document");
  const doc = await getDocumentByRoute(documentType, documentRef);
  if (!doc) return null;
  const key = cacheKey(tenantId, documentType, doc.id);
  const updatedAt = String(doc.updatedAt ?? "");
  const existing = cache.get(key);
  if (existing && existing.updatedAt === updatedAt && existing.expiresAt > Date.now()) return { pdf: existing.pdf };

  const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
  // loadDocumentPdfAttachment reads the session cookie here, inside the request.
  const pdf = loadDocumentPdfAttachment(documentType, doc, party?.name ?? "").catch(() => null);
  cache.set(key, { updatedAt, expiresAt: Date.now() + TTL_MS, pdf });
  evictExpired();
  return { pdf };
}

/**
 * The prewarmed PDF for this exact version of the document, or null. Taken once: a second send of
 * the same document renders again.
 */
export async function takePrewarmedPdf(
  tenantId: string,
  documentType: string,
  doc: { id: string; updatedAt?: string | null },
): Promise<PdfAttachment> {
  const key = cacheKey(tenantId, documentType, doc.id);
  const entry = cache.get(key);
  if (!entry) return null;
  cache.delete(key);
  if (entry.expiresAt <= Date.now() || entry.updatedAt !== String(doc.updatedAt ?? "")) return null;
  return entry.pdf;
}
