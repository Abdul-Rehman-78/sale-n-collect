import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import { getFiscalizeApprovalStats, listFiscalizeApprovals } from "@/actions/fiscalize-approvals";
import { FiscalizeApprovalsWorkspace } from "@/components/approvals/fiscalize-approvals-workspace";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function FiscalizeApprovalsListPage() {
  const { user, permissions } = await requireSessionPermissions();
  const [rows, stats] = await Promise.all([listFiscalizeApprovals(), getFiscalizeApprovalStats()]);

  return (
    <div className="flex flex-col gap-4">
      <FiscalizeApprovalsWorkspace userId={user.id} canApprove={canApproveSaleInvoices(permissions)} rows={rows} stats={stats} />
    </div>
  );
}
