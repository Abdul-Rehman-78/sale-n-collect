/**
 * Sales invoices only: a line can show its item number (catalog SKU) instead of
 * the serial "#" column. Shared by the print/preview table and its tests.
 */

const SALES_INVOICE_TYPES = ["sale_invoice", "sale_invoice_nontax"] as const;

export function isSalesInvoiceType(type: string | null | undefined): boolean {
  return SALES_INVOICE_TYPES.includes(type as (typeof SALES_INVOICE_TYPES)[number]);
}

/** True when the "#" column should be replaced by the item number column. */
export function showItemNumberInPlaceOfSerial(
  type: string | null | undefined,
  lines: ReadonlyArray<{ showItemNumber?: boolean }>,
): boolean {
  return isSalesInvoiceType(type) && lines.some((line) => Boolean(line.showItemNumber));
}

/** Cell text for the item number column. Lines without the flag show a dash. */
export function itemNumberCellText(line: { showItemNumber?: boolean; itemCode?: string | null }): string {
  return line.showItemNumber && line.itemCode ? line.itemCode : "—";
}
