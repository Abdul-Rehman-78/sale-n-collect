import "server-only";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import { notify } from "@/lib/notifications";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { documentViewKey } from "@/lib/permissions/document-actions";
import { hasPermission } from "@/lib/permissions/require";
import type { ResolvedPermissions } from "@/lib/permissions/types";
import { userAccessMap, companyAllowsKey, type AccessRole } from "@/lib/permissions/user-access";
import { getOrgPolicyMap } from "@/lib/org-permission-store";
import { runUnscoped } from "@/lib/tenant-scope";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { getCachedPendingApprovalCount } from "@/lib/approval-count-cache";
import { resolvePermissions, type PermissionUser } from "@/lib/permissions/resolve";
import { canApproveSaleInvoices, APPROVE_FISCALIZE_KEY, INVOICE_REVIEW_PREREQUISITES } from "@/lib/permissions/invoice-approval-access";
export { APPROVE_FISCALIZE_KEY } from "@/lib/permissions/invoice-approval-access";

export const FISCALIZE_KEY = "sales.sale_invoice.fiscalize" as PermissionKey;

export const NOT_APPROVED_MESSAGE =
  "Ask a reviewer to approve this invoice before you send it to FBR.";

/** Statuses that still block a new request for the same invoice (matches the DB unique index). */
export const OPEN_APPROVAL_STATUSES = ["pending", "approved"] as const;

/**
 * Who may open an approval request: the person who asked, the admin it was assigned to, and
 * anyone who can already view sale invoices (admins by default).
 */
export function canViewFiscalizeApproval(
  row: { requestedBy: string; assignedTo: string },
  userId: string,
  permissions: ResolvedPermissions,
): boolean {
  if (row.requestedBy === userId || row.assignedTo === userId) return true;
  return hasPermission(documentViewKey("sale_invoice"), permissions);
}

/** Sensitive submission checks bypass the short-lived permission cache. */
export async function freshInvoicePermissions(userId: string): Promise<ResolvedPermissions> {
  const user = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!user || !user.active || !["admin", "staff"].includes(user.role)) {
    return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  }
  return resolvePermissions(user as PermissionUser);
}

/** Approve is the only company-user switch for direct submission. */
export async function userRequiresInvoiceApproval(userId: string): Promise<boolean> {
  return !canApproveSaleInvoices(await freshInvoicePermissions(userId));
}

export async function gateFiscalize(input: {
  userId: string;
  permissions: ResolvedPermissions;
  documentId: string;
}): Promise<string | null> {
  const permissions = input.permissions.isSuperadminBypass
    ? input.permissions : await freshInvoicePermissions(input.userId);
  if (!permissions.isSuperadminBypass && (!hasPermission(documentViewKey("sale_invoice"), permissions) ||
    !hasPermission("sales.sale_invoice.post" as PermissionKey, permissions))) {
    throw new Error("You do not have permission to send sale invoices.");
  }
  const direct = canApproveSaleInvoices(permissions);
  const approval = await db.fiscalizeApproval.findFirst({
    where: {
      documentId: input.documentId,
      ...(direct ? { status: { in: [...OPEN_APPROVAL_STATUSES] } } : { requestedBy: input.userId, status: "approved" }),
    },
  });
  if (direct) return approval?.id ?? null;
  if (!approval) throw new Error(NOT_APPROVED_MESSAGE);
  // Content edits cancel open approvals in the document mutation path. FBR status updates
  // also change updatedAt, so comparing timestamps here would incorrectly block a retry.
  return approval.id;
}

/**
 * Marks an approval consumed once FBR has accepted the invoice, and tells the admin who approved
 * it. Skips the notice when the admin is the one who sent it.
 */
export async function markApprovalUsed(approvalId: string | null, actorId: string | null): Promise<void> {
  if (!approvalId) return;
  const now = nowIso();
  const approval = await db.fiscalizeApproval.findFirst({ where: { id: approvalId } });
  if (!approval || !OPEN_APPROVAL_STATUSES.includes(approval.status as "pending" | "approved")) return;
  const consumed = await db.fiscalizeApproval.updateManyReturning({
    where: { id: approvalId, status: approval.status },
    data: {
      status: approval.status === "approved" ? "used" : "cancelled",
      ...(approval.status === "pending" ? { decisionNote: "Invoice sent directly to FBR by a reviewer." } : {}),
      updatedAt: now,
    },
  });
  const row = consumed[0];
  if (!row) return;
  const doc = await db.document.findFirst({ where: { id: row.documentId } });
  await notify({
    tenantId: row.tenantId,
    userIds: [...new Set([row.assignedTo, row.requestedBy])].filter((id) => id !== actorId),
    kind: "fiscalize_sent",
    title: `Sent to FBR: invoice ${doc?.number ?? ""}`.trim(),
    body: "The invoice was accepted by FBR.",
    href: `/approvals/fiscalize/${row.id}`,
  });
}

/**
 * Cancels open approval requests (pending or approved) for an invoice that changed or was
 * cancelled, so the changed invoice has to be reviewed again. Both sides are told in-app.
 * `actorId` is skipped in the notices, since they caused the change.
 */
