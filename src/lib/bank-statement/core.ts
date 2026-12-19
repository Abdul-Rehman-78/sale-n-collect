// Pure bank-statement logic: table mapping, number/date parsing, reconciliation, matching.
// No database or network access here, so every rule is unit-testable.

export type StatementRow = string[];

export type ParsedTransaction = {
  rowIndex: number;
  txnDate: string | null;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number | null;
  flags: string[];
};

export type ReconciliationCheck = {
  code: "arithmetic" | "running_balance" | "dates" | "amounts" | "row_count";
  label: string;
  pass: boolean;
  detail: string;
};

export type BankStatementReconciliation = {
  openingBalance: number | null;
  closingBalance: number | null;
  openingSource: "stated" | "derived";
  closingSource: "stated" | "derived";
  totalCredits: number;
  totalDebits: number;
  rowCount: number;
  /** Lines in the source (PDF Markdown or sheet) that look like a transaction. */
  sourceTransactionLines: number;
  checks: ReconciliationCheck[];
  pass: boolean;
};

const BALANCE_TOLERANCE = 0.5;

const HEADER_ALIASES: Record<"date" | "description" | "reference" | "debit" | "credit" | "balance" | "amount", string[]> = {
  date: ["date", "txndate", "transactiondate", "trandate", "valuedate", "postingdate", "dateoftransaction"],
  description: ["description", "narration", "particulars", "details", "remarks", "transactiondetails", "narrative", "transaction"],
  reference: ["reference", "ref", "refno", "referenceno", "referencenumber", "refnumber", "chequeno", "chequenumber", "instrumentno", "cheque", "chqno"],
  debit: ["debit", "debits", "withdrawal", "withdrawals", "dr", "debitamount", "paidout", "moneyout", "amountdebit", "withdrawn"],
  credit: ["credit", "credits", "deposit", "deposits", "cr", "creditamount", "paidin", "moneyin", "amountcredit", "receipt", "receipts"],
  balance: ["balance", "runningbalance", "closingbalance", "balanceamount"],
  amount: ["amount", "txnamount", "transactionamount"],
};

export function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, "");
}

type ColumnMap = Partial<Record<keyof typeof HEADER_ALIASES, number>>;

