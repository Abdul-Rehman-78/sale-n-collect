export const SALE_SHEET_MAX_BYTES = 2 * 1024 * 1024;

export function saleSheetTooLarge(size: number): boolean {
  return !size || size > SALE_SHEET_MAX_BYTES;
}
