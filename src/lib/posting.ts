import { db } from "@/lib/db";
import { planJournal, planStockMoves } from "@/lib/document-post-plan";
import { ledgerAmounts } from "@/lib/document-totals";
import { chainAlreadyMovedStock } from "@/lib/document-stock";
import type { DocumentWithRelations } from "@/types/database";
import { nowIso } from "@/lib/format";
import { DOCUMENT_META, PREFIX } from "@/lib/nav";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { requireTenantId } from "@/lib/tenant-scope";

export async function nextNumber(type: string) {
  const prefix = PREFIX[type] || "DOC";
  if (process.env.VITEST !== "true") {
    try {
      const tenantId = await requireTenantId("Document");
      const allocated = await db.rpc<string>("allocate_next_document_number", {
        p_tenant_id: tenantId,
        p_type: type,
        p_prefix: prefix,
      });
      if (typeof allocated === "string" && allocated.trim()) {
        return allocated.trim();
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error ?? "");
      if (!/allocate_next_document_number|PGRST202|does not exist/i.test(msg)) {
        throw error;
      }
    }
  }

  const docs = await db.document.findMany({
    where: { type, number: { startsWith: `${prefix}-` } },
    select: "number",
  });

  let maxSeq = 0;
  for (const doc of docs) {
    const match = doc.number.match(new RegExp(`^${prefix}-(\\d+)$`));
    if (match) maxSeq = Math.max(maxSeq, Number.parseInt(match[1], 10));
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = `${prefix}-${String(maxSeq + 1 + attempt).padStart(4, "0")}`;
    const clash = await db.document.findFirst({
      where: { type, number: candidate },
      select: "id",
    });
    if (!clash) return candidate;
  }

  throw new Error("Could not allocate a unique document number");
}

export { lineTotals } from "@/lib/document-totals";

export async function applyStock(documentId: string) {
  const doc = (await db.document.findUnique({
    where: { id: documentId },
    include: { lines: true },
  })) as DocumentWithRelations | null;
  if (!doc) return;
  const meta = DOCUMENT_META[doc.type];
  const loc = doc.locationId || (await db.location.findFirst({ where: { isDefault: true } }))?.id;
  if (!loc) return;

  if (doc.type === "stock_adjust") {
    for (const line of doc.lines) {
      await db.stockMove.create({
        data: {
          itemId: line.itemId,
          locationId: loc,
          qty: line.qty,
          documentId: doc.id,
          reason: "adjust",
          date: doc.date,
        },
      });
    }
    return;
  }

  if (doc.type === "stock_transfer") {
    const dest = doc.notes.startsWith("TO:") ? doc.notes.slice(3).split("|")[0] : loc;
    for (const line of doc.lines) {
      await db.stockMove.createMany({
        data: [
          { itemId: line.itemId, locationId: loc, qty: -Math.abs(line.qty), documentId: doc.id, reason: "transfer-out", date: doc.date },
          { itemId: line.itemId, locationId: dest, qty: Math.abs(line.qty), documentId: doc.id, reason: "transfer-in", date: doc.date },
        ],
      });
    }
    return;
  }

  if (!meta?.stock || meta.stock === "none") return;
  const related = [];
  if (doc.sourceId) {
    const source = await db.document.findUnique({ where: { id: doc.sourceId } });
    if (source) related.push(source);
  }
  const children = await db.document.findMany({ where: { sourceId: doc.id } });
  related.push(...children);
  if (chainAlreadyMovedStock(doc, related)) return;
  // A post that already wrote moves must not write them again if status never
  // flipped to posted. Update clears moves first via repostDocument.
  const existingMoves = await db.stockMove.findMany({ where: { documentId: doc.id }, take: 1 });
  if (existingMoves.length) return;
  const sign = meta.stock === "out" ? -1 : 1;
  for (const line of doc.lines) {
    await db.stockMove.create({
      data: {
        itemId: line.itemId,
        locationId: loc,
        qty: sign * line.qty,
        documentId: doc.id,
        reason: doc.type,
        date: doc.date,
      },
    });
  }
}

type PostDocument = DocumentWithRelations & { tenantId: string; number: string; grandTotal: number; subtotal: number; taxAmount: number; discount: number };

/** Pure in-memory post planner for atomic commit RPCs that already loaded accounts, location & chain. */
export function planPostFromContext(
  doc: Parameters<typeof planStockMoves>[0] & Parameters<typeof planJournal>[0],
  locationId: string | null,
  related: Parameters<typeof planStockMoves>[2],
  accounts: ReadonlyArray<{ id: string; code: string }>,
) {
  const byCode = (code: string) => accounts.find((row) => row.code === code) ?? null;
  const createId = () => crypto.randomUUID();
  return {
    moves: planStockMoves(doc, locationId, related, createId),
    journal: planJournal(
      doc,
      {
        ar: byCode("1100"),
        ap: byCode("2000"),
        sales: byCode("4000"),
        tax: byCode("2100"),
        inv: byCode("1200"),
      },
      createId,
    ),
  };
}

