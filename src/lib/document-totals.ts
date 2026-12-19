/** Shared by the editor, print, persistence, and the ledger. Rates exclude sales tax. */

const EXEMPT_SALE_TYPES = new Set(["Exempt Goods", "Goods at zero-rate"]);

export type DocumentMoneyLine = {
  qty?: number;
  rate?: number;
  /** When set, this is the line amount before the line discount. Otherwise qty × rate. */
  amount?: number;
  taxRate?: number;
  discount?: number;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
  salesTaxWithheldAtSource?: number;
  saleType?: string;
};

function money(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function lineAmountBeforeDiscount(line: DocumentMoneyLine) {
  if (typeof line.amount === "number" && Number.isFinite(line.amount)) return Math.max(0, line.amount);
  return Math.max(0, money(line.qty) * money(line.rate));
}

/** Value excluding sales tax, after the line discount once. */
export function lineValueExcludingSt(line: DocumentMoneyLine) {
  return Math.max(0, lineAmountBeforeDiscount(line) - money(line.discount));
}

export function lineSalesTaxExempt(saleType?: string) {
  return Boolean(saleType && EXEMPT_SALE_TYPES.has(saleType));
}

export function lineSalesTaxAmount(line: DocumentMoneyLine, taxOn: boolean) {
  if (!taxOn || lineSalesTaxExempt(line.saleType)) return 0;
  return lineValueExcludingSt(line) * (money(line.taxRate) / 100);
}

function lineExtraAmount(line: DocumentMoneyLine, taxOn: boolean, field: "furtherTax" | "extraTax" | "fedPayable") {
  return taxOn ? money(line[field]) : 0;
}

/** Line total matching the FBR line: net value, sales tax, further tax, extra tax, and FED. */
export function lineDocumentTotal(line: DocumentMoneyLine, taxOn: boolean) {
  return (
    lineValueExcludingSt(line) +
    lineSalesTaxAmount(line, taxOn) +
    lineExtraAmount(line, taxOn, "furtherTax") +
    lineExtraAmount(line, taxOn, "extraTax") +
    lineExtraAmount(line, taxOn, "fedPayable")
  );
}

export function lineTotals(lines: DocumentMoneyLine[], taxOn: boolean, headerDiscount = 0) {
  const subtotal = lines.reduce((sum, line) => sum + lineValueExcludingSt(line), 0);
  const salesTax = lines.reduce((sum, line) => sum + lineSalesTaxAmount(line, taxOn), 0);
  const furtherTax = lines.reduce((sum, line) => sum + lineExtraAmount(line, taxOn, "furtherTax"), 0);
  const extraTax = lines.reduce((sum, line) => sum + lineExtraAmount(line, taxOn, "extraTax"), 0);
  const fedPayable = lines.reduce((sum, line) => sum + lineExtraAmount(line, taxOn, "fedPayable"), 0);
  const taxAmount = salesTax + furtherTax + extraTax + fedPayable;
  const discount = money(headerDiscount);
  return {
    subtotal,
    salesTax,
    furtherTax,
    extraTax,
    fedPayable,
    taxAmount,
    discount,
    grandTotal: subtotal + taxAmount - discount,
  };
}

export function headerDiscountExceedsSubtotal(subtotal: number, headerDiscount: number) {
  return money(headerDiscount) > subtotal;
}

/** Journal amounts that balance when grand total is subtotal + tax − header discount. */
export function ledgerAmounts(doc: { subtotal: number; taxAmount: number; discount: number }) {
  return {
    net: money(doc.subtotal) - money(doc.discount),
    tax: money(doc.taxAmount),
  };
}
