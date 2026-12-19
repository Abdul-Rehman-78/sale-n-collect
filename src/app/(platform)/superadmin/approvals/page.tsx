import { ApprovalsTable } from "@/components/superadmin/approvals-table";
import { requireSuperadmin } from "@/lib/auth/session";
import { approvalMeta, listApprovalRequests } from "@/lib/platform-approvals";

export default async function SuperadminApprovalsPage() {
  await requireSuperadmin();
  const pending = (await listApprovalRequests()).filter((row) => row.status === "pending");
  const rows = pending.map((row) => {
    const meta = approvalMeta(row.type);
    return {
      id: row.id,
      title: meta.title,
      completedBy: meta.completedBy,
      note: row.note ?? "",
      companyName: row.companyName,
      initiatedBy: row.initiatedBy,
      initiatedByEmail: row.initiatedByEmail,
      initiatedAt: row.initiatedAt,
    };
  });

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <h1 className="sr-only">Pending approvals</h1>
      <ApprovalsTable rows={rows} />
    </div>
  );
}
