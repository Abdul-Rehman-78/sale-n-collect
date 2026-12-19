import { beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => ({
  role: "admin", denied: "", conflict: false, row: {} as Record<string, unknown>,
  invoices: [] as Record<string, unknown>[], lines: [] as { invoiceId: string; receivableId: string }[],
  dispatches: [] as Record<string, unknown>[],
  payment: vi.fn(), history: vi.fn(), update: vi.fn(), deletedPayment: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({ user: { id: "admin", name: "Admin", role: memory.role }, permissions: {} }),
  guardPermission: (key: string) => { if (key === memory.denied) throw new Error("Permission denied"); },
  isPermissionDenied: (err: unknown) => err instanceof Error && err.message === "Permission denied",
}));
vi.mock("@/lib/collections/settings", () => ({ loadCollectionsSettings: async () => ({ requireReasonOnBackwardMove: true }), loadRequireReasonOnBackwardMove: async () => true }));
vi.mock("@/lib/db", () => ({ db: {
  receivable: {
    findFirst: async () => ({ ...memory.row }),
    update: ({ data }: { data: Record<string, unknown> }) => { memory.update(data); Object.assign(memory.row, data); return memory.row; },
    updateManyReturning: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (memory.conflict) return [];
      if (where.status !== undefined && memory.row.status !== where.status) return [];
      if (where.amountPaid !== undefined && Number(memory.row.amountPaid) !== Number(where.amountPaid)) return [];
      memory.update(data);
      Object.assign(memory.row, data);
      return [{ ...memory.row }];
    },
  },
  collectionInvoice: {
    findMany: async (opts?: { where?: { receivableId?: string; id?: { in?: string[] } } }) => memory.invoices.filter((invoice) => {
      const where = opts?.where;
      if (where?.receivableId && invoice.receivableId !== where.receivableId) return false;
      if (where?.id?.in && !where.id.in.includes(String(invoice.id))) return false;
      return true;
    }),
  },
  collectionInvoiceLine: { findMany: async () => memory.lines },
  collectionDispatchLog: { findMany: async () => memory.dispatches },
  receivablePayment: { create: memory.payment, deleteMany: memory.deletedPayment },
  receivableStatusHistory: { create: memory.history },
} }));

import { transitionReceivable } from "./collections";

beforeEach(() => {
  vi.clearAllMocks();
  memory.role = "admin"; memory.denied = ""; memory.conflict = false;
  memory.invoices = []; memory.lines = []; memory.dispatches = [];
  memory.payment.mockResolvedValue({ id: "pay-1" });
  memory.row = { id: "r", tenantId: "tenant", status: "pending", amountTotal: 1000, amountPaid: 0, deletedAt: null, boardPosition: 0 };
});

