import { describe, expect, it } from "vitest";
import {
  balanceBefore,
  channelCode,
  compactAmount,
  decodeEntities,
  dailyCollected,
  groupByDate,
  highlightName,
  matchProgress,
  rowMatchState,
  statementEquation,
  type ReviewRow,
} from "@/lib/bank-statement/review-model";
import type { BankStatementReconciliation } from "@/lib/bank-statement/core";

const base: ReviewRow = {
  id: "r1",
  txnDate: "2026-06-01",
  description: "RAAST P2P FT 2026-06-06 AL-NASAR TRADER",
  debit: 0,
  credit: 100,
  balance: 100,
  ignored: false,
  matchedReceivableId: null,
  matchSource: "",
  partyId: null,
  receivableId: null,
  paymentId: null,
  clientName: "",
  flags: "",
};
const row = (patch: Partial<ReviewRow>): ReviewRow => ({ ...base, ...patch });

describe("rowMatchState", () => {
  it("treats debits as money out and ignored rows as skipped", () => {
    expect(rowMatchState(row({ credit: 0, debit: 50 }))).toBe("out");
    expect(rowMatchState(row({ ignored: true }))).toBe("skipped");
  });
  it("tells a system suggestion from a person's choice", () => {
    expect(rowMatchState(row({ matchedReceivableId: "x", matchSource: "suggested" }))).toBe("suggested");
    expect(rowMatchState(row({ matchedReceivableId: "x", matchSource: "manual" }))).toBe("confirmed");
    expect(rowMatchState(row({}))).toBe("none");
  });
  it("counts a recorded payment and a lane credit with a client as confirmed", () => {
    expect(rowMatchState(row({ paymentId: "p", matchedReceivableId: "x" }))).toBe("confirmed");
    expect(rowMatchState(row({ paymentId: "p", receivableId: "rc", partyId: "c1" }))).toBe("confirmed");
    expect(rowMatchState(row({ paymentId: "p", receivableId: "rc" }))).toBe("none");
  });
});

describe("matchProgress", () => {
  it("counts only credits that are not skipped", () => {
    const rows = [
      row({ id: "a", matchedReceivableId: "x", matchSource: "manual" }),
      row({ id: "b", matchedReceivableId: "y", matchSource: "suggested" }),
      row({ id: "c" }),
      row({ id: "d", credit: 0, debit: 5 }),
      row({ id: "e", ignored: true }),
    ];
    expect(matchProgress(rows)).toEqual({ credits: 3, confirmed: 1, suggested: 1, open: 2 });
  });
});

describe("channelCode", () => {
  it("reads the first word of the narration", () => {
    expect(channelCode("RAAST P2P FT 2026")).toBe("RAAST");
    expect(channelCode("INTBRN FT CR 0081")).toBe("INTBRN");
    expect(channelCode("1234")).toBe("BANK");
  });
});

describe("groupByDate and dailyCollected", () => {
  const rows = [
    row({ id: "1", txnDate: "2026-06-01", credit: 100 }),
    row({ id: "2", txnDate: "2026-06-01", credit: 0, debit: 40 }),
    row({ id: "3", txnDate: "2026-06-02", credit: 25.5 }),
    row({ id: "4", txnDate: "2026-06-02", credit: 10, ignored: true }),
  ];
  it("groups neighbouring rows and sums each side", () => {
    const groups = groupByDate(rows);
    expect(groups.map((g) => [g.date, g.rows.length, g.credits, g.debits])).toEqual([
      ["2026-06-01", 2, 100, 40],
      ["2026-06-02", 2, 35.5, 0],
    ]);
  });
  it("sums only credits that count, oldest day first", () => {
    expect(dailyCollected(rows)).toEqual([
      { date: "2026-06-01", collected: 100 },
      { date: "2026-06-02", collected: 25.5 },
    ]);
  });
});

describe("statementEquation", () => {
  const reconciliation = { openingBalance: 0, closingBalance: 0 } as BankStatementReconciliation;
  it("flags an opening the first row does not imply and a closing the rows do not reach", () => {
    const rows = [
      { credit: 259243, debit: 0, balance: 847734 },
      { credit: 0, debit: 847734, balance: null },
    ];
    const eq = statementEquation(reconciliation, rows);
    expect(eq.impliedOpening).toBe(588491);
    expect(eq.openingMismatch).toBe(true);
    expect(eq.computedClosing).toBe(-588491);
    expect(eq.closingMismatch).toBe(true);
  });
  it("reports no mismatch when the numbers agree", () => {
    const eq = statementEquation({ openingBalance: 100, closingBalance: 150 } as BankStatementReconciliation, [{ credit: 50, debit: 0, balance: 150 }]);
    expect(eq.openingMismatch).toBe(false);
    expect(eq.closingMismatch).toBe(false);
  });
  it("copes with no reconciliation", () => {
    const eq = statementEquation(null, []);
    expect(eq.opening).toBeNull();
    expect(eq.computedClosing).toBeNull();
    expect(eq.openingMismatch).toBe(false);
  });
});

describe("balanceBefore", () => {
  it("works back from the running balance", () => {
    expect(balanceBefore({ balance: 847734, credit: 259243, debit: 0 })).toBe(588491);
    expect(balanceBefore({ balance: null, credit: 1, debit: 0 })).toBeNull();
  });
});

describe("highlightName", () => {
  it("marks the client name inside the narration", () => {
    expect(highlightName("RAAST P2P FT AL-NASAR TRADER MBMB88", "Al-Nasar Trader")).toEqual({
      before: "RAAST P2P FT ",
      hit: "AL-NASAR TRADER",
      after: " MBMB88",
    });
  });
  it("falls back to the longest word that appears", () => {
    expect(highlightName("INTBRN FT CR EDEN APPARELS", "Eden Apparels Pvt Ltd").hit).toBe("APPARELS");
  });
  it("returns the text untouched when nothing matches", () => {
    expect(highlightName("ONL OWD CLG", "Nobody")).toEqual({ before: "ONL OWD CLG", hit: "", after: "" });
  });
});

describe("compactAmount", () => {
  it("shortens large amounts", () => {
    expect(compactAmount(1_602_347)).toBe("1.60M");
    expect(compactAmount(259_243)).toBe("259K");
    expect(compactAmount(950)).toBe("950");
  });
});

describe("decodeEntities", () => {
  it("turns HTML codes left by the PDF reader into characters", () => {
    expect(decodeEntities("M.F &amp; CO")).toBe("M.F & CO");
    expect(decodeEntities("plain text")).toBe("plain text");
  });
});
