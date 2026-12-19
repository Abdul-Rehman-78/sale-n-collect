import type { LineInput } from "@/actions/documents";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";

export type CatalogQtyPricingFields = Pick<
  CatalogItemRecord,
  "qtyPricingEnabled" | "qtyPricingQty" | "qtyPricingRate" | "saleRate" | "purchaseRate"
>;

export function catalogItemHasQtyPricing(item: CatalogQtyPricingFields): boolean {
  return Boolean(item.qtyPricingEnabled && item.qtyPricingQty > 0);
}

/** Catalog stock on hand from Add Inventory (stock qty), when stock tracking is enabled. */
export function catalogItemStockOnHand(item: CatalogQtyPricingFields): number | null {
  if (!item.qtyPricingEnabled || item.qtyPricingQty <= 0) return null;
  return item.qtyPricingQty;
}

/** Remaining stock after quantities on the current invoice (all lines for the same item). */
export function invoiceStockRemainingAfterLines(
  stockOnHand: number,
  lines: ReadonlyArray<{ itemId: string; qty: number }>,
  itemId: string,
): number {
  const used = lines.reduce((sum, line) => {
    if (line.itemId !== itemId) return sum;
    const qty = Number.isFinite(line.qty) ? line.qty : 0;
    return sum + Math.max(0, qty);
  }, 0);
  return stockOnHand - used;
}

export function stockQtyPricingTotal(item: CatalogQtyPricingFields, mode: CatalogRateMode = "sale"): number {
  const unit = catalogUnitRate(item, mode);
  const qty = item.qtyPricingQty;
  if (item.qtyPricingRate > 0) return item.qtyPricingRate;
  return unit * qty;
}

export type CatalogRateMode = "sale" | "purchase";

export function catalogUnitRate(item: CatalogQtyPricingFields, mode: CatalogRateMode): number {
  return mode === "purchase" ? item.purchaseRate : item.saleRate;
}

/** Stock-qty mode: line qty follows catalog stock qty; unit rate stays the sale (or purchase) rate. */
export function patchLineQtyPackPricing(
  line: Pick<LineInput, "qty" | "rate" | "qtyPackRate">,
  item: CatalogQtyPricingFields,
  enabled: boolean,
  mode: CatalogRateMode = "sale",
): Partial<LineInput> {
  const unitRate = catalogUnitRate(item, mode);
  if (!enabled || !catalogItemHasQtyPricing(item)) {
    return {
      useQtyPackPricing: false,
      qtyPackRate: undefined,
      qty: line.qty > 0 ? line.qty : 1,
      rate: unitRate,
    };
  }
  const stockQty = item.qtyPricingQty;
  return {
    useQtyPackPricing: true,
    qtyPackRate: stockQtyPricingTotal(item, mode),
    qty: stockQty,
    rate: unitRate,
  };
}

export function patchLineQtyPackQty(
  line: Pick<LineInput, "qty" | "rate" | "qtyPackRate" | "useQtyPackPricing">,
  qty: number,
  item?: CatalogQtyPricingFields,
  mode: CatalogRateMode = "sale",
): Partial<LineInput> {
  const safeQty = Math.max(0, qty);
  const unitRate = line.rate > 0 ? line.rate : item ? catalogUnitRate(item, mode) : 0;
  return {
    qty: safeQty,
    qtyPackRate: safeQty * unitRate,
    rate: unitRate,
    useQtyPackPricing: line.useQtyPackPricing ?? true,
  };
}

/** Restore stock-qty UI when reopening a saved line for a catalog item. */
export function inferLineQtyPackState(
  line: Pick<LineInput, "qty" | "rate" | "itemId">,
  item: CatalogQtyPricingFields | undefined,
  mode: CatalogRateMode = "sale",
): Partial<LineInput> {
  if (!item || !catalogItemHasQtyPricing(item)) {
    return { useQtyPackPricing: false, qtyPackRate: undefined };
  }
  const unitRate = catalogUnitRate(item, mode);
  const matchesStock =
    Math.abs(line.qty - item.qtyPricingQty) < 1e-6 && Math.abs(line.rate - unitRate) < 0.02;
  if (matchesStock) {
    return {
      useQtyPackPricing: true,
      qtyPackRate: stockQtyPricingTotal(item, mode),
    };
  }
  return { useQtyPackPricing: false, qtyPackRate: undefined };
}
