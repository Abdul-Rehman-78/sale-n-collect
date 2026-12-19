import "server-only";

import { readAllPages } from "@/lib/bank-statement/store";
import { db } from "@/lib/db";
import { formatCollectionInvoiceNo, maxReferenceSequence } from "@/lib/collections/reference-sequence";
import { loadCollectionsPrefixes } from "@/lib/collections/settings";

export type CollectionsSequenceMax = { receivable: number; invoice: number; sale: number };

// Set once get_collections_sequence_max is known to be missing (migration not applied), so callers read the tables for a while.
let sequenceMaxRpcMissingUntil = 0;

/** Reads the RPC result defensively; null when it is not the expected shape. */
export function parseCollectionsSequenceMax(data: unknown): CollectionsSequenceMax | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);
  const receivable = num(d.receivable);
  const invoice = num(d.invoice);
  const sale = num(d.sale);
  return receivable === null || invoice === null || sale === null ? null : { receivable, invoice, sale };
}

/**
 * Highest receivable reference, collection invoice and (optionally) sale invoice sequence for a company in one
 * database call (CPU audit #9, S4: the paged table reads cost one round trip per 1,000 rows each). Returns null on
 * any failure, under Vitest and while the function is missing, so the caller falls back to reading the rows.
 */
export async function loadCollectionsSequenceMax(
  tenantId: string | null | undefined,
  prefixes: { receivable: string; invoice: string; sale?: string },
): Promise<CollectionsSequenceMax | null> {
  if (!tenantId || process.env.VITEST === "true" || Date.now() < sequenceMaxRpcMissingUntil) return null;
  try {
    const { getSupabaseServiceRole } = await import("@/lib/supabase/server");
    const { data, error } = await getSupabaseServiceRole().rpc("get_collections_sequence_max", {
      p_tenant: tenantId,
      p_ref_prefix: prefixes.receivable,
      p_invoice_prefix: prefixes.invoice,
      p_sale_prefix: prefixes.sale ?? null,
    });
    if (error) {
      if (/does not exist|schema cache|could not find the function/i.test(error.message ?? "")) {
        sequenceMaxRpcMissingUntil = Date.now() + 10 * 60_000;
      }
      return null;
    }
    return parseCollectionsSequenceMax(data);
  } catch {
    return null;
  }
}

async function sessionTenantId(): Promise<string | null> {
  if (process.env.VITEST === "true") return null;
  try {
    const { currentTenantId } = await import("@/lib/tenant-scope");
    return await currentTenantId();
  } catch {
    return null;
  }
}

/** RCV-2026-000123 — max existing sequence + collision-safe retry, per tenant. */
export async function nextReceivableReference(): Promise<string> {
  const settings = await loadCollectionsPrefixes();
  const prefix = settings.referencePrefix || "RCV";
  const year = new Date().getFullYear();
  const viaRpc = await loadCollectionsSequenceMax(await sessionTenantId(), {
    receivable: prefix,
    invoice: settings.invoicePrefix || "COL",
  });
  // PostgREST returns at most 1,000 rows per read, so a company past that size needs every page to see its highest
  // sequence (an unpaged read gave a stale maximum, so every insert hit the unique reference and the job retried 15 times).
  const rows = viaRpc
    ? []
    : await readAllPages((range) =>
        db.receivable.findMany({ select: "referenceNo", orderBy: { id: "asc" }, range }),
      );
  let seq = (viaRpc ? viaRpc.receivable : maxReferenceSequence(rows.map((r) => r.referenceNo), prefix)) + 1;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = `${prefix}-${year}-${String(seq).padStart(6, "0")}`;
    const clash = await db.receivable.findFirst({ where: { referenceNo: candidate } });
    if (!clash) return candidate;
    seq += 1;
  }
  return `${prefix}-${year}-${String(seq).padStart(6, "0")}`;
}

/** COL-0001 — separate series from ERP sale invoices. */
export async function nextCollectionInvoiceNo(): Promise<string> {
  const settings = await loadCollectionsPrefixes();
  const prefix = settings.invoicePrefix || "COL";
  const viaRpc = await loadCollectionsSequenceMax(await sessionTenantId(), {
    receivable: settings.referencePrefix || "RCV",
    invoice: prefix,
  });
  const rows = viaRpc
    ? []
    : await readAllPages((range) =>
        db.collectionInvoice.findMany({ select: "invoiceNo", orderBy: { id: "asc" }, range }),
      );
  let seq = (viaRpc ? viaRpc.invoice : maxReferenceSequence(rows.map((r) => r.invoiceNo), prefix)) + 1;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = formatCollectionInvoiceNo(prefix, seq);
    const clash = await db.collectionInvoice.findFirst({ where: { invoiceNo: candidate } });
    if (!clash) return candidate;
    seq += 1;
  }
  return formatCollectionInvoiceNo(prefix, seq);
}
