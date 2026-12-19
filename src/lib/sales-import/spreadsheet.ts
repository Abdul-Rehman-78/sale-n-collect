import { parseWesternNumber, serializeCsv, stripFormulaGuard } from "@/lib/csv/tabular-file";
import { isPurchaseImportType, type DocumentImportType } from "@/lib/purchase-import/constants";

export const SALE_INVOICE_SHEET_MAX_ROWS = 200;

export const SALE_INVOICE_SHEET_HEADERS = [
  "Customer name",
  "Customer NTN",
  "Invoice date",
  "Item name",
  "SKU",
  "HS code",
  "Unit",
  "Qty",
  "Rate",
  "Tax %",
  "Item name 2",
  "SKU 2",
  "HS code 2",
  "Unit 2",
  "Qty 2",
  "Rate 2",
  "Tax % 2",
  "PO number",
  "Delivery challan",
  "Notes",
  "Discount",
] as const;

const REQUIRED_HEADERS = ["Customer name", "Invoice date", "Item name", "Qty", "Rate"] as const;
export const SALE_INVOICE_SHEET_REQUIRED_HEADERS = REQUIRED_HEADERS;
const EXAMPLE_PARTIES = new Set(["example customer", "example vendor"]);
const ALLOWED_UNITS = new Set(["pcs", "kg", "ltr", "mts", "ctn"]);

const HEADER_FIELDS = {
  customer: "Customer name",
  "customer name": "Customer name",
  vendor: "Customer name",
  "vendor name": "Customer name",
  ntn: "Customer NTN",
  "customer ntn": "Customer NTN",
  "vendor ntn": "Customer NTN",
  date: "Invoice date",
  "document date": "Invoice date",
  "bill date": "Invoice date",
  "invoice date": "Invoice date",
  "po number": "PO number",
  "po no": "PO number",
  "delivery challan": "Delivery challan",
  challan: "Delivery challan",
  notes: "Notes",
  note: "Notes",
  discount: "Discount",
} as const;

const LINE_FIELDS = {
  item: "item",
  "item name": "item",
  sku: "sku",
  "item code": "sku",
  hs: "hs",
  "hs code": "hs",
  unit: "unit",
  uom: "unit",
  qty: "qty",
  quantity: "qty",
  rate: "rate",
  price: "rate",
  tax: "tax",
  "tax %": "tax",
} as const;

type LineField = (typeof LINE_FIELDS)[keyof typeof LINE_FIELDS];
type HeaderField = (typeof HEADER_FIELDS)[keyof typeof HEADER_FIELDS];

export type SaleInvoiceSheetLine = {
  rowNumber: number;
  itemName: string;
  sku: string;
  hsCode: string;
  unit: string;
  qty: number;
  rate: number;
  taxRate: number;
};

export type SaleInvoiceSheetInvoice = {
  rowNumber: number;
  customerName: string;
  ntn: string;
  date: string;
  poNo: string;
  deliveryChallanNo: string;
  notes: string;
  discount: number;
  lines: SaleInvoiceSheetLine[];
  sourceRows: number[];
};

export type SaleInvoiceSheetViewRow = {
  rowNumber: number;
  customerName: string;
  ntn: string;
  date: string;
  itemName: string;
  qty: string;
  rate: string;
  invoiceIndex: number | null;
  message: string;
};

export type SaleInvoiceSheetSkip = { row: number; message: string };

const TEMPLATE_DOCUMENT_NOUN: Record<DocumentImportType, string> = {
  sale_invoice: "sale invoice",
  sale_order: "sale order",
  delivery_challan: "delivery challan",
  sale_quotation: "quotation",
  purchase_invoice: "purchase invoice",
  purchase_order: "purchase order",
  goods_receipt: "goods receipt",
};

