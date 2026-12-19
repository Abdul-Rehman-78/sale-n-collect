// Numbers for the Bank Statement dashboard. Pure: callers pass rows already read from the database.

import { round2 } from "@/lib/bank-statement/core";

export type DashboardTxn = {
  txnDate: string | null;
  credit: number;
  debit: number;
  clientName: string;
  ignored: boolean;
  /** A payment was recorded for this credit. */
  paymentId: string | null;
  /** A receivable was created in the Bank statement lane for this credit. */
  receivableId: string | null;
  matchedReceivableId: string | null;
};

export type DashboardStatement = {
  id: string;
  fileName: string;
  status: string;
  createdAt: string;
  appliedAt: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  closingBalance: number | null;
  rowCount: number;
  totalCredits: number;
};

export type BankStatementDashboard = {
  statementCount: number;
  appliedCount: number;
  collected: number;
  paidOut: number;
  /** Closing balance of the statement with the latest period end, when it has one. */
  latestBalance: number | null;
  latestBalanceDate: string | null;
  creditCount: number;
  /** Credits recorded against an existing receivable. */
  matchedCount: number;
  /** Credits sent to the Bank statement lane (no open receivable matched). */
  laneCount: number;
  /** Credits not applied yet. */
  waitingCount: number;
  waitingAmount: number;
  matchedPercent: number;
  months: { month: string; label: string; collected: number; paidOut: number }[];
  topClients: { name: string; amount: number; count: number }[];
  recent: { id: string; at: string; title: string; detail: string }[];
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthLabel = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`;

export function buildBankStatementDashboard(
  transactions: DashboardTxn[],
  statements: DashboardStatement[],
  range: { from: string; to: string } | null = null,
): BankStatementDashboard {
  const live = transactions.filter((txn) => !txn.ignored);
  const scoped = range
    ? live.filter((txn) => txn.txnDate !== null && txn.txnDate >= range.from && txn.txnDate <= range.to)
    : live;

  const credits = scoped.filter((txn) => txn.credit > 0);
  const collected = round2(credits.reduce((sum, txn) => sum + txn.credit, 0));
  const paidOut = round2(scoped.reduce((sum, txn) => sum + txn.debit, 0));

  const recorded = credits.filter((txn) => txn.paymentId);
  const matchedCount = recorded.filter((txn) => !txn.receivableId).length;
  const laneCount = recorded.filter((txn) => txn.receivableId).length;
  const waiting = credits.filter((txn) => !txn.paymentId);

  const byMonth = new Map<string, { collected: number; paidOut: number }>();
  for (const txn of scoped) {
    if (!txn.txnDate) continue;
    const key = txn.txnDate.slice(0, 7);
    const bucket = byMonth.get(key) ?? { collected: 0, paidOut: 0 };
    bucket.collected += txn.credit;
    bucket.paidOut += txn.debit;
    byMonth.set(key, bucket);
  }
  const months = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, value]) => ({
      month,
      label: monthLabel(month),
      collected: round2(value.collected),
      paidOut: round2(value.paidOut),
    }));

  const byClient = new Map<string, { amount: number; count: number }>();
  for (const txn of credits) {
    const name = txn.clientName.trim();
    if (!name) continue;
    const entry = byClient.get(name) ?? { amount: 0, count: 0 };
    entry.amount += txn.credit;
    entry.count += 1;
    byClient.set(name, entry);
  }
  const topClients = [...byClient.entries()]
    .map(([name, value]) => ({ name, amount: round2(value.amount), count: value.count }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
    .slice(0, 6);

  const latest = statements
    .filter((statement) => statement.closingBalance !== null && statement.periodTo)
    .sort((a, b) => (b.periodTo ?? "").localeCompare(a.periodTo ?? ""))[0];

  const recent = [...statements]
    .sort((a, b) => (b.appliedAt ?? b.createdAt).localeCompare(a.appliedAt ?? a.createdAt))
    .slice(0, 6)
    .map((statement) => ({
      id: statement.id,
      at: statement.appliedAt ?? statement.createdAt,
      title: statement.fileName,
      detail:
        statement.status === "applied"
          ? `Applied · ${statement.rowCount.toLocaleString("en-PK")} rows`
          : statement.status === "failed"
            ? "Could not be read"
            : `Waiting for review · ${statement.rowCount.toLocaleString("en-PK")} rows`,
    }));

  return {
    statementCount: statements.length,
    appliedCount: statements.filter((statement) => statement.status === "applied").length,
    collected,
    paidOut,
    latestBalance: latest?.closingBalance ?? null,
    latestBalanceDate: latest?.periodTo ?? null,
    creditCount: credits.length,
    matchedCount,
    laneCount,
    waitingCount: waiting.length,
    waitingAmount: round2(waiting.reduce((sum, txn) => sum + txn.credit, 0)),
    matchedPercent: recorded.length ? Math.round((matchedCount / recorded.length) * 100) : 0,
    months,
    topClients,
    recent,
  };
}
