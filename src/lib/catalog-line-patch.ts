export type CatalogLineRateMode = "sale" | "purchase";

type CatalogRates = {
  sku: string;
  showItemNumberOnInvoice?: boolean;
  hsCode?: string | null;
  saleRate: number;
  purchaseRate: number;
  taxRate: number;
};

type LineRates = {
  hsCode?: string | null;
  taxRate: number;
};

function finite(value: number | undefined | null) {
  return typeof value === "number" && Number.isFinite(value);
}

/** Rate and tax copied onto a document line when a catalog item is picked. */
export function catalogLinePatch(
  item: CatalogRates,
  row: LineRates,
  taxOn: boolean,
  mode: CatalogLineRateMode,
) {
  const catalogTax = finite(item.taxRate) ? item.taxRate : row.taxRate;
  const taxRate = taxOn ? catalogTax : 0;
  const rate = mode === "purchase" ? item.purchaseRate : item.saleRate;
  return {
    itemCode: item.sku,
    showItemNumber: Boolean(item.showItemNumberOnInvoice),
    hsCode: item.hsCode?.trim() || row.hsCode?.trim() || "",
    rate,
    taxRate,
    rateDesc: taxOn ? `${catalogTax}%` : "0%",
    useQtyPackPricing: false as const,
    qtyPackRate: undefined,
  };
}

const PURCHASE_DOCUMENT_TYPES = new Set([
  "purchase_order",
  "goods_receipt",
  "purchase_invoice",
  "purchase_invoice_nontax",
  "purchase_return",
  "purchase_return_nontax",
  "import_purchase",
]);

export function catalogRateModeForDocument(type?: string): CatalogLineRateMode {
  if (!type) return "sale";
  return PURCHASE_DOCUMENT_TYPES.has(type) || type.startsWith("purchase") ? "purchase" : "sale";
}

/** New catalog rows store the typed rate on one side only. */
export function catalogCreateRates(rate: number | undefined, mode: CatalogLineRateMode) {
  const value = typeof rate === "number" && Number.isFinite(rate) ? rate : 0;
  return mode === "purchase" ? { saleRate: 0, purchaseRate: value } : { saleRate: value, purchaseRate: 0 };
}

/** The Items-page pause queue is for sale invoices. Other documents create immediately. */
export function queuesCatalogSyncForDocument(type: string | undefined, paused: boolean) {
  return Boolean(paused && (type === "sale_invoice" || type === "sale_invoice_nontax"));
}
