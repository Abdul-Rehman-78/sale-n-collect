import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/lib/permissions/catalog";

const m = vi.hoisted(() => ({ user: vi.fn(), approval: vi.fn(), resolve: vi.fn(), doc: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { appUser: { findUnique: m.user }, fiscalizeApproval: { findFirst: m.approval }, document: { findFirst: m.doc } } }));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: (fn: () => unknown) => fn() }));
vi.mock("@/lib/org-permission-store", () => ({ getOrgPolicyMap: vi.fn() }));
vi.mock("@/lib/permissions/resolve", () => ({ resolvePermissions: m.resolve }));
vi.mock("@/lib/notifications", () => ({ notify: vi.fn() }));

import { APPROVE_FISCALIZE_KEY, FISCALIZE_KEY, NOT_APPROVED_MESSAGE, gateFiscalize } from "@/lib/fiscalize-approval";

const base = ["sales.sale_invoice.view", "sales.sale_invoice.post"] as PermissionKey[];
const reviewer = { keys: new Set([...base, FISCALIZE_KEY, APPROVE_FISCALIZE_KEY]), isSuperadminBypass: false };
const initiator = { keys: new Set(base), isSuperadminBypass: false };
const superadmin = { keys: new Set<PermissionKey>(), isSuperadminBypass: true };
const input = { userId: "u1", documentId: "invoice" };

beforeEach(() => {
  vi.resetAllMocks();
  m.approval.mockResolvedValue(null);
  m.user.mockResolvedValue({ id: "u1", role: "staff", tenantId: "tenant", active: true });
  m.resolve.mockResolvedValue(initiator);
  m.doc.mockResolvedValue({ updatedAt: "2026-11-01T00:00:00Z" });
});

describe("gateFiscalize role compatibility", () => {
  it("lets the acting superadmin send without a user permission lookup", async () => {
    expect(await gateFiscalize({ ...input, permissions: superadmin })).toBeNull();
    expect(m.user).not.toHaveBeenCalled();
  });
  it.each(["admin", "staff"])("lets a %s reviewer send regardless of the old approval flag", async (role) => {
    m.user.mockResolvedValue({ id: "u1", role, tenantId: "tenant", active: true, requiresInvoiceApproval: true });
    m.resolve.mockResolvedValue(reviewer);
    expect(await gateFiscalize({ ...input, permissions: reviewer })).toBeNull();
  });
  it("does not promote an old direct sender to reviewer", async () => {
    m.user.mockResolvedValue({ id: "u1", role: "staff", tenantId: "tenant", active: true, requiresInvoiceApproval: false });
    await expect(gateFiscalize({ ...input, permissions: initiator })).rejects.toThrow(NOT_APPROVED_MESSAGE);
  });
  it("allows a requester's valid approval even without Fiscalize", async () => {
    m.approval.mockResolvedValue({ id: "approval-1", decidedAt: "2026-11-02T00:00:00Z" });
    expect(await gateFiscalize({ ...input, permissions: initiator })).toBe("approval-1");
    expect(m.approval).toHaveBeenLastCalledWith({ where: { documentId: "invoice", requestedBy: "u1", status: "approved" } });
  });
});
