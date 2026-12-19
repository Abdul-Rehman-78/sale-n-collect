export const MAX_PURCHASE_PDF_BYTES = 6 * 1024 * 1024;

export {
  ACCEPTED_PURCHASE_MIME,
  PURCHASE_IMPORT_FILE_ACCEPT,
  PURCHASE_IMPORT_PDF_MIME,
  isAcceptedPurchaseImportMime,
  isPurchaseImportImageMime,
  purchaseImportSourceKindLabel,
  purchaseImportStorageExtension,
  resolvePurchaseImportMimeType,
} from "@/lib/purchase-import/source-file";

export const PURCHASE_IMPORT_EXTRACT_WALL_MS = 45_000;
export const PURCHASE_IMPORT_CLASSIFY_MS = 8_000;
export const PURCHASE_IMPORT_PROVIDER_ATTEMPT_MS = 25_000;
export const PURCHASE_IMPORT_VISION_MAX_PAGES = 15;
export const PURCHASE_IMPORT_SOURCE_TOKEN_TTL_SEC = 5 * 60;

export const PURCHASE_IMPORT_TYPES = [
  { value: "purchase_order", label: "Purchase Order" },
  { value: "goods_receipt", label: "Goods Receipt (GRN)" },
  { value: "purchase_invoice", label: "Purchase Invoice" },
] as const;

/** Sales counterparts of the purchase import types, plus quotation. */
export const SALE_IMPORT_TYPES = [
  { value: "sale_quotation", label: "Quotation" },
  { value: "sale_order", label: "Sale Order" },
  { value: "delivery_challan", label: "Delivery Challan" },
  { value: "sale_invoice", label: "Sale Invoice" },
] as const;

export type PurchaseImportType = (typeof PURCHASE_IMPORT_TYPES)[number]["value"];
export type SaleImportType = (typeof SALE_IMPORT_TYPES)[number]["value"];
export type DocumentImportType = PurchaseImportType | SaleImportType;
export type ImportModule = "purchase" | "sale";

export function isPurchaseImportType(value: string): value is PurchaseImportType {
  return PURCHASE_IMPORT_TYPES.some((type) => type.value === value);
}

export function isSaleImportType(value: string): value is SaleImportType {
  return SALE_IMPORT_TYPES.some((type) => type.value === value);
}

export function isDocumentImportType(value: string): value is DocumentImportType {
  return isPurchaseImportType(value) || isSaleImportType(value);
}

export function importModuleOf(documentType: string): ImportModule {
  return isSaleImportType(documentType) ? "sale" : "purchase";
}

/** Purchase insights count only purchase-side imports. Sale quotation, order, challan, and invoice imports stay on the sales side. */
export function filterPurchaseSideImports<T extends { documentType: string }>(rows: T[]) {
  return rows.filter((row) => isPurchaseImportType(row.documentType));
}

export function importBasePath(module: ImportModule) {
  return module === "sale" ? "/sales/import" : "/purchases/import";
}

export function documentImportHref(type: string): string | null {
  if (!isDocumentImportType(type)) return null;
  return `${importBasePath(importModuleOf(type))}?tab=${type}`;
}

export function importPartyKind(module: ImportModule): "customer" | "vendor" {
  return module === "sale" ? "customer" : "vendor";
}
