import { isPostedDocument, isPurchaseGrnType, isPurchasePoType, isPurchaseSpendType } from "@/lib/analytics/cohorts";
import type { Document } from "@/types/database";

export type PurchaseChainIndex = {
  byId: Map<string, Document>;
  grnByPoId: Map<string, Document[]>;
  piBySourceId: Map<string, Document[]>;
};

export function buildPurchaseChainIndex(docs: Document[]): PurchaseChainIndex {
  const byId = new Map<string, Document>();
  const grnByPoId = new Map<string, Document[]>();
  const piBySourceId = new Map<string, Document[]>();

  for (const doc of docs) {
    byId.set(doc.id, doc);
    if (isPurchaseGrnType(doc.type) && doc.sourceId) {
      const list = grnByPoId.get(doc.sourceId) ?? [];
      list.push(doc);
      grnByPoId.set(doc.sourceId, list);
    }
    if (isPurchaseSpendType(doc.type) && doc.sourceId) {
      const list = piBySourceId.get(doc.sourceId) ?? [];
      list.push(doc);
      piBySourceId.set(doc.sourceId, list);
    }
  }

  return { byId, grnByPoId, piBySourceId };
}

export function resolveGrnFromPo(po: Document, index: PurchaseChainIndex) {
  return index.grnByPoId.get(po.id) ?? [];
}

export function resolvePiFromGrn(grn: Document, index: PurchaseChainIndex) {
  return index.piBySourceId.get(grn.id) ?? [];
}

/** Two-hop: PO ← GRN ← PI */
export function resolvePiFromPo(po: Document, index: PurchaseChainIndex) {
  const grns = resolveGrnFromPo(po, index);
  return grns.flatMap((grn) => resolvePiFromGrn(grn, index));
}

export function postedChildGrns(po: Document, index: PurchaseChainIndex) {
  return resolveGrnFromPo(po, index).filter((d) => isPostedDocument(d));
}

export function postedChildPis(source: Document, index: PurchaseChainIndex) {
  return resolvePiFromGrn(source, index).filter((d) => isPostedDocument(d));
}

export function isOpenPostedPo(po: Document, index: PurchaseChainIndex) {
  if (!isPurchasePoType(po.type) || !isPostedDocument(po)) return false;
  return postedChildGrns(po, index).length === 0;
}

export function isGrnWithoutPostedPi(grn: Document, index: PurchaseChainIndex) {
  if (!isPurchaseGrnType(grn.type) || !isPostedDocument(grn)) return false;
  return postedChildPis(grn, index).length === 0;
}

export function listOpenPostedPos(docs: Document[], index: PurchaseChainIndex) {
  return docs.filter((d) => isOpenPostedPo(d, index));
}

export function listGrnWithoutPostedPi(docs: Document[], index: PurchaseChainIndex) {
  return docs.filter((d) => isGrnWithoutPostedPi(d, index));
}

export function directPostedPiCount(docs: Document[]) {
  return docs.filter(
    (d) => isPurchaseSpendType(d.type) && isPostedDocument(d) && !d.sourceId
  ).length;
}
