import { amountInWordsPkrForLocale, amountInWordsPkr } from "@/lib/number-to-words";

export type DocumentCopyLocale = "en" | "ur" | "ur-ar";

export type DocumentHeading = { title: string; docNo: string };

export type DocumentCopy = {
  locale: DocumentCopyLocale;
  sellerInformation: string;
  businessName: string;
  province: string;
  address: string;
  ntnCnic: string;
  strn: string;
  dateLabel: string;
  poNoLabel: string;
  deliveryChallanNoLabel: string;
  colItemCode: string;
  colItem: string;
  colHsCode: string;
  colUom: string;
  colQty: string;
  colUnitRate: string;
  colTaxPct: string;
  colSalesTax: string;
  colFurtherTax: string;
  colTotal: string;
  totalExclSt: string;
  grandTotal: string;
  amountInWordsLabel: string;
  /** Default notes heading when print format still uses Notes: */
  defaultNotesLabel: string;
  partyBlockTitle(kind: "customer" | "vendor"): string;
  heading(docType: string): DocumentHeading;
};

const EN_HEADINGS: Record<string, DocumentHeading> = {
  sale_quotation: { title: "QUOTATION", docNo: "Quotation No" },
  sale_order: { title: "SALE ORDER", docNo: "Order No" },
  delivery_challan: { title: "DELIVERY CHALLAN", docNo: "Challan No" },
  sale_invoice: { title: "SALES INVOICE", docNo: "Invoice No" },
  sale_invoice_nontax: { title: "SALE INVOICE", docNo: "Invoice No" },
  sale_return: { title: "SALE RETURN", docNo: "Return No" },
  purchase_order: { title: "PURCHASE ORDER", docNo: "PO No" },
  goods_receipt: { title: "GOODS RECEIPT", docNo: "GRN No" },
  purchase_invoice: { title: "PURCHASE INVOICE", docNo: "Invoice No" },
};

const UR_AR_HEADINGS: Record<string, DocumentHeading> = {
  sale_quotation: { title: "کوٹیشن", docNo: "کوٹیشن نمبر" },
  sale_order: { title: "سیل آرڈر", docNo: "آرڈر نمبر" },
  delivery_challan: { title: "ڈیلیوری چالان", docNo: "چالان نمبر" },
  sale_invoice: { title: "سیل انوائس", docNo: "انوائس نمبر" },
  sale_invoice_nontax: { title: "سیل انوائس", docNo: "انوائس نمبر" },
  sale_return: { title: "سیل ریٹرن", docNo: "ریٹرن نمبر" },
  purchase_order: { title: "پرچیز آرڈر", docNo: "پی او نمبر" },
  goods_receipt: { title: "گڈز رسیپٹ", docNo: "جی آر این نمبر" },
  purchase_invoice: { title: "پرچیز انوائس", docNo: "انوائس نمبر" },
};

const EN_COPY: Omit<DocumentCopy, "locale" | "partyBlockTitle" | "heading"> = {
  sellerInformation: "Seller Information",
  businessName: "Business Name",
  province: "Province",
  address: "Address",
  ntnCnic: "NTN/CNIC",
  strn: "STRN",
  dateLabel: "Date :",
  poNoLabel: "PO No :",
  deliveryChallanNoLabel: "Delivery Challan No :",
  colItemCode: "Item code",
  colItem: "Item",
  colHsCode: "HS Code",
  colUom: "UOM",
  colQty: "Qty",
  colUnitRate: "Unit Rate",
  colTaxPct: "Tax %",
  colSalesTax: "Sales Tax",
  colFurtherTax: "Further Tax",
  colTotal: "Total",
  totalExclSt: "Total Excl. ST",
  grandTotal: "Grand Total / Total Value Including Tax",
  amountInWordsLabel: "Amount In Words :",
  defaultNotesLabel: "Notes:",
};

const UR_AR_COPY: Omit<DocumentCopy, "locale" | "partyBlockTitle" | "heading"> = {
  sellerInformation: "فروخت کنندہ کی معلومات",
  businessName: "کاروباری نام",
  province: "صوبہ",
  address: "پتہ",
  ntnCnic: "NTN/CNIC",
  strn: "STRN",
  dateLabel: "تاریخ :",
  poNoLabel: "پی او نمبر :",
  deliveryChallanNoLabel: "ڈیلیوری چالان نمبر :",
  colItemCode: "آئٹم کوڈ",
  colItem: "آئٹم",
  colHsCode: "ایچ ایس کوڈ",
  colUom: "یونٹ",
  colQty: "مقدار",
  colUnitRate: "ریٹ",
  colTaxPct: "ٹیکس %",
  colSalesTax: "سیلز ٹیکس",
  colFurtherTax: "مزید ٹیکس",
  colTotal: "کل",
  totalExclSt: "ٹیکس کے بغیر کل",
  grandTotal: "گرینڈ ٹوٹل",
  amountInWordsLabel: "رقم بحروف :",
  defaultNotesLabel: "نوٹ:",
};

function resolveLocale(locale: string): DocumentCopyLocale {
  if (locale === "ur-ar") return "ur-ar";
  if (locale === "ur") return "ur";
  return "en";
}

/** Arabic-script Urdu print/preview/PDF uses RTL page layout; en and Roman ur stay LTR. */
export function printUsesRtlLayout(locale: string): boolean {
  return resolveLocale(locale) === "ur-ar";
}

function fallbackHeading(docType: string, urAr: boolean): DocumentHeading {
  if (urAr) {
    return { title: docType.toUpperCase(), docNo: "دستاویز نمبر" };
  }
  return { title: docType.toUpperCase(), docNo: "Document No" };
}

export function documentCopy(locale: string): DocumentCopy {
  const resolved = resolveLocale(locale);
  const urAr = resolved === "ur-ar";
  const strings = urAr ? UR_AR_COPY : EN_COPY;
  const headings = urAr ? UR_AR_HEADINGS : EN_HEADINGS;

  return {
    locale: resolved,
    ...strings,
    partyBlockTitle(kind: "customer" | "vendor") {
      if (urAr) {
        return kind === "vendor" ? "سپلائر کی معلومات" : "خریدار کی معلومات";
      }
      const partyLabel = kind === "vendor" ? "Vendor" : "Customer";
      return `Buyer / ${partyLabel} Information`;
    },
    heading(docType: string) {
      return headings[docType] ?? fallbackHeading(docType, urAr);
    },
  };
}

export function formatBilingualName(
  name: string,
  nameUr: string | undefined,
  locale: string,
): { primary: string; secondary: string | null } {
  const primary = name;
  if (locale !== "ur-ar") {
    return { primary, secondary: null };
  }
  const urdu = blankUrduDisplay(nameUr);
  return { primary, secondary: urdu || null };
}

export function lineUrduSubtitle(descriptionUr: string | undefined, locale: string): string | null {
  if (locale !== "ur-ar") return null;
  const urdu = blankUrduDisplay(descriptionUr);
  return urdu || null;
}

function blankUrduDisplay(value: string | undefined): string {
  if (value == null) return "";
  return value.trim();
}

export function amountInWordsForDocument(amount: number, locale: string): string {
  if (locale === "ur-ar") return amountInWordsPkrForLocale(amount, "ur-ar");
  return amountInWordsPkr(amount);
}
