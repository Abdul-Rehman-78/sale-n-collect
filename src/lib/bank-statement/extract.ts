// Turns a statement (Firecrawl Markdown or a spreadsheet grid) into verified transactions.
// Pure functions only: the server actions handle files, storage and the database.

import {
  findStatedBalances,
  isTransactionLike,
  mapStatementRows,
  reconcileStatement,
  type MapOptions,
  type BankStatementReconciliation,
  type ParsedTransaction,
  type StatementRow,
} from "@/lib/bank-statement/core";

export type StatementSource = {
  /** One grid per table (Markdown) or one per sheet. */
  tables: StatementRow[][];
  /** Every text line of the source, used for the stated balances and the row-count check. */
  lines: string[];
};

export type ExtractedStatement = {
  transactions: ParsedTransaction[];
  reconciliation: BankStatementReconciliation;
  /** Balances printed on the statement itself. Null when the source does not state them. */
  stated: { opening: number | null; closing: number | null; sourceTransactionLines: number };
};

/** Splits Markdown into pipe-table grids and plain text lines. Separator rows are dropped. */
export function markdownToSource(markdown: string): StatementSource {
  const lines = markdown.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const tables: StatementRow[][] = [];
  let current: StatementRow[] | null = null;
  for (const line of lines) {
    if (line.startsWith("|")) {
      const cells = line
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim());
      if (cells.every((cell) => /^:?-{2,}:?$/.test(cell) || cell === "")) continue;
      if (!current) {
        current = [];
        tables.push(current);
      }
      current.push(cells);
    } else {
      current = null;
    }
  }
  return { tables, lines: lines.map((line) => (line.startsWith("|") ? line.replace(/\|/g, " ").replace(/\s+/g, " ").trim() : line)) };
}

/** A spreadsheet is one grid. Each row is also joined into a text line for the checks. */
export function sheetToSource(rows: StatementRow[]): StatementSource {
  return {
    tables: [rows],
    lines: rows.map((row) => row.filter(Boolean).join(" ")),
  };
}

/** Every cell of every table: the header names a template fingerprint is compared against. */
export function headerCellsOf(source: StatementSource): string[] {
  return source.tables.flatMap((table) => table.slice(0, 5).flat());
}

export function extractStatement(source: StatementSource, options: MapOptions = {}): ExtractedStatement {
  const transactions: ParsedTransaction[] = [];
  let columns = null;
  let index = 0;
  for (const table of source.tables) {
    const result = mapStatementRows(table, index, columns, options);
    transactions.push(...result.transactions);
    columns = result.columns;
    index = result.lastIndex;
  }
  const { opening, closing } = findStatedBalances(source.lines);
  const sourceTransactionLines = source.lines.filter(isTransactionLike).length;
  const reconciliation = reconcileStatement({
    transactions,
    statedOpening: opening,
    statedClosing: closing,
    sourceTransactionLines,
  });
  return {
    transactions,
    reconciliation,
    stated: { opening, closing, sourceTransactionLines },
  };
}

/** Re-runs the checks on the rows as they now stand (after a person edits a cell). */
export function reverify(
  transactions: ParsedTransaction[],
  stated: { opening: number | null; closing: number | null; sourceTransactionLines: number },
): BankStatementReconciliation {
  return reconcileStatement({
    transactions,
    statedOpening: stated.opening,
    statedClosing: stated.closing,
    sourceTransactionLines: stated.sourceTransactionLines,
  });
}
