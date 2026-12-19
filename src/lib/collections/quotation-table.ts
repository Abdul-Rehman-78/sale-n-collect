export type QuotationTable = {
  columns: { name: string; bold: boolean }[];
  rows: string[][];
};

export const DEFAULT_QUOTATION_TABLE: QuotationTable = {
  columns: [
    { name: "Item", bold: true },
    { name: "Description", bold: true },
    { name: "Amount", bold: true },
  ],
  rows: [Array(3).fill(""), Array(3).fill(""), Array(3).fill("")],
};

export function quotationTableDescription(table: QuotationTable): string {
  return table.rows
    .flatMap((row) => row.map((cell) => cell.trim()).filter(Boolean))
    .join(" · ")
    .slice(0, 1000);
}

export function quotationAmountColumnIndex(table: QuotationTable): number {
  const amountColumn = table.columns.findIndex((column) => /amount|total|price|value/i.test(column.name));
  return amountColumn >= 0 ? amountColumn : table.columns.length - 1;
}

export function quotationTableTotal(table: QuotationTable): number {
  const columnIndex = quotationAmountColumnIndex(table);
  return table.rows.reduce((sum, row) => {
    const raw = (row[columnIndex] ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "");
    if (!raw) return sum;
    const amount = Number(raw);
    return Number.isFinite(amount) ? sum + amount : sum;
  }, 0);
}

export function parseQuotationTable(raw: string | null | undefined): QuotationTable | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<QuotationTable>;
    if (!Array.isArray(value.columns) || !Array.isArray(value.rows) || !value.columns.length) return null;
    const columns = value.columns.slice(0, 12).map((column) => ({
      name: typeof column?.name === "string" ? column.name.trim().slice(0, 80) : "",
      bold: column?.bold !== false,
    }));
    if (columns.some((column) => !column.name)) return null;
    const rows = value.rows.slice(0, 200).map((row) =>
      Array.from({ length: columns.length }, (_, index) => typeof row?.[index] === "string" ? row[index].slice(0, 500) : ""),
    );
    return rows.length ? { columns, rows } : { columns, rows: [Array(columns.length).fill("")] };
  } catch {
    return null;
  }
}
