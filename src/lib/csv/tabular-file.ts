export const CSV_LIMITS = {
  maxBytes: 2_000_000,
  maxDataRows: 5_000,
  maxColumns: 40,
  maxCellChars: 2_000,
} as const;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function stripFormulaGuard(cell: string): string {
  if (cell.startsWith("'") && FORMULA_PREFIX.test(cell.slice(1))) {
    return cell.slice(1);
  }
  return cell;
}

export function parseWesternNumber(cell: string): number | undefined | null {
  const trimmed = cell.trim();
  if (trimmed === "") return undefined;
  const normalized = trimmed.replace(/[\s,]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function hasBlockedFileMagic(text: string): boolean {
  const body = stripUtf8Bom(text);
  if (body.startsWith("PK\u0003\u0004")) return true;
  if (
    body.length >= 4 &&
    body.charCodeAt(0) === 0xd0 &&
    body.charCodeAt(1) === 0xcf &&
    body.charCodeAt(2) === 0x11 &&
    body.charCodeAt(3) === 0xe0
  ) {
    return true;
  }
  return false;
}

function serializeCell(value: string | number): string {
  const text = String(value);
  const safe = FORMULA_PREFIX.test(text.trim()) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function serializeCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [
    headers.map(serializeCell).join(","),
    ...rows.map((row) => row.map(serializeCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      i += 1;
      continue;
    }
    if (char === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    if (char === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      i += 1;
      continue;
    }

    field += char;
    i += 1;
  }

  if (inQuotes) {
    throw new Error("unclosed quote");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function parseCsv(
  text: string,
): { ok: true; headers: string[]; rows: string[][] } | { ok: false; message: string } {
  if (utf8ByteLength(text) > CSV_LIMITS.maxBytes) {
    return { ok: false, message: "File exceeds the 2 MB limit." };
  }

  if (hasBlockedFileMagic(text)) {
    return { ok: false, message: "File is not a valid CSV." };
  }

  const body = stripUtf8Bom(text);

  let matrix: string[][];
  try {
    matrix = parseCsvMatrix(body);
  } catch {
    return { ok: false, message: "Could not parse this CSV." };
  }

  if (matrix.length === 0 || matrix[0]!.length === 0) {
    return { ok: false, message: "Could not parse this CSV." };
  }

  const headers = matrix[0]!;
  if (headers.length > CSV_LIMITS.maxColumns) {
    return { ok: false, message: "CSV exceeds the maximum of 40 columns." };
  }

  for (const cell of headers) {
    if (cell.length > CSV_LIMITS.maxCellChars) {
      return { ok: false, message: "A cell exceeds the maximum of 2,000 characters." };
    }
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length > CSV_LIMITS.maxDataRows) {
    return { ok: false, message: "CSV exceeds the maximum of 5,000 data rows." };
  }

  const rows: string[][] = [];
  for (const rawRow of dataRows) {
    if (rawRow.length > CSV_LIMITS.maxColumns) {
      return { ok: false, message: "CSV exceeds the maximum of 40 columns." };
    }
    for (const cell of rawRow) {
      if (cell.length > CSV_LIMITS.maxCellChars) {
        return { ok: false, message: "A cell exceeds the maximum of 2,000 characters." };
      }
    }
    rows.push(rawRow);
  }

  return { ok: true, headers, rows };
}
