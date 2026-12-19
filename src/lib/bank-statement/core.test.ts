import { describe, expect, it } from "vitest";
import {
  dedupeKeyOf,
  findStatedBalances,
  isTransactionLike,
  parseStatementAmount,
  parseStatementDate,
  reconcileStatement,
  rowFlags,
  suggestReceivableMatch,
} from "@/lib/bank-statement/core";
import { extractStatement, markdownToSource, reverify, sheetToSource } from "@/lib/bank-statement/extract";

const FIRECRAWL_STYLE_MARKDOWN = `
# Account statement

Opening Balance 10,000.00

| Date | Description | Reference | Debit | Credit | Balance |
|------|-------------|-----------|-------|--------|---------|
| 02-Jan-2026 | IBFT from Sindh Associates | FT123 | | 5,000.00 | 15,000.00 |
| 03-Jan-2026 | Utility bill K-Electric | | 2,000.00 | | 13,000.00 |
| 05-Jan-2026 | Cheque deposit SI-0007 | CHQ88 | | 3,000.00 | 16,000.00 |
| Total | | | 2,000.00 | 8,000.00 | |

Closing Balance 16,000.00
`;

describe("parseStatementDate", () => {
  it("reads the common Pakistani bank layouts", () => {
    expect(parseStatementDate("05-Jan-2026")).toBe("2026-01-05");
    expect(parseStatementDate("05 Jan 26")).toBe("2026-01-05");
    expect(parseStatementDate("05/01/2026")).toBe("2026-01-05");
    expect(parseStatementDate("2026-01-05")).toBe("2026-01-05");
  });

  it("rejects impossible dates and text", () => {
    expect(parseStatementDate("31/02/2026")).toBeNull();
    expect(parseStatementDate("Total")).toBeNull();
  });
});

describe("parseStatementAmount", () => {
  it("reads plain, bracketed and Dr/Cr amounts", () => {
    expect(parseStatementAmount("1,234.50")).toMatchObject({ value: 1234.5, side: null });
    expect(parseStatementAmount("(1,234.50)")).toMatchObject({ value: 1234.5, side: "dr" });
    expect(parseStatementAmount("1,234.50 Dr")).toMatchObject({ value: 1234.5, side: "dr" });
    expect(parseStatementAmount("Rs. 500 Cr")).toMatchObject({ value: 500, side: "cr" });
  });

  it("treats blanks as empty and text as invalid", () => {
    expect(parseStatementAmount("")).toBeNull();
    expect(parseStatementAmount("-")).toBeNull();
    expect(parseStatementAmount("n/a")).toEqual({ invalid: true });
  });
});

describe("mapStatementRows and extractStatement", () => {
  it("maps a Firecrawl-style table to transactions and skips totals rows", () => {
    const { transactions } = extractStatement(markdownToSource(FIRECRAWL_STYLE_MARKDOWN));
    expect(transactions).toHaveLength(3);
    expect(transactions[0]).toMatchObject({ txnDate: "2026-01-02", reference: "FT123", credit: 5000, debit: 0, balance: 15000 });
    expect(transactions[1]).toMatchObject({ txnDate: "2026-01-03", debit: 2000, credit: 0, balance: 13000 });
  });

  it("passes every check when the Markdown agrees with its own arithmetic", () => {
    const result = extractStatement(markdownToSource(FIRECRAWL_STYLE_MARKDOWN));
    expect(result.stated).toMatchObject({ opening: 10000, closing: 16000, sourceTransactionLines: 3 });
    expect(result.reconciliation.openingSource).toBe("stated");
    expect(result.reconciliation.checks.every((check) => check.pass)).toBe(true);
    expect(result.reconciliation.pass).toBe(true);
  });

  it("fails the arithmetic check when a credit is misread", () => {
    const broken = FIRECRAWL_STYLE_MARKDOWN.replace("5,000.00 | 15,000.00", "4,000.00 | 15,000.00");
    const result = extractStatement(markdownToSource(broken));
    const arithmetic = result.reconciliation.checks.find((check) => check.code === "arithmetic");
    const running = result.reconciliation.checks.find((check) => check.code === "running_balance");
    expect(arithmetic?.pass).toBe(false);
    expect(running?.pass).toBe(false);
    expect(result.reconciliation.pass).toBe(false);
  });

  it("flags a transaction line the table reader did not pick up", () => {
    const withLoose = `${FIRECRAWL_STYLE_MARKDOWN}\n04-Jan-2026 Bank charges 150.00 Dr 13,850.00\n`;
    const result = extractStatement(markdownToSource(withLoose));
    const rowCount = result.reconciliation.checks.find((check) => check.code === "row_count");
    expect(result.transactions).toHaveLength(3);
    expect(result.reconciliation.sourceTransactionLines).toBe(4);
    expect(rowCount?.pass).toBe(false);
  });

  it("reads a spreadsheet grid the same way", () => {
    const rows = [
      ["Date", "Narration", "Withdrawal", "Deposit", "Balance"],
      ["2026-01-02", "Opening", "", "", "10000.00"],
      ["02-01-2026", "Customer payment", "", "2500.00", "12500.00"],
      ["03-01-2026", "Rent", "1000.00", "", "11500.00"],
    ];
    const result = extractStatement(sheetToSource(rows));
    expect(result.transactions).toHaveLength(3);
    expect(result.transactions[1]).toMatchObject({ credit: 2500, debit: 0, balance: 12500 });
    expect(result.transactions[2]).toMatchObject({ debit: 1000, balance: 11500 });
  });

  it("maps a single signed amount column using Dr/Cr or the sign", () => {
    const rows = [
      ["Date", "Description", "Amount", "Balance"],
      ["01-02-2026", "Salary received", "50,000.00 Cr", "50,000.00"],
      ["02-02-2026", "Card payment", "-1,200.00", "48,800.00"],
    ];
    const { transactions } = extractStatement(sheetToSource(rows));
    expect(transactions[0]).toMatchObject({ credit: 50000, debit: 0 });
    expect(transactions[1]).toMatchObject({ debit: 1200, credit: 0 });
  });

  it("re-verifies after a person edits a cell", () => {
    const first = extractStatement(markdownToSource(FIRECRAWL_STYLE_MARKDOWN));
    const edited = first.transactions.map((row, index) => (index === 0 ? { ...row, credit: 5000, flags: [] } : row));
    const again = reverify(edited, { opening: 10000, closing: 16000, sourceTransactionLines: 3 });
    expect(again.pass).toBe(true);
  });
});

