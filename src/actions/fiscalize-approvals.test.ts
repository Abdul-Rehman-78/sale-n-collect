import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  after: vi.fn(), revalidate: vi.fn(), session: vi.fn(), tenant: vi.fn(), approvers: vi.fn(),
  approvalFind: vi.fn(), approvalList: vi.fn(), approvalCreate: vi.fn(), approvalUpdate: vi.fn(),
  approvalUpdateReturning: vi.fn(), approvalCount: vi.fn(), docFind: vi.fn(), userFind: vi.fn(),
  audit: vi.fn(), notify: vi.fn(), profile: vi.fn(), company: vi.fn(), requestWhatsApp: vi.fn(), decisionWhatsApp: vi.fn(),
  auditFind: vi.fn(), auditCreate: vi.fn(),
}));
vi.mock("next/server", () => ({ after: m.after }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/lib/db", () => ({ db: {
  fiscalizeApproval: { findFirst: m.approvalFind, findMany: m.approvalList, create: m.approvalCreate, updateMany: m.approvalUpdate, updateManyReturning: m.approvalUpdateReturning, count: m.approvalCount },
  document: { findFirst: m.docFind }, appUser: { findFirst: m.userFind },
  auditEvent: { findMany: m.auditFind, create: m.auditCreate },
} }));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: m.company }));
vi.mock("@/lib/fbr", () => ({ fiscalizeInvoice: vi.fn() }));
vi.mock("@/lib/fiscalize-approval", () => ({ approverUserIds: m.approvers, FISCALIZE_KEY: "fiscalize", markApprovalUsed: vi.fn(), freshInvoicePermissions: vi.fn().mockResolvedValue({ keys: new Set(), isSuperadminBypass: false }) }));
vi.mock("@/lib/posting", () => ({ audit: m.audit }));
vi.mock("@/lib/notifications", () => ({ notify: m.notify }));
vi.mock("@/lib/permissions/document-actions", () => ({ documentActionKey: () => "post" }));
vi.mock("@/lib/permissions/session-guard", () => ({ guardPermission: vi.fn(), requireSessionPermissions: m.session }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: m.tenant, runUnscoped: (fn: () => unknown) => fn() }));
vi.mock("@/lib/user-profile", () => ({ getUserProfile: m.profile, getAvatarStylesForUsers: vi.fn() }));
vi.mock("@/lib/whatsapp/client", () => ({ sendFiscalizeReviewRequestedWhatsApp: m.requestWhatsApp, sendFiscalizeReviewDecidedWhatsApp: m.decisionWhatsApp }));

import { decideFiscalizeApproval, getFiscalizeApprovalStats, getInvoiceFiscalizeApproval, requestFiscalizeApproval } from "@/actions/fiscalize-approvals";

const row = { id: "approval", tenantId: "tenant", documentId: "invoice", requestedBy: "staff", assignedTo: "admin", status: "pending", note: "", decisionNote: "", createdAt: "2026-11-01T00:00:00Z" };

beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue({ user: { id: "admin", name: "Admin" }, permissions: {} });
  m.tenant.mockResolvedValue("tenant");
  m.approvers.mockResolvedValue(["admin"]);
  m.approvalFind.mockResolvedValue(row);
  m.docFind.mockResolvedValue({ id: "invoice", number: "SI-1", type: "sale_invoice", status: "posted", cancelled: false, fbrStatus: "draft" });
  m.approvalUpdateReturning.mockResolvedValue([row]);
  m.audit.mockResolvedValue(undefined);
  m.notify.mockResolvedValue(undefined);
  m.profile.mockResolvedValue({ phone: "+923001234567" });
  m.company.mockResolvedValue({ name: "Company" });
  m.auditFind.mockResolvedValue([]);
  m.auditCreate.mockResolvedValue(undefined);
});

