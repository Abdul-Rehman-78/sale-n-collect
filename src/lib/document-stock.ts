import { DOCUMENT_META } from "@/lib/nav";

export type StockDirection = "in" | "out";

export function stockDirection(type: string): StockDirection | null {
  const stock = DOCUMENT_META[type]?.stock;
  return stock === "in" || stock === "out" ? stock : null;
}

type ChainDocument = { type: string; status: string; cancelled?: boolean };

/** True when a posted document in the convert chain already moved stock the same way. */
export function chainAlreadyMovedStock(doc: { type: string }, related: ChainDocument[]) {
  const direction = stockDirection(doc.type);
  if (!direction) return false;
  return related.some(
    (other) => other.status === "posted" && !other.cancelled && stockDirection(other.type) === direction,
  );
}