export async function cancelOpenApprovals(
  documentId: string,
  reason: string,
  actorId: string | null,
): Promise<void> {
  const open = await db.fiscalizeApproval.findMany({
    where: { documentId, status: { in: [...OPEN_APPROVAL_STATUSES] } },
  });
  if (!open.length) return;
  const doc = await db.document.findFirst({ where: { id: documentId } });
  const number = doc?.number ?? "";
  for (const row of open) {
    const cancelled = await db.fiscalizeApproval.updateManyReturning({
      where: { id: row.id, status: { in: [...OPEN_APPROVAL_STATUSES] } },
      data: { status: "cancelled", decisionNote: reason, updatedAt: nowIso() },
    });
    if (!cancelled.length) continue;
    await notify({
      tenantId: row.tenantId,
      userIds: [row.assignedTo].filter((id) => id !== actorId),
      kind: "fiscalize_cancelled",
      title: `Request cancelled: invoice ${number}`.trim(),
      body: reason,
      href: `/approvals/fiscalize/${row.id}`,
    });
    await notify({
      tenantId: row.tenantId,
      userIds: [row.requestedBy].filter((id) => id !== actorId),
      kind: "fiscalize_cancelled",
      title: `Request cancelled: invoice ${number}`.trim(),
      body: `${reason} Ask for approval again once the invoice is ready.`,
      href: `/docs/sale_invoice/${number}`,
    });
  }
}

/** Active company users with effective reviewer access, loaded without cached grants. */
export async function approverUserIds(tenantId: string): Promise<string[]> {
  return runUnscoped(async () => {
    const [orgPolicies, admins] = await Promise.all([
      getOrgPolicyMap(tenantId),
      db.appUser.findMany({ where: { tenantId, role: { in: ["admin", "staff"] }, active: true } }),
    ]);
    if (!companyAllowsKey(APPROVE_FISCALIZE_KEY, orgPolicies)) return [];
    // Paginate: PostgREST may cap responses at 1,000 rows. Missing a denied
    // assignment must never turn into an implicit permission grant.
    const assignments = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const page = await db.userPermissionAssignment.findMany({
        where: { tenantId, permissionKey: { in: [APPROVE_FISCALIZE_KEY, ...INVOICE_REVIEW_PREREQUISITES] } },
        orderBy: { id: "asc" },
        range: { from: offset, to: offset + pageSize - 1 },
      });
      assignments.push(...page);
      if (page.length < pageSize) break;
    }
    const ids: string[] = [];
    for (const admin of admins) {
      const rows = assignments.filter((row) => row.userId === admin.id);
      const access = userAccessMap(admin.role as AccessRole, rows);
      if (access[APPROVE_FISCALIZE_KEY] && INVOICE_REVIEW_PREREQUISITES.every((key) => access[key] && companyAllowsKey(key, orgPolicies))) ids.push(admin.id);
    }
    return ids;
  });
}

/** Notification kinds written when an admin approves or rejects a request this user raised. */
export const FISCALIZE_DECISION_NOTIFICATION_KINDS = ["fiscalize_approved", "fiscalize_rejected"] as const;

/**
 * Sidebar badge on Approvals for this user: pending requests waiting on them to decide, plus
 * unread approve/reject decisions on requests they raised (the requester's side of a review).
 */
export async function countPendingFiscalizeApprovalsForUser(tenantId: string, userId: string): Promise<number> {
  // The sidebar badge reads this on every navigation, so it is reused for 5 s. notify() and the notification
  // read actions clear it (see approval-count-cache.ts).
  return getCachedPendingApprovalCount(tenantId, userId, () => countPendingFiscalizeApprovalsUncached(tenantId, userId));
}

let approvalCountRpcMissingUntil = 0;

async function countPendingFiscalizeApprovalsUncached(tenantId: string, userId: string): Promise<number> {
  // One round trip through count_pending_fiscalize_approvals; the two counts below remain the fallback while
  // that migration is not applied.
  if (Date.now() >= approvalCountRpcMissingUntil) {
    try {
      const rpc = await getSupabaseServiceRole().rpc("count_pending_fiscalize_approvals", { p_tenant: tenantId, p_user: userId });
      if (!rpc.error && typeof rpc.data === "number") return rpc.data;
      if (rpc.error && /does not exist|schema cache/i.test(rpc.error.message ?? "")) {
        approvalCountRpcMissingUntil = Date.now() + 10 * 60_000;
      }
    } catch {
      // No service-role configuration (or a transport error): use the two counts below.
    }
  }
  return runUnscoped(async () => {
    const [waitingOnUser, unreadDecisions] = await Promise.all([
      db.fiscalizeApproval.count({ where: { tenantId, assignedTo: userId, status: "pending" } }),
      db.notification.count({
        where: { tenantId, userId, readAt: null, kind: { in: [...FISCALIZE_DECISION_NOTIFICATION_KINDS] } },
      }),
    ]);
    return waitingOnUser + unreadDecisions;
  });
}