function mapHeader(row: StatementRow, extra?: MapOptions["aliases"]): ColumnMap | null {
  const map: ColumnMap = {};
  row.forEach((cell, index) => {
    const key = normalizeHeader(cell);
    if (!key) return;
    for (const field of Object.keys(HEADER_ALIASES) as (keyof typeof HEADER_ALIASES)[]) {
      const names = extra?.[field] ? [...HEADER_ALIASES[field], ...extra[field]!.map(normalizeHeader)] : HEADER_ALIASES[field];
      if (map[field] === undefined && names.includes(key)) {
        map[field] = index;
        return;
      }
    }
  });
  const hasDate = map.date !== undefined;
  const hasAmount = map.debit !== undefined || map.credit !== undefined || map.amount !== undefined;
  return hasDate && hasAmount ? map : null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function fullYear(raw: string): number {
  const year = Number(raw);
  if (raw.length === 2) return 2000 + year;
  return year;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Accepts 05-Jan-2026, 05 Jan 26, 05/01/2026 (day first, as in Pakistan), 05.01.2026 and 2026-01-05. */
export function parseStatementDate(raw: string): string | null {
  const value = raw.trim().replace(/\s+/g, " ");
  let match = /^(\d{1,2})[-/ ]([A-Za-z]{3,9})\.?[-/ ,]+(\d{2,4})$/.exec(value);
  if (match) {
    const key = match[2].toLowerCase().replace(/[^a-z]/g, "");
    const month = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
    return month ? isoDate(fullYear(match[3]), month, Number(match[1])) : null;
  }
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(value);
  if (match) return isoDate(fullYear(match[3]), Number(match[2]), Number(match[1]));
  match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
  return null;
}

export type ParsedAmount = { value: number; side: "dr" | "cr" | null; negative?: boolean } | { invalid: true } | null;

/**
 * Reads 1,234.50 / (1,234.50) / -1,234.50 / 1,234.50 Dr / Rs. 500 / 0.00.
 * Returns null for a blank cell, `invalid` for text that is not a number.
 */
export function parseStatementAmount(raw: string): ParsedAmount {
  const value = raw.trim();
  if (!value || value === "-" || value === "—") return null;
  let side: "dr" | "cr" | null = null;
  // The suffix often touches the digits ("123,194.00Cr"), so \b cannot be relied on.
  const tail = value.replace(/[\s)]+$/, "");
  if (/\bdr\b|\(dr\)/i.test(value) || /\d\s*dr\.?$/i.test(tail)) side = "dr";
  if (/\bcr\b|\(cr\)/i.test(value) || /\d\s*cr\.?$/i.test(tail)) side = "cr";
  const negative = /^\(.*\)$/.test(value) || /^-/.test(value);
  const digits = value
    .replace(/rs\.?|pkr/gi, "")
    .replace(/\s*(dr|cr)\.?\s*$/i, "")
    .replace(/\bdr\b|\bcr\b|\(|\)/gi, "")
    .replace(/[,\s]/g, "")
    .replace(/^-/, "");
  if (!/^\d+(\.\d+)?$/.test(digits)) return { invalid: true };
  const number = Number(digits);
  if (!Number.isFinite(number)) return { invalid: true };
  if (negative && side === null) side = "dr";
  return { value: number, side, negative };
}

type Amount = { value: number; side: "dr" | "cr" | null; invalid: boolean; negative: boolean; present: boolean };

function amountOf(cell: string | undefined): Amount {
  const parsed = parseStatementAmount(cell ?? "");
  if (parsed === null) return { value: 0, side: null, invalid: false, negative: false, present: false };
  if ("invalid" in parsed) return { value: 0, side: null, invalid: true, negative: false, present: true };
  return { value: parsed.value, side: parsed.side, invalid: false, negative: Boolean(parsed.negative), present: true };
}

/** A cell that is a money amount with decimals, such as PKR1,234.00Cr or -PKR69.60. Plain numbers (references) are not. */
const MONEY_CELL = /^-?\s*(?:pkr|rs\.?)?\s*-?\d[\d,]*\.\d{2}\s*(?:cr|dr)?$/i;

/**
 * Picks amount, balance and reference by what the cells contain, not by their column. Some PDF-to-Markdown
 * output drops an empty Reference cell, which shifts Amount and Balance one column left.
 */
function locateByContent(row: StatementRow, descriptionIndex: number) {
  const money: { index: number; cell: string }[] = [];
  let reference = "";
  for (let i = descriptionIndex + 1; i < row.length; i += 1) {
    const text = (row[i] ?? "").trim();
    if (!text) continue;
    if (MONEY_CELL.test(text)) money.push({ index: i, cell: text });
    else if (!reference) reference = text;
  }
  const amountAt = money.findIndex((entry) => /(?:cr|dr)\s*$/i.test(entry.cell));
  const at = amountAt >= 0 ? amountAt : 0;
  return { amount: money[at]?.cell ?? "", balance: money[at + 1]?.cell ?? "", reference };
}

/** Totals and balance-carried rows: never transactions, even when they carry amounts. */
const SUMMARY_ROW = /\b(total|totals|opening balance|closing balance|brought forward|carried forward|b\/f|c\/f)\b/i;

const DATE_TOKEN = /\b\d{1,2}[-/ ][A-Za-z]{3,9}\.?[-/ ,]+\d{2,4}\b|\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/;
const AMOUNT_TOKEN = /\d[\d,]*\.\d{2}\b/;

/** A source line that looks like one transaction: a date and at least one money amount. */
export function isTransactionLike(line: string): boolean {
  // Opening/closing balance summary lines carry a date and an amount but are not transactions.
  if (/(opening|closing|brought\s+forward|carried\s+forward|b\/f|c\/f)\s+balance/i.test(line)) return false;
  return DATE_TOKEN.test(line) && AMOUNT_TOKEN.test(line);
}

/** Maps a grid of text cells (one table or sheet) onto transactions. Header rows may appear anywhere. */
export type MapOptions = {
  /** Extra header names a bank uses, per field (compared after normalizeHeader). */
  aliases?: Partial<Record<keyof typeof HEADER_ALIASES, string[]>>;
  /**
   * A row with no amount continues the description of the row above it. This covers rows with no date and,
   * for banks that repeat the date on every fragment, dated rows with empty amount and balance cells.
   */
  continuationRows?: boolean;
  /** Read Amount, Balance and Reference from what the cells contain instead of their column position. */
  locateByContent?: boolean;
};

export function mapStatementRows(
  rows: StatementRow[],
  startIndex = 0,
  previousMap: ColumnMap | null = null,
  options: MapOptions = {},
) {
  let columns: ColumnMap | null = previousMap;
  const transactions: ParsedTransaction[] = [];
  let index = startIndex;
  for (const row of rows) {
    const header = mapHeader(row, options.aliases);
    if (header) {
      columns = header;
      continue;
    }
    if (!columns) continue;
    const located =
      options.locateByContent && columns.description !== undefined && columns.amount !== undefined
        ? locateByContent(row, columns.description)
        : null;
    const cell = (field: keyof typeof HEADER_ALIASES) => {
      if (located && field === "amount") return located.amount;
      if (located && field === "balance") return located.balance;
      if (located && field === "reference") return located.reference;
      return columns?.[field] !== undefined ? row[columns[field]!] ?? "" : "";
    };
    const dateRaw = cell("date");
    const description = cell("description").trim();
    const reference = cell("reference").trim();
    const debit = amountOf(cell("debit"));
    const credit = amountOf(cell("credit"));
    const balance = amountOf(cell("balance"));
    let debitValue = debit.value;
    let creditValue = credit.value;
    const flags: string[] = [];

    if (columns.amount !== undefined && columns.debit === undefined && columns.credit === undefined) {
      const signed = amountOf(cell("amount"));
      if (signed.invalid) flags.push("bad_amount");
      if (signed.side === "dr") debitValue = signed.value;
      else creditValue = signed.value;
    }
    if (debit.invalid || credit.invalid) flags.push("bad_amount");

    const txnDate = parseStatementDate(dateRaw);
    const hasAnyAmount = debitValue > 0 || creditValue > 0 || balance.present;
    const isSummary = SUMMARY_ROW.test(row.join(" "));
    // A dated row with no amount and no balance is a wrapped piece of the description above it.
    if (txnDate && !hasAnyAmount && !isSummary && !reference && options.continuationRows && transactions.length) {
      const extra = description.trim();
      const last = transactions[transactions.length - 1]!;
      if (extra) last.description = `${last.description} ${extra}`.trim();
      continue;
    }
    if (!txnDate && !hasAnyAmount && !isSummary && options.continuationRows && transactions.length) {
      const extra = (description || row.map((c) => c.trim()).filter(Boolean).join(" ")).trim();
      const last = transactions[transactions.length - 1]!;
      if (extra) last.description = `${last.description} ${extra}`.trim();
      continue;
    }
    if (!txnDate && (isSummary || !hasAnyAmount)) continue; // header repeats, totals, blank lines

    index += 1;
    if (!txnDate) flags.push("bad_date");
    if (debitValue > 0 && creditValue > 0) flags.push("both_amounts");
    if (debitValue === 0 && creditValue === 0 && !flags.includes("bad_amount")) flags.push("no_amount");
    transactions.push({
      rowIndex: index,
      txnDate,
      description,
      reference,
      debit: round2(debitValue),
      credit: round2(creditValue),
      balance: balance.invalid || !balance.present ? null : round2(balance.negative ? -balance.value : balance.value),
      flags,
    });
  }
  return { transactions, columns, lastIndex: index };
}

export function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Finds stated opening/closing balances in free text lines (Markdown or sheet rows joined with spaces). */
export function findStatedBalances(lines: string[]): { opening: number | null; closing: number | null } {
  let opening: number | null = null;
  let closing: number | null = null;
  const numberAfter = (line: string, label: RegExp) => {
    const match = label.exec(line);
    if (!match) return null;
    const rest = line.slice(match.index + match[0].length);
    const token = /\(?-?\d[\d,]*\.\d{2}\)?/.exec(rest);
    if (!token) return null;
    const parsed = parseStatementAmount(token[0]);
    return parsed && !("invalid" in parsed) ? parsed.value : null;
  };
  for (const line of lines) {
    if (opening === null) opening = numberAfter(line, /opening\s+balance|balance\s+brought\s+forward|b\/f\s+balance/i);
    if (closing === null) closing = numberAfter(line, /closing\s+balance|balance\s+carried\s+forward|c\/f\s+balance/i);
  }
  return { opening, closing };
}

/** Issue codes for one row, recomputed after a person edits it. `duplicate` is kept from upload. */
export function rowFlags(
  txn: { txnDate: string | null; debit: number; credit: number; balance: number | null },
  keep: { duplicate?: boolean } = {},
): string[] {
  const flags: string[] = [];
  if (!txn.txnDate) flags.push("bad_date");
  if (txn.debit > 0 && txn.credit > 0) flags.push("both_amounts");
  if (txn.debit === 0 && txn.credit === 0) flags.push("no_amount");
  if (keep.duplicate) flags.push("duplicate");
  return flags;
}

export function dedupeKeyOf(txn: Pick<ParsedTransaction, "txnDate" | "description" | "debit" | "credit" | "balance">) {
  const description = txn.description.toLowerCase().replace(/\s+/g, " ").trim();
  return [txn.txnDate ?? "", description, txn.debit.toFixed(2), txn.credit.toFixed(2), txn.balance === null ? "" : txn.balance.toFixed(2)].join("|");
}

/**
 * Verifies a set of transactions against the statement's own arithmetic.
 * `sourceTransactionLines` is how many source lines looked like transactions; a
 * mismatch with the parsed row count means some rows were not read.
 */
export function reconcileStatement(args: {
  transactions: Pick<ParsedTransaction, "txnDate" | "debit" | "credit" | "balance" | "flags" | "rowIndex">[];
  statedOpening: number | null;
  statedClosing: number | null;
  sourceTransactionLines: number;
}): BankStatementReconciliation {
  const txns = args.transactions;
  const totalCredits = round2(txns.reduce((sum, t) => sum + t.credit, 0));
  const totalDebits = round2(txns.reduce((sum, t) => sum + t.debit, 0));
  const first = txns[0];
  const last = txns[txns.length - 1];

  const derivedOpening = first && first.balance !== null ? round2(first.balance - first.credit + first.debit) : null;
  const derivedClosing = last && last.balance !== null ? last.balance : null;
  const opening = args.statedOpening ?? derivedOpening;
  const closing = args.statedClosing ?? derivedClosing;

  const checks: ReconciliationCheck[] = [];

  if (opening === null || closing === null) {
    checks.push({ code: "arithmetic", label: "Opening − debits + credits = closing", pass: false, detail: "Opening or closing balance is missing." });
  } else {
    const expected = round2(opening - totalDebits + totalCredits);
    const diff = round2(expected - closing);
    checks.push({
      code: "arithmetic",
      label: "Opening − debits + credits = closing",
      pass: Math.abs(diff) <= BALANCE_TOLERANCE,
      detail: Math.abs(diff) <= BALANCE_TOLERANCE ? "Totals agree." : `Off by ${diff.toLocaleString("en-PK")}.`,
    });
  }

  // Each row must follow the balance before it. The first row follows the stated opening balance.
  const runningBreaks: number[] = [];
  let comparedRows = 0;
  let previousBalance: number | null = args.statedOpening;
  for (const txn of txns) {
    if (previousBalance !== null && txn.balance !== null) {
      comparedRows += 1;
      const expected = round2(previousBalance - txn.debit + txn.credit);
      if (Math.abs(expected - txn.balance) > BALANCE_TOLERANCE) runningBreaks.push(txn.rowIndex);
    }
    previousBalance = txn.balance;
  }
  checks.push({
    code: "running_balance",
    label: "Running balance follows each row",
    pass: runningBreaks.length === 0,
    detail: comparedRows === 0
      ? "No balance column to compare."
      : runningBreaks.length === 0
        ? `${comparedRows} row(s) checked.`
        : `Rows ${runningBreaks.slice(0, 8).join(", ")}${runningBreaks.length > 8 ? "…" : ""} do not follow the balance above them.`,
  });

  const badDates = txns.filter((t) => t.flags.includes("bad_date")).length;
  checks.push({
    code: "dates",
    label: "Every row has a readable date",
    pass: badDates === 0,
    detail: badDates === 0 ? `${txns.length} row(s) dated.` : `${badDates} row(s) without a readable date.`,
  });

  const badAmounts = txns.filter((t) => t.flags.some((f) => f === "bad_amount" || f === "both_amounts" || f === "no_amount")).length;
  checks.push({
    code: "amounts",
    label: "Every row has one valid amount",
    pass: badAmounts === 0,
    detail: badAmounts === 0 ? "No amount problems." : `${badAmounts} row(s) with an empty, invalid or doubled amount.`,
  });

  const countMatches = args.sourceTransactionLines === txns.length;
  checks.push({
    code: "row_count",
    label: "Rows read match the statement lines",
    pass: countMatches,
    detail: countMatches
      ? `${txns.length} row(s) read.`
      : `${args.sourceTransactionLines} transaction line(s) in the source, ${txns.length} row(s) read.`,
  });

  return {
    openingBalance: opening,
    closingBalance: closing,
    openingSource: args.statedOpening !== null ? "stated" : "derived",
    closingSource: args.statedClosing !== null ? "stated" : "derived",
    totalCredits,
    totalDebits,
    rowCount: txns.length,
    sourceTransactionLines: args.sourceTransactionLines,
    checks,
    pass: checks.every((check) => check.pass),
  };
}

export type MatchCandidate = {
  id: string;
  referenceNo: string;
  sourceDocumentNo: string;
  outstanding: number;
};

/**
 * Suggests one open receivable for a credit row. Exact outstanding-amount matches win
 * when unique; otherwise a receivable reference found in the narration is used.
 * Returns null when the choice is ambiguous or nothing fits, so a person decides.
 */
export function suggestReceivableMatch(
  txn: { credit: number; description: string; reference: string; ignored?: boolean },
  candidates: MatchCandidate[],
): string | null {
  if (txn.ignored || txn.credit <= 0) return null;
  const haystack = `${txn.description} ${txn.reference}`.toLowerCase();
  const exact = candidates.filter((c) => Math.abs(c.outstanding - txn.credit) <= BALANCE_TOLERANCE / 100);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) {
    const named = exact.filter((c) => referenceIn(haystack, c));
    return named.length === 1 ? named[0].id : null;
  }
  const named = candidates.filter((c) => c.outstanding + BALANCE_TOLERANCE / 100 >= txn.credit && referenceIn(haystack, c));
  return named.length === 1 ? named[0].id : null;
}

function referenceIn(haystack: string, candidate: MatchCandidate): boolean {
  const refs = [candidate.referenceNo, candidate.sourceDocumentNo].map((ref) => ref.trim().toLowerCase()).filter((ref) => ref.length >= 3);
  return refs.some((ref) => haystack.includes(ref));
}
