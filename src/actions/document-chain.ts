"use server";

import { db } from "@/lib/db";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export type DocumentChainLink = { id: string; type: string; number: string; cancelled: boolean };
export type DocumentChain = { source: DocumentChainLink | null; children: DocumentChainLink[] };

function chainLink(row: { id: string; type: string; number: string; cancelled?: boolean | null }): DocumentChainLink {
  return { id: row.id, type: row.type, number: row.number, cancelled: Boolean(row.cancelled) };
}

/** The document this one was converted from, and the documents converted from it. */
export async function getSaleDocumentChain(documentId: string): Promise<DocumentChain> {
  await requireSessionPermissions();
  const doc = await db.document.findUnique({ where: { id: documentId } });
  if (!doc) return { source: null, children: [] };
  const [source, children] = await Promise.all([
    doc.sourceId ? db.document.findUnique({ where: { id: doc.sourceId } }) : Promise.resolve(null),
    db.document.findMany({ where: { sourceId: doc.id } }),
  ]);
  return {
    source: source ? chainLink(source) : null,
    children: children.map(chainLink),
  };
}
