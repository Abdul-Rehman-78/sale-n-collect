import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => ({
  denied: false,
  receivables: [] as Record<string, unknown>[], payments: [] as Record<string, unknown>[],
  dispatches: [] as Record<string, unknown>[], history: [] as Record<string, unknown>[],
  rowsRead: vi.fn(), paymentsRead: vi.fn(), dispatchesRead: vi.fn(), historyRead: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// Tenant lookup reads request cookies in production; the test supplies the tenant directly.
vi.mock("@/lib/tenant-scope", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tenant-scope")>()),
  requireTenantId: async () => currentTenant,
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({ user: { id: "admin", name: "Admin", role: "admin" }, permissions: {} }),
  guardPermission: () => { if (memory.denied) throw new Error("Permission denied"); },
  isPermissionDenied: () => false,
}));
vi.mock("@/lib/db", () => ({ db: {
  receivable: { findMany: memory.rowsRead, count: async () => memory.receivables.length }, receivablePayment: { findMany: memory.paymentsRead, count: async () => memory.payments.length },
  collectionDispatchLog: { findMany: memory.dispatchesRead, count: async () => memory.dispatches.length }, receivableStatusHistory: { findMany: memory.historyRead },
  bankStatementTransaction: { findMany: async () => [] },
} }));

import { getCollectionsOverview } from "./collections";

type PageOpts = { range: { from: number; to: number }; where?: Record<string, unknown> };
const page = (rows: Record<string, unknown>[]) => async ({ range }: PageOpts) => rows.slice(range.from, range.to + 1);

// A fresh tenant per test: the overview base is cached per tenant for 8 seconds, and fake timers hold the clock still.
let currentTenant = "tenant-0";
let tenantSeq = 0;

beforeEach(() => {
  vi.clearAllMocks();
  currentTenant = `tenant-${++tenantSeq}`;
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-28T10:00:00Z"));
  memory.denied = false;
  memory.receivables = Array.from({ length: 1205 }, (_, i) => ({ id: `r-${i}`, partyName: `Party ${i}`, referenceNo: `RCV-${i}`, status: "pending",
    amountTotal: 1000, amountPaid: 0, dueDate: "2026-10-01", createdAt: "2026-10-01T10:00:00Z", deletedAt: null }));
  memory.payments = Array.from({ length: 1205 }, (_, i) => ({ receivableId: `r-${i}`, amount: 10, paidOn: "2026-10-28", approvalStatus: "approved" }));
  memory.dispatches = Array.from({ length: 1307 }, () => ({ status: "sent", sentAt: "2026-10-28T09:00:00Z" }));
  memory.history = [];
  memory.rowsRead.mockImplementation(page(memory.receivables));
  memory.paymentsRead.mockImplementation(page(memory.payments));
  memory.dispatchesRead.mockImplementation(page(memory.dispatches));
  memory.historyRead.mockImplementation(page(memory.history));
});

afterEach(() => vi.useRealTimers());

describe("collections overview loading", () => {
  it("includes every paginated receivable, payment, and dispatch beyond the old caps", async () => {
    const result = await getCollectionsOverview();
    expect(result.totalOutstanding).toBe(1_205_000);
    expect(result.collectedThisMonth).toBe(12_050);
    expect(result.sentThisMonth).toBe(1307);
    for (const read of [memory.rowsRead, memory.paymentsRead, memory.dispatchesRead]) {
      expect(read).toHaveBeenCalledTimes(2);
      expect(read.mock.calls[1][0].range.from).toBe(1000);
      expect(read.mock.calls[1][0].range.to).toBeGreaterThanOrEqual(1204);
      expect(read.mock.calls[0][0].orderBy).toEqual({ id: "asc" });
    }
    expect(memory.dispatchesRead.mock.calls[0][0].where).toEqual({ sentAt: { gte: "2026-09-30T19:00:00.000Z", lte: "2026-10-28T10:00:00.000Z" } });
  });

  it("continues past deleted history to find five valid recent events", async () => {
    memory.history = Array.from({ length: 1005 }, (_, i) => ({ id: `h-${i}`, receivableId: i < 1000 ? "deleted" : "r-0",
      changedAt: "2026-10-28T09:00:00Z", fromStatus: "pending", toStatus: "invoiced", reason: "Invoice COL-001 generated", changedByName: "Admin" }));
    memory.historyRead.mockImplementation(page(memory.history));
    expect((await getCollectionsOverview()).recentActivity).toHaveLength(5);
    expect(memory.historyRead).toHaveBeenCalledTimes(2);
  });

  it("requires overview permission before reading financial data", async () => {
    memory.denied = true;
    await expect(getCollectionsOverview()).rejects.toThrow("Permission denied");
    expect(memory.rowsRead).not.toHaveBeenCalled();
  });

  it("propagates load failures instead of returning zero balances", async () => {
    memory.paymentsRead.mockRejectedValueOnce(new Error("Database unavailable"));
    await expect(getCollectionsOverview()).rejects.toThrow("Database unavailable");
  });
});