describe("typed collections transition outcomes", () => {
  it("returns generation and sending prerequisites without changing the record", async () => {
    expect(await transitionReceivable({ id: "r", to: "invoiced" })).toMatchObject({ ok: false, code: "GENERATE_INVOICE_REQUIRED" });
    expect(await transitionReceivable({ id: "r", to: "sent" })).toMatchObject({ ok: false, code: "SEND_REQUIRED" });
    expect(memory.update).not.toHaveBeenCalled(); expect(memory.history).not.toHaveBeenCalled();
  });
  it("requires payment details before changing to paid", async () => {
    expect(await transitionReceivable({ id: "r", to: "paid" })).toMatchObject({ ok: false, code: "CONFIRM_PAYMENT_REQUIRED" });
    expect(memory.payment).not.toHaveBeenCalled();
  });
  it("returns a forbidden outcome for staff backwards moves, not a reason prompt", async () => {
    memory.role = "staff"; memory.row.status = "sent";
    expect(await transitionReceivable({ id: "r", to: "pending" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(memory.update).not.toHaveBeenCalled();
  });
  it("returns permission denial as a typed outcome", async () => {
    memory.denied = "collections.payment.confirm";
    expect(await transitionReceivable({ id: "r", to: "paid" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
  it("requires and audits reasons for admin backwards and exception moves", async () => {
    memory.row.status = "sent";
    expect(await transitionReceivable({ id: "r", to: "pending" })).toMatchObject({ code: "REASON_REQUIRED" });
    expect(await transitionReceivable({ id: "r", to: "written_off" })).toMatchObject({ code: "REASON_REQUIRED" });
    expect(await transitionReceivable({ id: "r", to: "pending", reason: "Correcting stage", via: "board" })).toMatchObject({ ok: true, finalStatus: "pending" });
    expect(memory.history).toHaveBeenCalledWith({ data: expect.objectContaining({ reason: "Correcting stage", via: "board" }) });
  });
  it("records partial and full payments with the board origin", async () => {
    const payment = { amount: 300, method: "cash", paidOn: "2026-10-25" };
    expect(await transitionReceivable({ id: "r", to: "paid", payment, via: "board" })).toMatchObject({ ok: true, finalStatus: "in_process" });
    expect(memory.row.amountPaid).toBe(300);
    expect(await transitionReceivable({ id: "r", to: "paid", payment: { ...payment, amount: 700 }, via: "board" })).toMatchObject({ ok: true, finalStatus: "paid" });
    expect(memory.row.amountPaid).toBe(1000);
    expect(memory.payment).toHaveBeenCalledTimes(2);
    expect(memory.history).toHaveBeenLastCalledWith({ data: expect.objectContaining({ via: "board", toStatus: "paid" }) });
  });
  it("returns the changed fields so the board can update the card without refetching", async () => {
    const result = await transitionReceivable({ id: "r", to: "paid", payment: { amount: 300, method: "cash", paidOn: "2026-10-25" }, via: "board", clearBoardStage: true });
    expect(result.patch).toMatchObject({ status: "in_process", amountPaid: 300, boardStage: null });
  });
  it("marks sent with a reason without creating a dispatch or payment", async () => {
    expect(await transitionReceivable({ id: "r", to: "sent", reason: "Delivered in person" })).toMatchObject({ ok: true, finalStatus: "sent" });
    expect(memory.dispatches).toHaveLength(0); expect(memory.payment).not.toHaveBeenCalled();
  });

  it("CB-BUG-001 denies staff recovery from disputed or written off", async () => {
    memory.role = "staff";
    for (const status of ["disputed", "written_off"] as const) {
      memory.row.status = status;
      expect(await transitionReceivable({ id: "r", to: "pending", via: "board" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    expect(memory.update).not.toHaveBeenCalled();
    expect(memory.history).not.toHaveBeenCalled();
  });

  it("CB-BUG-001 lets an admin reopen a disputed receivable only with a reason", async () => {
    memory.row.status = "disputed";
    expect(await transitionReceivable({ id: "r", to: "pending" })).toMatchObject({ code: "REASON_REQUIRED" });
    expect(await transitionReceivable({ id: "r", to: "pending", reason: "Customer withdrew the dispute", via: "board" })).toMatchObject({ ok: true, finalStatus: "pending" });
    expect(memory.history).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: "disputed", reason: "Customer withdrew the dispute", via: "board" }) });
  });

  it("CB-BUG-002 refuses to demote a fully paid receivable", async () => {
    memory.row = { ...memory.row, status: "paid", amountPaid: 1000, amountTotal: 1000 };
    expect(await transitionReceivable({ id: "r", to: "pending", reason: "Reopen" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(memory.update).not.toHaveBeenCalled();
    expect(memory.payment).not.toHaveBeenCalled();
  });

  it("CB-BUG-009 and CB-BUG-008 accept a final invoice, including one linked only by a statement line", async () => {
    memory.invoices = [{ id: "draft", receivableId: "r", status: "draft", mergedIntoId: null }];
    expect(await transitionReceivable({ id: "r", to: "invoiced" })).toMatchObject({ code: "GENERATE_INVOICE_REQUIRED" });
    memory.invoices = [{ id: "stmt", receivableId: "other", status: "final", mergedIntoId: null }];
    memory.lines = [{ invoiceId: "stmt", receivableId: "r" }];
    expect(await transitionReceivable({ id: "r", to: "invoiced", via: "board" })).toMatchObject({ ok: true, finalStatus: "invoiced" });
  });

  it("CB-BUG-012 rejects a payment above outstanding instead of capping it", async () => {
    expect(await transitionReceivable({ id: "r", to: "paid", payment: { amount: 100000, method: "cash", paidOn: "2026-10-25" } })).toMatchObject({
      ok: false, code: "CONFIRM_PAYMENT_REQUIRED",
    });
    expect(memory.payment).not.toHaveBeenCalled();
    expect(memory.row.amountPaid).toBe(0);
  });

  it("CB-PAY-019 rejects another payment when nothing is outstanding", async () => {
    memory.row = { ...memory.row, status: "paid", amountPaid: 1000, amountTotal: 1000 };
    expect(await transitionReceivable({ id: "r", to: "paid", payment: { amount: 10, method: "cash", paidOn: "2026-10-25" } })).toMatchObject({
      ok: false, code: "CONFIRM_PAYMENT_REQUIRED",
    });
    expect(memory.payment).not.toHaveBeenCalled();
  });

  it("CB-BUG-020 returns stale when the receivable changed before the write", async () => {
    memory.conflict = true;
    expect(await transitionReceivable({ id: "r", to: "in_process" })).toMatchObject({ ok: false, code: "STALE" });
    expect(memory.history).not.toHaveBeenCalled();
  });

  it("CB-BUG-016 rolls the status back when history cannot be saved", async () => {
    memory.history.mockRejectedValueOnce(new Error("history down"));
    expect(await transitionReceivable({ id: "r", to: "in_process", via: "board" })).toMatchObject({ ok: false });
    expect(memory.row.status).toBe("pending");
    expect(memory.payment).not.toHaveBeenCalled();
  });
});