export function salesSheetTemplateConfig(documentType: DocumentImportType) {
  const isPurchase = isPurchaseImportType(documentType);
  const partyHeader = isPurchase ? "Vendor name" : "Customer name";
  const ntnHeader = isPurchase ? "Vendor NTN" : "Customer NTN";
  const dateHeader = documentType === "sale_invoice" ? "Invoice date" : "Date";
  const noun = TEMPLATE_DOCUMENT_NOUN[documentType];
  const headers = SALE_INVOICE_SHEET_HEADERS.map((h) => {
    if (h === "Customer name") return partyHeader;
    if (h === "Customer NTN") return ntnHeader;
    if (h === "Invoice date") return dateHeader;
    return h;
  });
  const requiredHeaders = [partyHeader, dateHeader, "Item name", "Qty", "Rate"];
  const sampleRows: string[][] = [
    [
      isPurchase ? "Example vendor" : "Example customer",
      "1234567",
      "2026-10-24",
      "Example item",
      "",
      "",
      "pcs",
      "1",
      "1000",
      "18",
      "Example item 2",
      "",
      "",
      "pcs",
      "1",
      "500",
      "18",
      "",
      "",
      `Replace this sample row. Item 2 is a second line on this ${noun}.`,
      "0",
    ],
    [
      "",
      "1234567",
      "",
      "Example item 3",
      "",
      "",
      "kg",
      "2",
      "250",
      "18",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      `Same NTN continues the ${noun} above.`,
      "",
    ],
  ];
  const filename = `${documentType.replace(/_/g, "-")}-import-template.csv`;
  const csv = serializeCsv(headers, sampleRows);
  return { headers, requiredHeaders, sampleRows, filename, csv };
}

export function isSalesSpreadsheetName(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ext === "csv" || ext === "xlsx";
}

