import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ admins: vi.fn(), assignments: vi.fn(), policy: vi.fn(), count: vi.fn(), notificationCount: vi.fn(), user: vi.fn(), permissions: vi.fn(), approval: vi.fn(), doc: vi.fn(), consumed: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { appUser: { findMany: m.admins, findUnique: m.user }, userPermissionAssignment: { findMany: m.assignments }, fiscalizeApproval: { count: m.count, findFirst: m.approval, updateManyReturning: m.consumed }, document: { findFirst: m.doc }, notification: { count: m.notificationCount } } }));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: (fn: () => unknown) => fn() }));
vi.mock("@/lib/org-permission-store", () => ({ getOrgPolicyMap: m.policy }));
vi.mock("@/lib/notifications", () => ({ notify: m.notify }));
vi.mock("@/lib/permissions/resolve", () => ({ resolvePermissions: m.permissions }));

import { APPROVE_FISCALIZE_KEY, approverUserIds, countPendingFiscalizeApprovalsForUser, gateFiscalize, markApprovalUsed } from "@/lib/fiscalize-approval";

beforeEach(() => {
  vi.resetAllMocks();
  m.admins.mockResolvedValue([{ id: "allowed", role: "admin" }, { id: "denied", role: "admin" }]);
  m.policy.mockResolvedValue({ [APPROVE_FISCALIZE_KEY]: true });
  m.assignments.mockResolvedValue([{ userId: "denied", permissionKey: APPROVE_FISCALIZE_KEY, enabled: false }]);
});

describe("fiscalization approver queries", () => {
  it("includes granted staff and excludes staff without Approve or its prerequisites", async () => {
    m.admins.mockResolvedValue([{ id: "reviewer", role: "staff" }, { id: "initiator", role: "staff" }, { id: "incomplete", role: "staff" }]);
    m.assignments.mockResolvedValue([
      { userId: "reviewer", permissionKey: APPROVE_FISCALIZE_KEY, enabled: true },
      { userId: "reviewer", permissionKey: "sales.sale_invoice.fiscalize", enabled: true },
      { userId: "incomplete", permissionKey: APPROVE_FISCALIZE_KEY, enabled: true },
    ]);
    expect(await approverUserIds("tenant")).toEqual(["reviewer"]);
    expect(m.admins).toHaveBeenCalledWith({ where: { tenantId: "tenant", role: { in: ["admin", "staff"] }, active: true } });
  });

  it("honors explicit denials while fetching assignments in a batch", async () => {
    expect(await approverUserIds("tenant")).toEqual(["allowed"]);
    expect(m.assignments).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "tenant", permissionKey: { in: expect.arrayContaining([APPROVE_FISCALIZE_KEY]) } } }));
  });

  it("reads all pages before deciding who is authorized", async () => {
    m.assignments.mockReset();
    m.assignments.mockResolvedValueOnce(Array.from({ length: 1000 }, (_, i) => ({ userId: `other-${i}`, permissionKey: APPROVE_FISCALIZE_KEY, enabled: true })));
    m.assignments.mockResolvedValueOnce([{ userId: "denied", permissionKey: APPROVE_FISCALIZE_KEY, enabled: false }]);
    expect(await approverUserIds("tenant")).toEqual(["allowed"]);
    expect(m.assignments).toHaveBeenCalledTimes(2);
  });

  it("counts the badge without loading approval rows", async () => {
    m.count.mockResolvedValue(1200);
    m.notificationCount.mockResolvedValue(0);
    expect(await countPendingFiscalizeApprovalsForUser("tenant", "allowed")).toBe(1200);
    expect(m.count).toHaveBeenCalledWith({ where: { tenantId: "tenant", assignedTo: "allowed", status: "pending" } });
  });

  it("adds unread approve/reject decisions on the user's own requests to the badge", async () => {
    m.count.mockResolvedValue(0);
    m.notificationCount.mockResolvedValue(2);
    expect(await countPendingFiscalizeApprovalsForUser("tenant", "staff-1")).toBe(2);
    expect(m.notificationCount).toHaveBeenCalledWith({
      where: { tenantId: "tenant", userId: "staff-1", readAt: null, kind: { in: ["fiscalize_approved", "fiscalize_rejected"] } },
    });
  });
});