describe("findStatedBalances", () => {
  it("reads opening and closing balance labels", () => {
    expect(findStatedBalances(["Opening Balance 1,000.00", "Closing Balance 2,500.50"])).toEqual({ opening: 1000, closing: 2500.5 });
  });
});

describe("isTransactionLike", () => {
  it("ignores balance summary lines that carry a date and amount", () => {
    expect(isTransactionLike("01-Jan-2026 Opening Balance 1,000.00")).toBe(false);
    expect(isTransactionLike("02-Jan-2026 Transfer in 500.00 1,500.00")).toBe(true);
  });
});

describe("rowFlags", () => {
  it("reports unreadable dates, doubled amounts and empty rows", () => {
    expect(rowFlags({ txnDate: null, debit: 0, credit: 10, balance: null })).toEqual(["bad_date"]);
    expect(rowFlags({ txnDate: "2026-01-02", debit: 5, credit: 5, balance: null })).toEqual(["both_amounts"]);
    expect(rowFlags({ txnDate: "2026-01-02", debit: 0, credit: 0, balance: null }, { duplicate: true })).toEqual(["no_amount", "duplicate"]);
  });
});

describe("dedupeKeyOf", () => {
  it("is stable for the same movement regardless of narration spacing", () => {
    const a = dedupeKeyOf({ txnDate: "2026-01-02", description: "IBFT  from Sindh", debit: 0, credit: 5000, balance: 15000 });
    const b = dedupeKeyOf({ txnDate: "2026-01-02", description: "ibft from sindh", debit: 0, credit: 5000, balance: 15000 });
    expect(a).toBe(b);
  });
});

describe("reconcileStatement", () => {
  it("reports missing balances instead of guessing", () => {
    const result = reconcileStatement({
      transactions: [{ rowIndex: 1, txnDate: "2026-01-02", debit: 0, credit: 10, balance: null, flags: [] }],
      statedOpening: null,
      statedClosing: null,
      sourceTransactionLines: 1,
    });
    expect(result.checks.find((check) => check.code === "arithmetic")?.pass).toBe(false);
  });
});

describe("suggestReceivableMatch", () => {
  const candidates = [
    { id: "r1", referenceNo: "RCV-001", sourceDocumentNo: "SI-0007", outstanding: 3000 },
    { id: "r2", referenceNo: "RCV-002", sourceDocumentNo: "SI-0009", outstanding: 3000 },
    { id: "r3", referenceNo: "RCV-003", sourceDocumentNo: "", outstanding: 4500 },
  ];

  it("suggests the only exact outstanding match", () => {
    expect(suggestReceivableMatch({ credit: 4500, description: "transfer", reference: "" }, candidates)).toBe("r3");
  });

  it("uses the invoice number in the narration when two receivables share the amount", () => {
    expect(suggestReceivableMatch({ credit: 3000, description: "Cheque deposit SI-0007", reference: "" }, candidates)).toBe("r1");
  });

  it("leaves ambiguous rows for a person to decide", () => {
    expect(suggestReceivableMatch({ credit: 3000, description: "deposit", reference: "" }, candidates)).toBeNull();
  });

  it("never matches debits or ignored rows", () => {
    expect(suggestReceivableMatch({ credit: 0, description: "RCV-003", reference: "" }, candidates)).toBeNull();
    expect(suggestReceivableMatch({ credit: 4500, description: "", reference: "", ignored: true }, candidates)).toBeNull();
  });

  it("does not suggest a receivable that cannot cover the credit", () => {
    expect(suggestReceivableMatch({ credit: 9000, description: "RCV-003", reference: "" }, candidates)).toBeNull();
  });
});

describe("markdownToSource", () => {
  it("drops separator rows and keeps plain text lines for the checks", () => {
    const source = markdownToSource(FIRECRAWL_STYLE_MARKDOWN);
    expect(source.tables).toHaveLength(1);
    expect(source.tables[0][0]).toEqual(["Date", "Description", "Reference", "Debit", "Credit", "Balance"]);
    expect(source.lines).toContain("Closing Balance 16,000.00");
  });

  it("maps every table row when a Markdown table splits across pages", () => {
    const split = `| Date | Description | Debit | Credit | Balance |
|---|---|---|---|---|
| 02-Jan-2026 | A | | 100.00 | 1,100.00 |

| Date | Description | Debit | Credit | Balance |
|---|---|---|---|---|
| 03-Jan-2026 | B | 50.00 | | 1,050.00 |`;
    const { transactions } = extractStatement(markdownToSource(split));
    expect(transactions.map((t) => t.description)).toEqual(["A", "B"]);
    expect(transactions.map((t) => t.rowIndex)).toEqual([1, 2]);
  });
});