async function loadPostDocument(documentId: string) {
  const doc = (await db.document.findUnique({
    where: { id: documentId },
    include: { lines: true },
  })) as PostDocument | null;
  if (!doc) throw new Error("Document not found.");
  const [location, source, children, accounts] = await Promise.all([
    doc.locationId ? Promise.resolve(null) : db.location.findFirst({ where: { isDefault: true } }),
    doc.sourceId ? db.document.findUnique({ where: { id: doc.sourceId } }) : Promise.resolve(null),
    db.document.findMany({ where: { sourceId: doc.id } }),
    db.account.findMany({ where: { code: { in: ["1100", "2000", "4000", "2100", "1200"] } } }),
  ]);
  const locationId = doc.locationId || location?.id || null;
  const related = source ? [source, ...children] : children;
  // If legacy data has duplicate codes, preserve the previous findFirst behavior.
  const account = async (code: string) => {
    const matches = accounts.filter((row) => row.code === code);
    return matches.length > 1 ? db.account.findFirst({ where: { code } }) : matches[0] ?? null;
  };
  const [ar, ap, sales, tax, inv] = await Promise.all(["1100", "2000", "4000", "2100", "1200"].map(account));
  const createId = () => crypto.randomUUID();
  return {
    tenantId: doc.tenantId,
    moves: planStockMoves(doc, locationId, related, createId),
    journal: planJournal(doc, { ar, ap, sales, tax, inv }, createId),
  };
}

function postRpcError(error: { message?: string; details?: string; code?: string }) {
  const message = [error.message, error.details, error.code].filter(Boolean).join(" — ");
  if (message.includes("document_not_draft")) {
    return new Error("This document is already posted. Use Update to change it.");
  }
  if (message.includes("document_not_posted")) return new Error("Only posted documents can be updated.");
  if (message.includes("document_not_found")) return new Error("Document not found.");
  return new Error(message || "Could not post document");
}

/** Lock the draft and write stock, the journal, and posted status in one transaction. */
export async function commitDocumentPost(documentId: string, updatedAt: string) {
  const planned = await loadPostDocument(documentId);
  const { error } = await getSupabaseServiceRole().rpc("commit_document_post", {
    p_id: documentId,
    p_tenant_id: planned.tenantId,
    p_moves: planned.moves,
    p_journal: planned.journal,
    p_updated_at: updatedAt,
  });
  if (error) throw postRpcError(error);
}

/** Replace stock and the journal for a posted document in one transaction. */
export async function replaceDocumentPost(documentId: string, updatedAt: string) {
  const planned = await loadPostDocument(documentId);
  const { error } = await getSupabaseServiceRole().rpc("replace_document_post", {
    p_id: documentId,
    p_tenant_id: planned.tenantId,
    p_moves: planned.moves,
    p_journal: planned.journal,
    p_updated_at: updatedAt,
  });
  if (error) throw postRpcError(error);
}

export async function postLedger(documentId: string) {
  const doc = await db.document.findUnique({ where: { id: documentId } });
  if (!doc || doc.grandTotal === 0) return;
  const ar = await db.account.findFirst({ where: { code: "1100" } });
  const ap = await db.account.findFirst({ where: { code: "2000" } });
  const sales = await db.account.findFirst({ where: { code: "4000" } });
  const tax = await db.account.findFirst({ where: { code: "2100" } });
  const inv = await db.account.findFirst({ where: { code: "1200" } });
  if (!ar || !ap || !sales || !tax || !inv) return;
  const existingEntry = await db.journalEntry.findFirst({
    where: { number: `JV-${doc.number}`, memo: doc.number, source: doc.type },
  });
  if (existingEntry) return;

  const saleTypes = ["sale_invoice", "sale_invoice_nontax"];
  const purchaseTypes = ["purchase_invoice", "purchase_invoice_nontax", "import_purchase"];

  const amounts = ledgerAmounts(doc);
  if (saleTypes.includes(doc.type)) {
    await db.journalEntry.create({
      data: {
        date: doc.date,
        number: `JV-${doc.number}`,
        memo: doc.number,
        source: doc.type,
        lines: {
          create: [
            { accountId: ar.id, debit: doc.grandTotal, credit: 0 },
            { accountId: sales.id, debit: 0, credit: amounts.net },
            { accountId: tax.id, debit: 0, credit: amounts.tax },
          ],
        },
      },
    });
  }
  if (purchaseTypes.includes(doc.type)) {
    await db.journalEntry.create({
      data: {
        date: doc.date,
        number: `JV-${doc.number}`,
        memo: doc.number,
        source: doc.type,
        lines: {
          create: [
            { accountId: inv.id, debit: amounts.net, credit: 0 },
            { accountId: tax.id, debit: amounts.tax, credit: 0 },
            { accountId: ap.id, debit: 0, credit: doc.grandTotal },
          ],
        },
      },
    });
  }
}

export async function reverseStock(documentId: string) {
  await db.stockMove.deleteMany({ where: { documentId } });
}

export async function reverseLedger(documentId: string) {
  const doc = await db.document.findUnique({ where: { id: documentId } });
  if (!doc) return;
  const entries = await db.journalEntry.findMany({
    where: { memo: doc.number, source: doc.type },
  });
  for (const entry of entries) {
    await db.journalLine.deleteMany({ where: { entryId: entry.id } });
    await db.journalEntry.deleteMany({ where: { id: entry.id } });
  }
}

/** Remove prior stock/ledger postings for a document, then re-apply from current lines. */
export async function repostDocument(documentId: string) {
  await reverseStock(documentId);
  await reverseLedger(documentId);
  await applyStock(documentId);
  await postLedger(documentId);
}

export async function audit(entity: string, entityId: string, action: string, payload: unknown = {}) {
  await db.auditEvent.create({
    data: {
      entity,
      entityId,
      action,
      payload: JSON.stringify(payload),
      createdAt: nowIso(),
    },
  });
}
