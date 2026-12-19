import { describe, expect, it } from "vitest";
import { buildBankStatementDashboard, type DashboardStatement, type DashboardTxn } from "@/lib/bank-statement/dashboard";

const txn = (values: Partial<DashboardTxn>): DashboardTxn => ({
  txnDate: "2026-05-12", credit: 0, debit: 0, clientName: "", ignored: false, paymentId: null, receivableId: null,
  matchedReceivableId: null, ...values,
});
const statement = (values: Partial<DashboardStatement>): DashboardStatement => ({
  id: "s1", fileName: "may.pdf", status: "applied", createdAt: "2026-05-13T10:00:00Z", appliedAt: "2026-05-13T11:00:00Z",
  periodFrom: "2026-05-01", periodTo: "2026-05-31", closingBalance: 240000, rowCount: 3, totalCredits: 0, ...values,
});

describe("bank statement dashboard", () => {
  const rows = [
    txn({ credit: 123194, clientName: "Stylish Associate", paymentId: "p1" }),
    txn({ credit: 120079, clientName: "Al-Nasar Traders", paymentId: "p2", receivableId: "r2" }),
    txn({ credit: 5000, clientName: "Stylish Associate" }),
    txn({ debit: 3273 }),
    txn({ credit: 999, ignored: true }),
    txn({ txnDate: "2026-06-02", credit: 1000, paymentId: "p3" }),
  ];
  const result = buildBankStatementDashboard(rows, [statement({})]);

  it("totals collected and paid out, ignoring ignored rows", () => {
    expect(result.collected).toBe(249273);
    expect(result.paidOut).toBe(3273);
    expect(result.creditCount).toBe(4);
  });

  it("splits credits into matched, Bank statement lane and waiting", () => {
    expect(result.matchedCount).toBe(2);
    expect(result.laneCount).toBe(1);
    expect(result.waitingCount).toBe(1);
    expect(result.waitingAmount).toBe(5000);
    expect(result.matchedPercent).toBe(67);
  });

  it("groups months and ranks clients", () => {
    expect(result.months.map((m) => m.month)).toEqual(["2026-05", "2026-06"]);
    expect(result.months[0]).toMatchObject({ collected: 248273, paidOut: 3273 });
    expect(result.topClients[0]).toMatchObject({ name: "Stylish Associate", amount: 128194, count: 2 });
  });

  it("reports the latest closing balance and limits to a period", () => {
    expect(result.latestBalance).toBe(240000);
    const june = buildBankStatementDashboard(rows, [statement({})], { from: "2026-06-01", to: "2026-06-30" });
    expect(june.collected).toBe(1000);
  });
});
