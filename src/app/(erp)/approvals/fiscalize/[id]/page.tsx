import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { DEFAULT_AVATAR_STYLE } from "@/lib/avatar-styles";
import { canViewFiscalizeApproval } from "@/lib/fiscalize-approval";
import { loadFiscalizeThread } from "@/lib/fiscalize-thread-server";
import { getAvatarStylesForUsers } from "@/lib/user-profile";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import { FiscalizeApprovalDetailWorkspace } from "@/components/approvals/fiscalize-approval-detail-workspace";

export default async function FiscalizeApprovalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user, permissions } = await requireSessionPermissions();
  const tenantId = await requireTenantId("FiscalizeApproval");

  const row = await db.fiscalizeApproval.findFirst({ where: { id, tenantId } });
  if (!row || !canViewFiscalizeApproval(row, user.id, permissions)) notFound();

  const userIds = [...new Set([row.requestedBy, row.assignedTo, row.decidedBy].filter((value): value is string => Boolean(value)))];
  const [doc, users, avatarStyles] = await Promise.all([
    db.document.findFirst({ where: { id: row.documentId, tenantId } }),
    db.appUser.findMany({ where: { id: { in: userIds } }, select: "id,name,role" }),
    getAvatarStylesForUsers(userIds),
  ]);
  if (!doc) notFound();

  const requester = users.find((person) => person.id === row.requestedBy);
  const assignee = users.find((person) => person.id === row.assignedTo);
  const decider = users.find((person) => person.id === row.decidedBy);
  const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
  const thread = await loadFiscalizeThread(row);

  return (
    <FiscalizeApprovalDetailWorkspace
      currentUserId={user.id}
      canApprove={canApproveSaleInvoices(permissions)}
      row={row}
      document={{
        id: doc.id,
        number: doc.number,
        date: doc.date,
        poNo: doc.poNo,
        deliveryChallanNo: doc.deliveryChallanNo,
        grandTotal: doc.grandTotal,
        updatedAt: doc.updatedAt,
      }}
      partyName={party?.name ?? ""}
      requester={{ name: requester?.name ?? "A team member", role: requester?.role ?? "staff", avatarStyle: avatarStyles.get(row.requestedBy) ?? DEFAULT_AVATAR_STYLE }}
      assignee={{ name: assignee?.name ?? "a reviewer", role: assignee?.role ?? "admin", avatarStyle: avatarStyles.get(row.assignedTo) ?? DEFAULT_AVATAR_STYLE }}
      decider={decider ? { name: decider.name, avatarStyle: avatarStyles.get(decider.id) ?? DEFAULT_AVATAR_STYLE } : null}
      thread={thread}
    />
  );
}
