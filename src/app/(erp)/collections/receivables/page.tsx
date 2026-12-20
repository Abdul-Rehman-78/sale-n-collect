import { meterCpu } from "@/lib/cpu-meter";
import { ReceivablesWorkspace } from "@/components/collections/receivables-workspace";
import { loadReceivableSettingsForEntry } from "@/actions/collection-receivable-settings";
import { listCollectionParents } from "@/actions/collection-parents";
import { getReceivableDetail, listReceivables } from "@/actions/collections";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { resolveReceivableListView } from "@/lib/collections/receivable-filters";
import { receivablePageMode } from "@/lib/collections/receivable-open";
import { buildReceivableSparkSeries } from "@/lib/collections/receivable-spark";
import { businessDateIso } from "@/lib/collections/status";
import { resolveTemplateGrants } from "@/lib/templates/service";
import { RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { PLATFORM_TENANT, currentTenantId } from "@/lib/tenant-scope";

type ReceivablesSearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CollectionsReceivablesPage({ searchParams }: { searchParams: ReceivablesSearchParams }) {
  return meterCpu("page:collections-receivables", () => renderReceivablesPage(searchParams));
}

async function renderReceivablesPage(searchParams: ReceivablesSearchParams) {
  const { user, permissions } = await meterCpu("receivables-page:session", () => requireSessionPermissions());
  assertViewPermissionOrRedirect("/collections/receivables", permissions);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value);
  }
  const { filter, receivableId } = resolveReceivableListView(params);
  const access = {
    role: user.role,
    canManage: hasPermission("collections.manage" as PermissionKey, permissions),
    canDelete: hasPermission("collections.delete" as PermissionKey, permissions),
    canWriteoff: hasPermission("collections.writeoff" as PermissionKey, permissions),
    canGenerate: hasPermission("collections.invoice.generate" as PermissionKey, permissions),
    canSend: hasPermission("collections.invoice.send" as PermissionKey, permissions),
    canRemind: hasPermission("collections.whatsapp.send" as PermissionKey, permissions),
    canConfirmPayment: hasPermission("collections.payment.confirm" as PermissionKey, permissions),
    canRecurring:
      hasPermission("collections.manage" as PermissionKey, permissions) &&
      hasPermission("collections.recurring.manage" as PermissionKey, permissions),
    canViewClients: hasPermission("maintain.customers.view" as PermissionKey, permissions),
  };

  // One receivable (Open receivable) paints that dialog first. The ledger follows.
  const dialogMode = receivablePageMode(receivableId) === "dialog" && Boolean(receivableId);
  // The ledger query does not depend on parents or settings, so all three run together. The list is read fresh so the
  // page never shows another instance's stale result cache.
  // The bill grants do not depend on the other reads either, so they join the same batch.
  const [parentRows, receivableSettings, initial, billColumns] = await Promise.all([
    listCollectionParents(),
    loadReceivableSettingsForEntry(),
    dialogMode ? Promise.resolve(null) : listReceivables(filter, { sort: resolveReceivableListView(params).sort, fresh: true, reason: "page" }),
    loadBillColumns(),
  ]);
  const parents = parentRows.map((parent) => ({ id: parent.id, name: parent.name }));

  if (dialogMode && receivableId) {
    const detail = await getReceivableDetail(receivableId);
    return (
      <ReceivablesWorkspace
        key={`${JSON.stringify(filter)}:${receivableId}`}
        parents={parents}
        receivableSettings={receivableSettings}
        initialFilter={filter}
        initialRows={[]}
        initialTotals={{ count: 0, total: 0, outstanding: 0, collected: 0 }}
        initialSparklines={buildReceivableSparkSeries([], [], [], businessDateIso())}
        initialSearchAssist={null}
        initialDetail={detail}
        detailReadyId={receivableId}
        deferList
        {...access}
        {...billColumns}
      />
    );
  }

  if (!initial) throw new Error("Receivables list did not load");
  return (
    <ReceivablesWorkspace
      key={JSON.stringify(filter)}
      parents={parents}
        receivableSettings={receivableSettings}
      initialFilter={filter}
      initialRows={initial.rows}
      initialTotals={initial.totals}
      initialSparklines={initial.sparklines}
      initialSearchAssist={initial.searchAssist}
      {...access}
      {...billColumns}
    />
  );
}

/** Bill columns on the list appear only for bills the company has been granted (two reads for all three). */
function loadBillColumns() {
  return meterCpu("receivables-page:template-grants", async () => {
    const tenantId = await currentTenantId();
    if (!tenantId || tenantId === PLATFORM_TENANT) {
      return { standardGranted: false, billGranted: false, rentalGranted: false, backupGranted: false };
    }
    const grants = await resolveTemplateGrants(tenantId, [
      STANDARD_INVOICE_TEMPLATE_ID,
      RENTAL_BILL_TEMPLATE_ID,
    ]);
    return {
      standardGranted: Boolean(grants[STANDARD_INVOICE_TEMPLATE_ID]),
      // The retired electricity bill gets no column. Its saved receivables still appear in the list.
      billGranted: false,
      rentalGranted: Boolean(grants[RENTAL_BILL_TEMPLATE_ID]),
      // The backup generation bill is no longer an invoice template, so it gets no column.
      backupGranted: false,
    };
  });
}
