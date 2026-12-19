/** Canonical import template (3 columns). */
export const ITEM_CSV_HEADERS = ["SKU", "Item details", "Rate"] as const;

/** Full Maintain → Export layout; import still accepts this for backward compatibility. */
export const LEGACY_ITEM_CSV_HEADERS = [
  "Name",
  "SKU",
  "Barcode",
  "HS code",
  "Unit",
  "Tax %",
  "Sale rate",
  "Purchase rate",
  "Reorder level",
  "Location",
] as const;