describe("fiscalize approvals", () => {
  it("does not create a review request while FBR submission is in progress", async () => {
    m.session.mockResolvedValue({ user: { id: "staff", name: "Staff" }, permissions: {} });
    m.approvalFind.mockResolvedValue(null);
    m.approvalList.mockResolvedValue([]);
    m.docFind.mockResolvedValue({ type: "sale_invoice", status: "posted", fbrStatus: "pending" });
    expect(await requestFiscalizeApproval("invoice", "admin")).toMatchObject({ ok: false, message: expect.stringContaining("being sent") });
    expect(m.approvalCreate).not.toHaveBeenCalled();
  });

  it("lets an assigned staff reviewer decide and denies a reviewer whose toggle was revoked", async () => {
    m.session.mockResolvedValue({ user: { id: "staff-reviewer", role: "staff", name: "Reviewer" }, permissions: {} });
    m.approvers.mockResolvedValue(["staff-reviewer"]);
    m.approvalFind.mockResolvedValue({ ...row, assignedTo: "staff-reviewer" });
    expect(await decideFiscalizeApproval("approval", "approve")).toMatchObject({ ok: true });
    m.approvalUpdateReturning.mockClear();
    m.approvers.mockResolvedValue([]);
    expect(await decideFiscalizeApproval("approval", "approve")).toMatchObject({ ok: false });
    expect(m.approvalUpdateReturning).not.toHaveBeenCalled();
  });

  it("confirms a decision before WhatsApp runs, and records a sent marker only on delivery", async () => {
    m.decisionWhatsApp.mockResolvedValue({ status: "sent" });
    expect(await decideFiscalizeApproval("approval", "approve")).toEqual({ ok: true, id: "approval" });
    expect(m.decisionWhatsApp).not.toHaveBeenCalled();
    expect(m.approvalUpdateReturning).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "approval", assignedTo: "admin", status: "pending" }) }));
    await m.after.mock.calls[0][0]();
    expect(m.approvalUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant", decisionWhatsappSentAt: null }) }));
  });

  it("does not mark a skipped notification as sent", async () => {
    m.decisionWhatsApp.mockResolvedValue({ status: "skipped" });
    await decideFiscalizeApproval("approval", "reject", "Check quantity");
    await m.after.mock.calls[0][0]();
    expect(m.approvalUpdate).not.toHaveBeenCalled();
  });

  it("keeps a saved decision successful when the audit or WhatsApp sender fails", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnLog = vi.spyOn(console, "warn").mockImplementation(() => {});
    m.audit.mockRejectedValue(new Error("audit unavailable"));
    m.decisionWhatsApp.mockRejectedValue(new Error("WhatsApp unavailable"));
    expect(await decideFiscalizeApproval("approval", "approve")).toEqual({ ok: true, id: "approval" });
    await m.after.mock.calls[0][0]();
    expect(m.approvalUpdate).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalled();
    expect(warnLog).toHaveBeenCalled();
    errorLog.mockRestore();
    warnLog.mockRestore();
  });

  it("rejects an unauthorized or already-decided request without notifications", async () => {
    m.approvalFind.mockResolvedValueOnce({ ...row, assignedTo: "another-admin" });
    expect(await decideFiscalizeApproval("approval", "approve")).toMatchObject({ ok: false });
    m.approvalFind.mockResolvedValueOnce(row);
    m.approvalUpdateReturning.mockResolvedValueOnce([]);
    expect(await decideFiscalizeApproval("approval", "approve")).toMatchObject({ ok: false });
    expect(m.after).not.toHaveBeenCalled();
    expect(m.notify).not.toHaveBeenCalled();
  });

  it("schedules request delivery after saving and keeps skipped delivery unmarked", async () => {
    m.session.mockResolvedValue({ user: { id: "staff", name: "Staff" }, permissions: {} });
    m.approvalFind.mockResolvedValue(null);
    m.approvalList.mockResolvedValue([]);
    m.requestWhatsApp.mockResolvedValue({ status: "skipped" });
    expect(await requestFiscalizeApproval("invoice", "admin")).toMatchObject({ ok: true });
    expect(m.requestWhatsApp).not.toHaveBeenCalled();
    await m.after.mock.calls[0][0]();
    expect(m.approvalUpdate).not.toHaveBeenCalled();
  });

  it("blocks a new request after a rejection until the invoice has been edited", async () => {
    m.session.mockResolvedValue({ user: { id: "staff", name: "Staff" }, permissions: {} });
    m.approvalFind.mockResolvedValue(null);
    m.approvalList.mockResolvedValue([{ ...row, status: "rejected", decidedAt: "2026-11-02T10:00:00Z" }]);
    m.docFind.mockResolvedValue({ id: "invoice", number: "SI-1", type: "sale_invoice", status: "posted", cancelled: false, fbrStatus: "draft", updatedAt: "2026-11-02T09:00:00Z" });
    expect(await requestFiscalizeApproval("invoice", "admin")).toMatchObject({ ok: false, message: expect.stringContaining("Update the invoice") });
    expect(m.approvalCreate).not.toHaveBeenCalled();

    m.docFind.mockResolvedValue({ id: "invoice", number: "SI-1", type: "sale_invoice", status: "posted", cancelled: false, fbrStatus: "draft", updatedAt: "2026-11-02T11:00:00Z" });
    expect(await requestFiscalizeApproval("invoice", "admin", "fixed qty")).toEqual({ ok: true, id: "approval" });
    expect(m.approvalCreate).not.toHaveBeenCalled();
    expect(m.approvalUpdateReturning).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "approval", tenantId: "tenant", status: "rejected" },
      data: expect.objectContaining({ status: "pending", assignedTo: "admin", note: "fixed qty", decidedAt: null, decidedBy: null, decisionNote: "", requestWhatsappSentAt: null, decisionWhatsappSentAt: null }),
    }));
  });

  it("copies a legacy rejection into the audit trail before reopening it", async () => {
    m.session.mockResolvedValue({ user: { id: "staff", name: "Staff" }, permissions: {} });
    m.approvalFind.mockResolvedValue(null);
    m.approvalList.mockResolvedValue([{ ...row, status: "rejected", note: "Please check qty", decisionNote: "update qty", createdAt: "2026-11-01T09:00:00Z", decidedAt: "2026-11-01T09:30:00Z", decidedBy: "admin" }]);
    m.docFind.mockResolvedValue({ id: "invoice", number: "SI-1", type: "sale_invoice", status: "posted", cancelled: false, fbrStatus: "draft", updatedAt: "2026-11-02T11:00:00Z" });
    expect(await requestFiscalizeApproval("invoice", "admin", "fixed")).toEqual({ ok: true, id: "approval" });
    expect(m.auditCreate).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({ action: "requested", entityId: "approval", createdAt: "2026-11-01T09:00:00Z" }) });
    expect(m.auditCreate).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({ action: "rejected", entityId: "approval", createdAt: "2026-11-01T09:30:00Z" }) });
    expect(m.audit).toHaveBeenCalledWith("fiscalize_approval", "approval", "resubmitted", expect.objectContaining({ note: "fixed", actorId: "staff" }));
  });

  it("does not create a second card when the reopened request was already changed by someone else", async () => {
    m.session.mockResolvedValue({ user: { id: "staff", name: "Staff" }, permissions: {} });
    m.approvalFind.mockResolvedValue(null);
    m.approvalList.mockResolvedValue([{ ...row, status: "rejected", decidedAt: "2026-11-02T10:00:00Z" }]);
    m.docFind.mockResolvedValue({ id: "invoice", number: "SI-1", type: "sale_invoice", status: "posted", cancelled: false, fbrStatus: "draft", updatedAt: "2026-11-02T11:00:00Z" });
    m.approvalUpdateReturning.mockResolvedValueOnce([]);
    expect(await requestFiscalizeApproval("invoice", "admin")).toMatchObject({ ok: false });
    expect(m.approvalCreate).not.toHaveBeenCalled();
  });

  it("tells the requester whether the invoice changed since it was rejected", async () => {
    const rejected = { ...row, requestedBy: "admin", status: "rejected", decidedAt: "2026-11-02T10:00:00Z" };
    m.userFind.mockResolvedValue({ name: "Staff" });
    m.approvalList.mockResolvedValueOnce([rejected]).mockResolvedValueOnce([]);
    m.docFind.mockResolvedValue({ id: "invoice", updatedAt: "2026-11-02T09:00:00Z" });
    expect(await getInvoiceFiscalizeApproval("invoice")).toMatchObject({ invoiceUpdatedSinceDecision: false });
    m.approvalList.mockResolvedValueOnce([rejected]).mockResolvedValueOnce([]);
    m.docFind.mockResolvedValue({ id: "invoice", updatedAt: "2026-11-02T12:00:00Z" });
    expect(await getInvoiceFiscalizeApproval("invoice")).toMatchObject({ invoiceUpdatedSinceDecision: true });
  });

  it("looks up only this invoice's visible requests and chooses the newest", async () => {
    m.approvalList.mockResolvedValueOnce([{ ...row, requestedBy: "admin", createdAt: "2026-01-01" }]).mockResolvedValueOnce([row]);
    m.userFind.mockResolvedValue({ name: "Staff" });
    expect(await getInvoiceFiscalizeApproval("invoice")).toMatchObject({ id: "approval", requesterName: "Staff" });
    expect(m.approvalList).toHaveBeenCalledTimes(2);
    for (const [args] of m.approvalList.mock.calls) expect(args.where).toMatchObject({ tenantId: "tenant", documentId: "invoice" });
  });

  it("uses exact database counts, including totals above the list limit", async () => {
    m.approvalCount.mockResolvedValueOnce(123).mockResolvedValueOnce(101).mockResolvedValueOnce(8).mockResolvedValueOnce(3);
    expect(await getFiscalizeApprovalStats()).toEqual({ waitingOnYou: 123, yourRequestsOpen: 101, approved30: 8, rejected30: 3 });
    expect(m.approvalList).not.toHaveBeenCalled();
  });
});
