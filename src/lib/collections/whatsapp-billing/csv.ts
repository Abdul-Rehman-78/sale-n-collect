const LEADING_NOISE = /^[\s\u0000-\u001F\u007F\u200B-\u200D\uFEFF\u202A-\u202E]+/;

/** Quote a history cell and neutralize spreadsheet formulas, including ones hidden behind whitespace. */
export function billingCsvCell(value: string): string {
  const visible = value.replace(LEADING_NOISE, "");
  const safe = /^[=+@\-]/.test(visible) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function billingCsvDocument(rows: string[][]): string {
  return `\uFEFF${rows.map((line) => line.map((value) => billingCsvCell(value)).join(",")).join("\r\n")}`;
}
