import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  document: { findUnique: vi.fn(), findMany: vi.fn() },
  location: { findFirst: vi.fn() },
  account: { findMany: vi.fn(), findFirst: vi.fn() },
  rpc: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { document: m.document, location: m.location, account: m.account } }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServiceRole: () => ({ rpc: m.rpc }) }));

import { commitDocumentPost } from "@/lib/posting";

const doc = {
  id: "doc", tenantId: "tenant", type: "sale_invoice", number: "SI-1", date: "2026-11-15",
  locationId: "location", sourceId: null, notes: "", grandTotal: 236, subtotal: 200,
  taxAmount: 36, discount: 0, lines: [{ itemId: "item", qty: 2 }],
};
const accounts = ["1100", "2000", "4000", "2100", "1200"].map((code) => ({ id: `account-${code}`, code }));

beforeEach(() => {
  vi.resetAllMocks();
  m.document.findUnique.mockResolvedValue(doc);
  m.document.findMany.mockResolvedValue([]);
  m.account.findMany.mockResolvedValue(accounts);
  m.rpc.mockResolvedValue({ error: null });
});

describe("atomic document posting", () => {
  it("uses one account query and submits the expected stock and balanced journal to the atomic RPC", async () => {
    await commitDocumentPost("doc", "now");
    expect(m.account.findMany).toHaveBeenCalledOnce();
    expect(m.account.findFirst).not.toHaveBeenCalled();
    expect(m.rpc).toHaveBeenCalledOnce();
    const [name, args] = m.rpc.mock.calls[0];
    expect(name).toBe("commit_document_post");
    expect(args).toMatchObject({ p_id: "doc", p_tenant_id: "tenant", p_updated_at: "now", p_moves: [{ itemId: "item", qty: -2, locationId: "location" }] });
    expect(args.p_journal.lines).toMatchObject([
      { accountId: "account-1100", debit: 236, credit: 0 },
      { accountId: "account-4000", debit: 0, credit: 200 },
      { accountId: "account-2100", debit: 0, credit: 36 },
    ]);
  });

  it("uses the old lookup for duplicate account codes and propagates the RPC duplicate-post guard", async () => {
    m.account.findMany.mockResolvedValue([...accounts, { id: "duplicate", code: "1100" }]);
    m.account.findFirst.mockResolvedValue({ id: "legacy-first", code: "1100" });
    m.rpc.mockResolvedValue({ error: { message: "document_not_draft" } });
    await expect(commitDocumentPost("doc", "now")).rejects.toThrow("already posted");
    expect(m.account.findFirst).toHaveBeenCalledWith({ where: { code: "1100" } });
    expect(m.rpc.mock.calls[0][1].p_journal.lines[0].accountId).toBe("legacy-first");
  });
});