export function parseSaleInvoiceSheet(
  headers: string[],
  rows: string[][],
): { ok: true; invoices: SaleInvoiceSheetInvoice[]; skipped: SaleInvoiceSheetSkip[]; sheetRows: SaleInvoiceSheetViewRow[] } | { ok: false; message: string } {
  const headerIndex = new Map<HeaderField, number>();
  const slots = new Map<number, Partial<Record<LineField, number>>>();

  for (let index = 0; index < headers.length; index += 1) {
    const header = headers[index] ?? "";
    const trimmed = header.trim().toLowerCase();
    const numbered = /^(.*?)[\s._-]*(\d+)$/.exec(trimmed);
    const label = (numbered ? numbered[1] : trimmed).trim();
    const slotNo = numbered ? Number(numbered[2]) : 1;
    const lineField = LINE_FIELDS[label as keyof typeof LINE_FIELDS];
    if (lineField) {
      const slot = slots.get(slotNo) ?? {};
      if (slot[lineField] != null) {
        return { ok: false, message: `Column "${header.trim()}" is repeated. Keep one of these columns, and number a second item (for example Qty 2).` };
      }
      slot[lineField] = index;
      slots.set(slotNo, slot);
      continue;
    }
    if (slotNo !== 1) continue;
    const headerField = HEADER_FIELDS[label as keyof typeof HEADER_FIELDS];
    if (!headerField) continue;
    if (headerIndex.has(headerField)) {
      return { ok: false, message: `Column "${header.trim()}" is repeated. Use each heading once.` };
    }
    headerIndex.set(headerField, index);
  }

  const missing = REQUIRED_HEADERS.filter((header) => {
    if (header === "Customer name" || header === "Invoice date") return !headerIndex.has(header);
    if (header === "Item name") return slots.get(1)?.item == null;
    if (header === "Qty") return slots.get(1)?.qty == null;
    return slots.get(1)?.rate == null;
  });
  if (missing.length) {
    return { ok: false, message: `Use the sale invoice template. Missing columns: ${missing.join(", ")}.` };
  }

  const invoices: SaleInvoiceSheetInvoice[] = [];
  const skipped: SaleInvoiceSheetSkip[] = [];
  const sheetRows: SaleInvoiceSheetViewRow[] = [];
  let dataRows = 0;
  let previous: SaleInvoiceSheetInvoice | null = null;

  const cell = (cells: string[], index: number | undefined) =>
    index == null ? "" : stripFormulaGuard(cells[index] ?? "").trim();

  rows.forEach((cells, index) => {
    const rowNumber = index + 2;
    if (cells.every((value) => !stripFormulaGuard(value ?? "").trim())) return;
    dataRows += 1;
    if (dataRows > SALE_INVOICE_SHEET_MAX_ROWS) return;

    const customerName = cell(cells, headerIndex.get("Customer name"));
    const ntn = cell(cells, headerIndex.get("Customer NTN")).replace(/[\s,]/g, "");
    const dateText = cell(cells, headerIndex.get("Invoice date"));
    const qtyText = cell(cells, slots.get(1)?.qty);
    const rateText = cell(cells, slots.get(1)?.rate);
    const note = (message: string, itemName = cell(cells, slots.get(1)?.item)) => {
      skipped.push({ row: rowNumber, message });
      sheetRows.push({
        rowNumber,
        customerName,
        ntn,
        date: dateText,
        itemName,
        qty: qtyText,
        rate: rateText,
        invoiceIndex: null,
        message,
      });
    };
    if (EXAMPLE_PARTIES.has(customerName.toLowerCase()) || isExampleItem(cell(cells, slots.get(1)?.item))) {
      note("Sample row was left in the file.");
      return;
    }

    const parsedLines = readRowLines(cells, rowNumber, slots, cell);
    if (!parsedLines.ok) {
      note(parsedLines.message);
      return;
    }

    const continuation = !customerName && !ntn;
    let name = customerName;
    let taxId = ntn;
    let date = parseInvoiceDate(dateText);

    if (continuation) {
      if (!previous) {
        note("Customer name or NTN is required.");
        return;
      }
      name = previous.customerName;
      taxId = previous.ntn;
      date = date || previous.date;
    } else if (!name) {
      const prior = [...invoices].reverse().find((invoice) => invoice.ntn && invoice.ntn === taxId);
      name = prior?.customerName || "";
      if (!date && prior) date = prior.date;
    }

    if (!name) {
      note("Customer name is required on the first row for this NTN.");
      return;
    }
    if (!date) {
      const prior = [...invoices].reverse().find((invoice) => sameBuyer(invoice, taxId, name));
      if (prior) date = prior.date;
    }
    if (!date) {
      note("Invoice date must be YYYY-MM-DD.");
      return;
    }
    if (!parsedLines.lines.length) {
      note("Item name is required.");
      return;
    }

    const discountCell = cell(cells, headerIndex.get("Discount"));
    const discountParsed = discountCell ? parseWesternNumber(discountCell) : 0;
    if (discountParsed == null || discountParsed < 0) {
      note("Discount must be a number.");
      return;
    }

    const itemName = parsedLines.lines.map((line) => line.itemName).join(", ");
    const existing = invoices.find((invoice) => invoice.date === date && sameBuyer(invoice, taxId, name));
    if (existing) {
      existing.lines.push(...parsedLines.lines);
      existing.sourceRows.push(rowNumber);
      if (!existing.poNo) existing.poNo = cell(cells, headerIndex.get("PO number"));
      if (!existing.deliveryChallanNo) existing.deliveryChallanNo = cell(cells, headerIndex.get("Delivery challan"));
      if (!existing.notes) existing.notes = cell(cells, headerIndex.get("Notes"));
      if (!existing.discount && discountParsed) existing.discount = discountParsed;
      if (!existing.customerName) existing.customerName = name;
      sheetRows.push({
        rowNumber,
        customerName: name,
        ntn: taxId,
        date,
        itemName,
        qty: qtyText,
        rate: rateText,
        invoiceIndex: invoices.indexOf(existing),
        message: "",
      });
      previous = existing;
      return;
    }

    const invoice: SaleInvoiceSheetInvoice = {
      rowNumber,
      customerName: name,
      ntn: taxId,
      date,
      poNo: cell(cells, headerIndex.get("PO number")),
      deliveryChallanNo: cell(cells, headerIndex.get("Delivery challan")),
      notes: cell(cells, headerIndex.get("Notes")),
      discount: discountParsed,
      lines: parsedLines.lines,
      sourceRows: [rowNumber],
    };
    sheetRows.push({
      rowNumber,
      customerName: name,
      ntn: taxId,
      date,
      itemName,
      qty: qtyText,
      rate: rateText,
      invoiceIndex: invoices.length,
      message: "",
    });
    invoices.push(invoice);
    previous = invoice;
  });

  if (dataRows > SALE_INVOICE_SHEET_MAX_ROWS) {
    return { ok: false, message: `Import up to ${SALE_INVOICE_SHEET_MAX_ROWS} rows at a time.` };
  }
  if (!invoices.length && !skipped.length) return { ok: false, message: "The file has no invoice rows." };
  return { ok: true, invoices, skipped, sheetRows };
}

