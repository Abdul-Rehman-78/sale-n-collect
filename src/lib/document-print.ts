import { lineDocumentTotal, lineSalesTaxAmount, lineTotals, lineValueExcludingSt } from "@/lib/document-totals";
import { DOCUMENT_META } from "@/lib/nav";

export type PrintParty = {
  name: string;
  nameUr?: string;
  ntn: string;
  strn: string;
  phone: string;
  address: string;
  province: string;
  registrationType: string;
};

export type PrintLineMetrics = {
  valueSalesExcludingST: number;
  salesTaxApplicable: number;
  furtherTax: number;
  extraTax: number;
  discount: number;
  fedPayable: number;
  salesTaxWithheldAtSource: number;
  totalValues: number;
};

export function inferProvinceFromAddress(address: string): string {
  const a = address.toLowerCase();
  if (/\b(islamabad|ict)\b/.test(a)) return "Islamabad Capital Territory";
  if (/\b(peshawar|kpk|khyber|mardan|abbottabad)\b/.test(a)) return "Khyber Pakhtunkhwa";
  if (/\b(quetta|balochistan|gwadar)\b/.test(a)) return "Balochistan";
  if (/\b(lahore|multan|faisalabad|punjab|sialkot|rawalpindi|gujranwala)\b/.test(a)) return "Punjab";
  if (/\b(karachi|hyderabad|sukkur|sindh|mirpur)\b/.test(a)) return "Sindh";
  return "Sindh";
}

export function buyerRegistrationType(party: { ntn?: string; strn?: string } | null): "Registered" | "Unregistered" {
  if (!party) return "Unregistered";
  return party.ntn?.trim() || party.strn?.trim() ? "Registered" : "Unregistered";
}

export function invoiceTypeLabel(docType: string): string {
  const labels: Record<string, string> = {
    sale_invoice: "Sale Invoice",
    sale_invoice_nontax: "Sale Invoice",
    sale_return: "Sale Return",
    sale_quotation: "Quotation",
    sale_order: "Sale Order",
    delivery_challan: "Delivery Challan",
    purchase_invoice: "Purchase Invoice",
    purchase_invoice_nontax: "Purchase Invoice",
    purchase_return: "Purchase Return",
    purchase_return_nontax: "Purchase Return",
    goods_receipt: "Goods Receipt",
    purchase_order: "Purchase Order",
    import_purchase: "Import Purchase Invoice",
  };
  return labels[docType] ?? DOCUMENT_META[docType]?.title ?? docType;
}

export function linePrintMetrics(line: {
  amount: number;
  taxRate: number;
  discount?: number;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
  salesTaxWithheldAtSource?: number;
  saleType?: string;
}): PrintLineMetrics {
  const valueSalesExcludingST = lineValueExcludingSt(line);
  const salesTaxApplicable = lineSalesTaxAmount(line, true);
  const furtherTax = line.furtherTax || 0;
  const extraTax = line.extraTax || 0;
  const fedPayable = line.fedPayable || 0;
  const salesTaxWithheldAtSource = line.salesTaxWithheldAtSource || 0;
  return {
    valueSalesExcludingST,
    salesTaxApplicable,
    furtherTax,
    extraTax,
    discount: line.discount || 0,
    fedPayable,
    salesTaxWithheldAtSource,
    totalValues: lineDocumentTotal(line, true),
  };
}

export function buildPrintTotals(
  lines: {
    amount: number;
    taxRate: number;
    discount?: number;
    furtherTax?: number;
    extraTax?: number;
    fedPayable?: number;
    salesTaxWithheldAtSource?: number;
    saleType?: string;
  }[],
  discount: number
) {
  const metrics = lines.map((line) => linePrintMetrics(line));
  const totals = lineTotals(lines, true, discount);
  const subtotalExcludingST = totals.subtotal;
  const totalSalesTax = totals.salesTax;
  const totalFurtherTax = totals.furtherTax;
  const totalExtraTax = totals.extraTax;
  const totalFedPayable = totals.fedPayable;
  const totalSalesTaxWithheld = metrics.reduce((s, m) => s + m.salesTaxWithheldAtSource, 0);
  const totalDiscount = discount;
  const grandTotal = totals.grandTotal;

  return {
    subtotalExcludingST,
    totalSalesTax,
    totalFurtherTax,
    totalExtraTax,
    totalFedPayable,
    totalSalesTaxWithheld,
    totalDiscount,
    grandTotal,
  };
}

export function buildSellerParty(company: {
  name: string;
  ntn: string;
  strn: string;
  address: string;
  phone: string;
  province?: string;
}): PrintParty {
  return {
    name: company.name,
    ntn: company.ntn,
    strn: company.strn,
    phone: company.phone,
    address: company.address,
    province: company.province?.trim() || inferProvinceFromAddress(company.address),
    registrationType: "Registered",
  };
}

export function buildBuyerParty(
  party: {
    name: string;
    nameUr?: string;
    ntn: string;
    strn: string;
    phone: string;
    address: string;
    registrationType?: string;
    province?: string;
  } | null,
  province: string
): PrintParty | null {
  if (!party) return null;
  return {
    name: party.name,
    nameUr: party.nameUr?.trim() || undefined,
    ntn: party.ntn,
    strn: party.strn,
    phone: party.phone,
    address: party.address,
    province: party.province?.trim() || province || inferProvinceFromAddress(party.address),
    registrationType: party.registrationType || buyerRegistrationType(party),
  };
}

/** PRAL DI API v1.12 — QR code must print at 1.0 × 1.0 inch (96 CSS px). */
export const FBR_QR_PRINT_PX = 96;

/** Official FBR Digital Invoicing System logo from PRAL technical specification. */
export const FBR_DIGITAL_INVOICING_LOGO = "/fbr-digital-invoicing.png";

/** Sample FBR invoice number for print preview when the document is not yet fiscalized. */
export function buildDemoFbrIrn(invoiceNumber: string, date: string): string {
  const [y, m, d] = date.split("-");
  const ddmmyy = `${d || "01"}${m || "01"}${(y || "2026").slice(2)}`;
  const now = new Date();
  const hms = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join("");
  const ref = invoiceNumber.replace(/[^A-Z0-9]/gi, "").slice(0, 6).toUpperCase() || "DEMO";
  return `${ref}-${ddmmyy}${hms}-0001`;
}

export function fbrValidationLabel(status: string): string {
  if (status === "fiscalized") return "Valid (00)";
  if (status === "failed") return "Invalid (01)";
  if (status === "provisional") return "Provisional";
  return "Pending";
}

/** Compact customer label for print/PDF filenames, e.g. "Karachi Retail Mart" → "KarachiRetailMart". */
export function partyNameShortFormat(name: string): string {
  const cleaned = name
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(pvt\.?\s*ltd\.?|private\s+limited|limited|ltd\.?|inc\.?|corp\.?)\b/gi, " ")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (!words.length) return "Customer";

  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join("")
    .slice(0, 48);
}

export function buildPrintFileName(invoiceNumber: string, customerName?: string | null): string {
  const number = invoiceNumber.trim() || "Invoice";
  const customer = customerName?.trim() ? partyNameShortFormat(customerName) : "Customer";
  return `${number}_${customer}`.replace(/[<>:"/\\|?*]/g, "");
}
