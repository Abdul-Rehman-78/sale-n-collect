// Pure helpers for the bank statement review screen. No React, no server calls.

import { round2, type BankStatementReconciliation } from "@/lib/bank-statement/core";
import { nameWords } from "@/lib/bank-statement/match";
import type { BankStatementTransaction } from "@/types/database";

export type ReviewRow = Pick<
  BankStatementTransaction,
  | "id"
  | "txnDate"
  | "description"
  | "debit"
  | "credit"
  | "balance"
  | "ignored"
  | "matchedReceivableId"
  | "matchSource"
  | "partyId"
  | "receivableId"
  | "paymentId"
  | "clientName"
  | "flags"
  | "billAllocations"
>;

/**
 * Where a row stands in the matching work:
 * - `out`        money out, needs no client
 * - `skipped`    already imported, kept for the record
 * - `confirmed`  a person chose the client or receivable, or it is already recorded
 * - `suggested`  the system proposed a receivable and nobody has accepted it yet
 * - `none`       a credit with no chosen client
 */
export type MatchState = "out" | "skipped" | "confirmed" | "suggested" | "none";

export function rowMatchState(row: ReviewRow): MatchState {
  if (row.ignored) return "skipped";
  if (!(Number(row.credit) > 0)) return "out";
  if (row.billAllocations?.length && !row.paymentId) return "confirmed";
  const recorded = Boolean(row.paymentId) && Boolean(row.matchedReceivableId);
  if (recorded) return "confirmed";
  const inLane = Boolean(row.paymentId) && Boolean(row.receivableId);
  if (inLane) return row.partyId ? "confirmed" : "none";
  if (row.matchedReceivableId) return row.matchSource === "suggested" ? "suggested" : "confirmed";
  return "none";
}

export type MatchProgress = { credits: number; confirmed: number; suggested: number; open: number };

export function matchProgress(rows: readonly ReviewRow[]): MatchProgress {
  let credits = 0;
  let confirmed = 0;
  let suggested = 0;
  for (const row of rows) {
    const state = rowMatchState(row);
    if (state === "out" || state === "skipped") continue;
    credits += 1;
    if (state === "confirmed") confirmed += 1;
    else if (state === "suggested") suggested += 1;
  }
  return { credits, confirmed, suggested, open: credits - confirmed };
}

/** Short channel code from the first word of a narration, e.g. "RAAST P2P FT ..." gives "RAAST". */
export function channelCode(description: string): string {
  const first = description.trim().split(/\s+/)[0] ?? "";
  const letters = first.replace(/[^A-Za-z]/g, "").toUpperCase();
  return letters.slice(0, 8) || "BANK";
}

const CHANNEL_LABELS: Record<string, string> = {
  RAAST: "Raast instant payment",
  IBFT: "Interbank transfer",
  INTBRN: "Internet banking",
  ONL: "Online clearing",
  TRF: "Transfer",
  ATM: "ATM",
  POS: "Card payment",
  CHQ: "Cheque",
  CHEQUE: "Cheque",
};

export function channelLabel(code: string): string {
  return CHANNEL_LABELS[code] ?? code;
}

/** Bank PDFs often leave HTML codes such as &amp; in a narration. Show the character, not the code. */
export function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

export type DayGroup<T extends ReviewRow> = {
  date: string | null;
  rows: T[];
  credits: number;
  debits: number;
};

/** Groups rows that are already in statement order by their date. Rows without a date share one group. */
export function groupByDate<T extends ReviewRow>(rows: readonly T[]): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === row.txnDate) {
      last.rows.push(row);
    } else {
      groups.push({ date: row.txnDate, rows: [row], credits: 0, debits: 0 });
    }
  }
  for (const group of groups) {
    group.credits = round2(group.rows.reduce((sum, row) => sum + Number(row.credit), 0));
    group.debits = round2(group.rows.reduce((sum, row) => sum + Number(row.debit), 0));
  }
  return groups;
}

export type DayTotal = { date: string; collected: number };

/** Money collected per calendar day, oldest first. Rows without a date are left out. */
export function dailyCollected(rows: readonly ReviewRow[]): DayTotal[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row.txnDate || row.ignored) continue;
    const credit = Number(row.credit);
    if (!(credit > 0)) continue;
    totals.set(row.txnDate, round2((totals.get(row.txnDate) ?? 0) + credit));
  }
  return [...totals.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, collected]) => ({ date, collected }));
}

/** Balance before the row, from its own running balance. Null when the statement gave no balance. */
export function balanceBefore(row: Pick<BankStatementTransaction, "balance" | "credit" | "debit">): number | null {
  if (row.balance === null) return null;
  return round2(Number(row.balance) - Number(row.credit) + Number(row.debit));
}

const TOLERANCE = 0.5;

export type StatementEquation = {
  opening: number | null;
  collected: number;
  paidOut: number;
  closing: number | null;
  /** Opening + collected − paid out. Null when the opening balance is unknown. */
  computedClosing: number | null;
  /** Opening the first row's running balance implies. Null when it has none. */
  impliedOpening: number | null;
  openingMismatch: boolean;
  closingMismatch: boolean;
};

export function statementEquation(
  reconciliation: BankStatementReconciliation | null,
  rows: readonly Pick<BankStatementTransaction, "balance" | "credit" | "debit">[],
): StatementEquation {
  const collected = round2(rows.reduce((sum, row) => sum + Number(row.credit), 0));
  const paidOut = round2(rows.reduce((sum, row) => sum + Number(row.debit), 0));
  const opening = reconciliation?.openingBalance ?? null;
  const closing = reconciliation?.closingBalance ?? null;
  const firstWithBalance = rows.find((row) => row.balance !== null);
  const impliedOpening = firstWithBalance ? balanceBefore(firstWithBalance) : null;
  const computedClosing = opening === null ? null : round2(opening + collected - paidOut);
  return {
    opening,
    collected,
    paidOut,
    closing,
    computedClosing,
    impliedOpening,
    openingMismatch: opening !== null && impliedOpening !== null && Math.abs(opening - impliedOpening) > TOLERANCE,
    closingMismatch: closing !== null && computedClosing !== null && Math.abs(closing - computedClosing) > TOLERANCE,
  };
}

export type HighlightedText = { before: string; hit: string; after: string };

/** Splits a narration around the client name so the name can be marked. Falls back to the longest matching word. */
export function highlightName(text: string, name: string): HighlightedText {
  const none = { before: text, hit: "", after: "" };
  const needle = name.trim();
  if (!needle || !text) return none;
  const lower = text.toLowerCase();
  const tries = [needle, ...nameWords(needle, { stopWords: [] }).sort((a, b) => b.length - a.length)];
  for (const candidate of tries) {
    const at = lower.indexOf(candidate.toLowerCase());
    if (at >= 0) return { before: text.slice(0, at), hit: text.slice(at, at + candidate.length), after: text.slice(at + candidate.length) };
  }
  return none;
}

export const dayLabelLong = (date: string | null) =>
  date ? new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) : "No date";

export const dayLabelShort = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export const dayLabelCell = (date: string | null) =>
  date ? new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

/** 1,234,567 becomes 1.23M; under a million it becomes 459K. */
export function compactAmount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(Math.round(value));
}