function isExampleItem(itemName: string) {
  return itemName.trim().toLowerCase().startsWith("example item");
}

function sameBuyer(invoice: SaleInvoiceSheetInvoice, ntn: string, name: string) {
  if (ntn && invoice.ntn) return invoice.ntn === ntn;
  if (!ntn && !invoice.ntn) return invoice.customerName.trim().toLowerCase() === name.trim().toLowerCase();
  return false;
}

function readRowLines(
  cells: string[],
  rowNumber: number,
  slots: Map<number, Partial<Record<LineField, number>>>,
  cell: (cells: string[], index: number | undefined) => string,
): { ok: true; lines: SaleInvoiceSheetLine[] } | { ok: false; message: string } {
  const lines: SaleInvoiceSheetLine[] = [];
  const slotNumbers = [...slots.keys()].sort((a, b) => a - b);
  for (const slotNo of slotNumbers) {
    const slot = slots.get(slotNo)!;
    const itemRaw = cell(cells, slot.item);
    const qtyRaw = cell(cells, slot.qty);
    const rateRaw = cell(cells, slot.rate);
    const skuRaw = cell(cells, slot.sku);
    const hsRaw = cell(cells, slot.hs);
    const unitRaw = cell(cells, slot.unit);
    const taxRaw = cell(cells, slot.tax);
    if (![itemRaw, qtyRaw, rateRaw, skuRaw, hsRaw, unitRaw, taxRaw].some(Boolean)) continue;

    const parts = slotNo === 1 ? splitList(itemRaw) : [itemRaw];
    const quantities = slotNo === 1 ? splitList(qtyRaw) : [qtyRaw];
    const rates = slotNo === 1 ? splitList(rateRaw) : [rateRaw];
    const skus = slotNo === 1 ? splitList(skuRaw) : [skuRaw];
    const hsCodes = slotNo === 1 ? splitList(hsRaw) : [hsRaw];
    const units = slotNo === 1 ? splitList(unitRaw) : [unitRaw];
    const taxes = slotNo === 1 ? splitList(taxRaw) : [taxRaw];
    if (parts.length > 1 && (quantities.length !== parts.length || rates.length !== parts.length)) {
      return { ok: false, message: "Item name, Qty, and Rate must list the same number of items, separated by |." };
    }

    for (let index = 0; index < parts.length; index += 1) {
      const itemName = parts[index] ?? "";
      if (isExampleItem(itemName)) continue;
      if (!itemName) return { ok: false, message: "Item name is required." };
      const qty = parseWesternNumber(quantities[index] ?? quantities[0] ?? "");
      const rate = parseWesternNumber(rates[index] ?? rates[0] ?? "");
      if (qty == null || qty <= 0 || rate == null || rate < 0) {
        return { ok: false, message: "Qty must be greater than 0 and rate must be a number." };
      }
      const taxCell = taxes[index] ?? taxes[0] ?? "";
      const taxParsed = taxCell ? parseWesternNumber(taxCell) : 18;
      if (taxParsed == null || taxParsed < 0 || taxParsed > 100) {
        return { ok: false, message: "Tax % must be between 0 and 100." };
      }
      const unit = (units[index] || units[0] || "pcs").toLowerCase();
      if (!ALLOWED_UNITS.has(unit)) return { ok: false, message: "Unit must be pcs, kg, ltr, mts, or ctn." };
      lines.push({
        rowNumber,
        itemName,
        sku: skus[index] || skus[0] || "",
        hsCode: hsCodes[index] || hsCodes[0] || "",
        unit,
        qty,
        rate,
        taxRate: taxParsed,
      });
    }
  }
  return { ok: true, lines };
}

function splitList(value: string) {
  if (!value || !value.includes("|")) return value ? [value] : [];
  return value.split("|").map((part) => part.trim());
}

function parseInvoiceDate(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  const parts = iso
    ? { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) }
    : local
      ? { year: Number(local[3]), month: Number(local[2]), day: Number(local[1]) }
      : null;
  if (!parts) return "";
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (date.getUTCFullYear() !== parts.year || date.getUTCMonth() !== parts.month - 1 || date.getUTCDate() !== parts.day) {
    return "";
  }
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}
