import { DEFAULT_QUOTATION_TABLE, parseQuotationTable, type QuotationTable } from "@/lib/collections/quotation-table";

export type SalesQuotationConfig = {
  partyType: "company" | "employee" | "individual";
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  projectRef: string;
  taxId: string;
  dueDate: string;
  table: QuotationTable;
  showQuotationNote: boolean;
  quotationNote: string;
};

export const DEFAULT_SALES_QUOTATION_CONFIG: SalesQuotationConfig = {
  partyType: "company",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  projectRef: "",
  taxId: "",
  dueDate: "",
  table: DEFAULT_QUOTATION_TABLE,
  showQuotationNote: false,
  quotationNote: "",
};

export function parseSalesQuotationConfig(raw?: string | null): SalesQuotationConfig {
  if (!raw) return { ...DEFAULT_SALES_QUOTATION_CONFIG, table: { columns: DEFAULT_QUOTATION_TABLE.columns.map((column) => ({ ...column })), rows: DEFAULT_QUOTATION_TABLE.rows.map((row) => [...row]) } };
  try {
    const parsed = JSON.parse(raw) as Partial<SalesQuotationConfig>;
    const table = parseQuotationTable(JSON.stringify(parsed.table)) ?? DEFAULT_QUOTATION_TABLE;
    return {
      ...DEFAULT_SALES_QUOTATION_CONFIG,
      ...parsed,
      table,
      partyType: parsed.partyType === "employee" || parsed.partyType === "individual" ? parsed.partyType : "company",
      contactName: typeof parsed.contactName === "string" ? parsed.contactName : "",
      contactEmail: typeof parsed.contactEmail === "string" ? parsed.contactEmail : "",
      contactPhone: typeof parsed.contactPhone === "string" ? parsed.contactPhone : "",
      projectRef: typeof parsed.projectRef === "string" ? parsed.projectRef : "",
      taxId: typeof parsed.taxId === "string" ? parsed.taxId : "",
      dueDate: typeof parsed.dueDate === "string" ? parsed.dueDate : "",
      showQuotationNote: Boolean(parsed.showQuotationNote),
      quotationNote: typeof parsed.quotationNote === "string" ? parsed.quotationNote : "",
    };
  } catch {
    return { ...DEFAULT_SALES_QUOTATION_CONFIG, table: { columns: DEFAULT_QUOTATION_TABLE.columns.map((column) => ({ ...column })), rows: DEFAULT_QUOTATION_TABLE.rows.map((row) => [...row]) } };
  }
}

export function salesQuotationTableTotal(table: QuotationTable): number {
  const column = table.columns.findIndex((entry) => /amount|total|price|value/i.test(entry.name));
  const index = column >= 0 ? column : table.columns.length - 1;
  return table.rows.reduce((sum, row) => {
    const value = Number((row[index] ?? "").replace(/,/g, "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(value) ? sum + value : sum;
  }, 0);
}

export function salesQuotationDescription(table: QuotationTable): string {
  return table.rows.map((row) => row.map((cell) => cell.trim()).filter(Boolean).join(" — ")).filter(Boolean).join(" · ").slice(0, 1000);
}
