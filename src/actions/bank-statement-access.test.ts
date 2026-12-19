import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/lib/permissions/catalog";

const m = vi.hoisted(() => ({ session: vi.fn(), statement: vi.fn(), transactions: vi.fn(), update: vi.fn(), candidates: vi.fn(), clients: vi.fn(), bills: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { bankStatement: { findFirst: m.statement }, bankStatementTransaction: { update: m.update } } }));
vi.mock("@/lib/permissions/session-guard", async (original) => ({ ...await original<typeof import("@/lib/permissions/session-guard")>(), requireSessionPermissions: m.session }));
vi.mock("@/lib/bank-statement/store", async (original) => ({ ...await original<typeof import("@/lib/bank-statement/store")>(), loadStatementTransactions: m.transactions, loadOpenCandidates: m.candidates, loadCustomerNames: m.clients, loadOpenBills: m.bills }));

import { getBankStatement, updateBankStatementRow, setBankStatementCreditClient, prepareBankStatementApply, applyBankStatementBatch, finishBankStatementApply } from "./bank-statements";

function grant(...actions: string[]) {
  m.session.mockResolvedValue({ user: { id: "staff", role: "staff" }, permissions: { keys: new Set(actions.map((key) => `collections.bank_statement.${key}` as PermissionKey)), isSuperadminBypass: false } });
}

beforeEach(() => {
  vi.resetAllMocks();
  m.statement.mockResolvedValue({ id: "statement", status: "ready", reconciliation: "{}" });
  m.transactions.mockResolvedValue([{ id: "row", notes: "", credit: 100 }]);
  m.candidates.mockResolvedValue([]);
  m.clients.mockResolvedValue([]);
  m.bills.mockResolvedValue([]);
});

describe("bank preparation and finance authorization", () => {
  it("gives an Initiator preparation controls without final apply controls", async () => {
    grant("view", "prepare");
    expect(await getBankStatement("statement")).toMatchObject({ canPrepare: true, canApply: false });
    expect(await updateBankStatementRow("statement", "row", { notes: "Check buyer" })).toMatchObject({ ok: true });
    expect(m.update).toHaveBeenCalledWith({ where: { id: "row" }, data: { notes: "Check buyer" } });
  });
  it("denies all final-apply entrypoints to a preparer", async () => {
    grant("view", "prepare");
    await expect(prepareBankStatementApply("statement")).rejects.toThrow();
    await expect(applyBankStatementBatch("statement", [])).rejects.toThrow();
    await expect(finishBankStatementApply("statement")).rejects.toThrow();
    expect(m.statement).not.toHaveBeenCalled();
  });
  it("does not let upload alone authorize preparation", async () => {
    grant("view", "upload");
    await expect(updateBankStatementRow("statement", "row", { notes: "change" })).rejects.toThrow();
    expect(m.update).not.toHaveBeenCalled();
  });
  it("preserves preparation for existing Apply holders", async () => {
    grant("view", "apply");
    expect(await getBankStatement("statement")).toMatchObject({ canPrepare: true, canApply: true });
  });
  it("prevents a preparer from changing the client of an applied statement", async () => {
    grant("prepare");
    m.statement.mockResolvedValue({ id: "statement", status: "applied" });
    expect(await setBankStatementCreditClient("statement", "row", "party")).toMatchObject({ ok: false });
    expect(m.update).not.toHaveBeenCalled();
  });
});