describe("permission-based FBR gate", () => {
  const key = APPROVE_FISCALIZE_KEY;
  const base = ["sales.sale_invoice.view", "sales.sale_invoice.post"];
  function permissions(keys: string[]): import("@/lib/permissions/types").ResolvedPermissions { return { keys: new Set(keys as import("@/lib/permissions/catalog").PermissionKey[]), isSuperadminBypass: false }; }
  beforeEach(() => {
    m.user.mockResolvedValue({ id: "actor", role: "staff", tenantId: "tenant", active: true });
    m.permissions.mockResolvedValue(permissions(base));
    m.approval.mockResolvedValue(null);
    m.doc.mockResolvedValue({ id: "invoice", updatedAt: "2026-11-01T00:00:00Z" });
  });
  it.each(["admin", "staff"])("%s needs approval when Approve is off even with Fiscalize", async (role) => {
    m.user.mockResolvedValue({ id: "actor", role, tenantId: "tenant", active: true });
    m.permissions.mockResolvedValue(permissions([...base, "sales.sale_invoice.fiscalize"]));
    await expect(gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([]) })).rejects.toThrow("reviewer");
  });
  it("staff reviewers send directly and return another user's approval to consume", async () => {
    m.permissions.mockResolvedValue(permissions([...base, "sales.sale_invoice.fiscalize", key]));
    m.approval.mockResolvedValue({ id: "approval", requestedBy: "other", status: "approved" });
    expect(await gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([]) })).toBe("approval");
    expect(m.approval.mock.calls[0][0].where.requestedBy).toBeUndefined();
  });
  it("uses fresh permissions instead of a stale reviewer snapshot", async () => {
    await expect(gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([...base, "sales.sale_invoice.fiscalize", key]) })).rejects.toThrow("reviewer");
  });
  it("permits only the requester's unchanged approved invoice", async () => {
    m.approval.mockResolvedValue({ id: "approval", status: "approved", decidedAt: "2026-11-02T00:00:00Z" });
    expect(await gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([]) })).toBe("approval");
    expect(m.approval.mock.calls[0][0].where).toMatchObject({ requestedBy: "actor", status: "approved" });
    m.approval.mockResolvedValue(null); // The document edit cancels its approval.
    await expect(gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([]) })).rejects.toThrow("reviewer");
  });
  it("keeps approval usable after a failed FBR attempt updates the document timestamp", async () => {
    m.approval.mockResolvedValue({ id: "approval", status: "approved", decidedAt: "2026-11-01T00:00:00Z" });
    m.doc.mockResolvedValue({ id: "invoice", fbrStatus: "failed", updatedAt: "2026-11-03T00:00:00Z" });
    expect(await gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([]) })).toBe("approval");
  });
  it("does not let an inactive user's old approval authorize sending", async () => {
    m.user.mockResolvedValue({ role: "staff", active: false });
    await expect(gateFiscalize({ userId: "actor", documentId: "invoice", permissions: permissions([]) })).rejects.toThrow("permission");
  });
  it("notifies the requester when the reviewer sends the invoice", async () => {
    const approval = { id: "approval", status: "approved", assignedTo: "actor", requestedBy: "requester", documentId: "invoice", tenantId: "tenant" };
    m.approval.mockResolvedValue(approval);
    m.consumed.mockResolvedValue([{ ...approval, status: "used" }]);
    await markApprovalUsed("approval", "actor");
    expect(m.consumed).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "used" }) }));
    expect(m.notify).toHaveBeenCalledWith(expect.objectContaining({ userIds: ["requester"] }));
  });
  it("closes an outstanding request when a reviewer sends directly", async () => {
    m.approval.mockResolvedValue({ id: "approval", status: "pending" });
    m.consumed.mockResolvedValue([]);
    await markApprovalUsed("approval", "actor");
    expect(m.consumed).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "cancelled" }) }));
  });
});
