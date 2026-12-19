import { CollectionsBoardWorkspace } from "@/components/collections/collections-board-workspace";
import { listReceivables } from "@/actions/collections";
import { loadBoardPageSettings } from "@/lib/collections/board-page-settings";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { billingTodayIso } from "@/lib/collections/whatsapp-billing/billing-age";

export default async function CollectionsBoardPage() {
  const { user, permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/board", permissions);
  const [{ rows, hiddenPaidCount }, { layout, requireReasonOnBackward }] = await Promise.all([
    listReceivables({}, { includeSparklines: false, includeTotals: false, includeMeta: false, includeSentStatus: true, fresh: true, board: "recent", reason: "board" }),
    loadBoardPageSettings(),
  ]);

  return (
    <CollectionsBoardWorkspace
      initialRows={rows}
      initialHiddenPaid={hiddenPaidCount ?? 0}
      initialLayout={layout}
      canEditColumns={hasPermission("collections.manage" as PermissionKey, permissions) && user.role !== "staff"}
      today={billingTodayIso(new Date())}
      role={user.role}
      requireReasonOnBackward={requireReasonOnBackward}
      canGenerate={hasPermission("collections.invoice.generate" as PermissionKey, permissions)}
      canSend={hasPermission("collections.invoice.send" as PermissionKey, permissions)}
      canConfirmPayment={hasPermission("collections.payment.confirm" as PermissionKey, permissions)}
      canWriteoff={hasPermission("collections.writeoff" as PermissionKey, permissions)}
    />
  );
}
