import { notFound, redirect } from "next/navigation";
import { listMaster } from "@/lib/lookups";
import { MASTER_FORMS } from "@/lib/masters";
import { LaunchingSoonShell } from "@/components/launching-soon-banner";
import { isLaunchingSoonPath } from "@/lib/launching-soon";
import { MasterUpsertForm } from "@/components/maintain/master-upsert-form";
import { MasterCsvToolbar } from "@/components/maintain/master-csv-toolbar";
import { PartyWorkspace } from "@/components/maintain/party-workspace";
import type { PartyCollectionsSummary } from "@/components/maintain/party-workspace-shared";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/session";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { isPartyBillFieldsGranted } from "@/lib/party-bill-fields";
import { currentTenantId } from "@/lib/tenant-scope";

async function loadCustomerCollectionsSummary(): Promise<Record<string, PartyCollectionsSummary>> {
  const PAGE = 1000;
  const MAX_ROWS = 50_000;
  const map: Record<string, PartyCollectionsSummary> = {};
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const page = await db.receivable.findMany({
      select: "partyId,status,amountTotal,amountPaid",
      where: { deletedAt: null },
      orderBy: { id: "asc" },
      range: { from, to: from + PAGE - 1 },
    });
    for (const row of page) {
      const partyId = typeof row.partyId === "string" ? row.partyId.trim() : "";
      if (!partyId) continue;
      const total = Number(row.amountTotal) || 0;
      const paid = Number(row.amountPaid) || 0;
      const open = row.status !== "paid" && row.status !== "written_off";
      const remaining = open ? Math.max(0, total - paid) : 0;
      const current = map[partyId] ?? { openCount: 0, openOutstanding: 0, totalCount: 0, collectedTotal: 0 };
      current.totalCount += 1;
      current.collectedTotal = Math.round((current.collectedTotal + paid) * 100) / 100;
      if (open) {
        current.openCount += 1;
        current.openOutstanding = Math.round((current.openOutstanding + remaining) * 100) / 100;
      }
      map[partyId] = current;
    }
    if (page.length < PAGE) break;
  }
  return map;
}

export default async function MaintainPage({
  params,
  searchParams,
}: {
  params: Promise<{ entity: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ entity: routeEntity }, resolvedSearch] = await Promise.all([params, searchParams]);
  const initialActiveId =
    typeof resolvedSearch.id === "string" && resolvedSearch.id.trim() ? resolvedSearch.id.trim() : null;
  if (routeEntity === "customers") redirect("/maintain/clients");
  // The Clients page is the customers master; the URL says clients.
  const entity = routeEntity === "clients" ? "customers" : routeEntity;
  if (entity === "locations") redirect("/maintain/items?tab=locations");
  if (entity === "items") redirect("/maintain/items");
  if (entity === "financial-years") redirect("/settings/company?tab=accounting#financial-years");
  const form = MASTER_FORMS[entity];
  if (!form) notFound();
  const partyList = entity === "customers" || entity === "vendors";
  let rows: Record<string, unknown>[];
  let canCreateParty = false;
  let canEditParty = false;
  let canDeleteParty = false;
  let canViewCollections = false;
  let rentalBillEnabled = false;
  let utilityBillEnabled = false;
  let collectionsSummaryByParty: Record<string, PartyCollectionsSummary> | undefined;
  if (partyList) {
    const [sessionPerms, , rentalGranted, utilityGranted] = await Promise.all([
      requireSessionPermissions(),
      requireSession(),
      entity === "customers"
        ? currentTenantId().then((tenantId) => isPartyBillFieldsGranted(tenantId))
        : Promise.resolve(false),
      // The retired electricity bill no longer adds meter fields to customers.
      Promise.resolve(false),
    ]);
    rentalBillEnabled = rentalGranted;
    utilityBillEnabled = utilityGranted;
    canCreateParty = hasPermission(`maintain.${entity}.create` as PermissionKey, sessionPerms.permissions);
    canEditParty = hasPermission(`maintain.${entity}.update` as PermissionKey, sessionPerms.permissions);
    // Only admins can delete clients; staff keep view and edit access.
    canDeleteParty =
      hasPermission(`maintain.${entity}.delete` as PermissionKey, sessionPerms.permissions) &&
      (entity !== "customers" || sessionPerms.user.role !== "staff");
    canViewCollections =
      entity === "customers" && hasPermission("collections.receivables.view" as PermissionKey, sessionPerms.permissions);
    const [masterRows, collectionsSummary] = await Promise.all([
      listMaster(entity, { includeRentalFields: rentalBillEnabled, includeUtilityFields: utilityBillEnabled }),
      canViewCollections ? loadCustomerCollectionsSummary() : Promise.resolve(undefined),
    ]);
    rows = masterRows as Record<string, unknown>[];
    collectionsSummaryByParty = collectionsSummary;
  } else {
    rows = (await listMaster(entity)) as Record<string, unknown>[];
  }

  const content = (
    <>
      {partyList ? (
        <PartyWorkspace
          kind={entity === "customers" ? "customer" : "vendor"}
          label={entity === "customers" ? "Clients" : "Vendors"}
          fields={form.fields}
          rows={rows}
          canCreate={canCreateParty}
          canEdit={canEditParty}
          canDelete={canDeleteParty}
          initialActiveId={initialActiveId}
          collectionsSummaryByParty={collectionsSummaryByParty}
          canViewCollections={canViewCollections}
          rentalBillEnabled={rentalBillEnabled}
          utilityBillEnabled={utilityBillEnabled}
          csvActions={<MasterCsvToolbar key="csv-header" kind={entity === "customers" ? "customer" : "vendor"} />}
          csvActionsMobile={<MasterCsvToolbar key="csv-mobile" kind={entity === "customers" ? "customer" : "vendor"} />}
        />
      ) : (
        <>
          <MasterUpsertForm entity={entity} fields={form.fields} />
      <div className="erp-table-scroll rounded-xl border bg-white dark:bg-card">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              {form.fields.map((f) => (
                <th key={f.name} className="p-2 font-medium">
                  {f.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row.id)} className="border-t">
                {form.fields.map((f) => (
                  <td key={f.name} className="p-2">
                    {String(row[f.name] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      )}
    </>
  );

  if (isLaunchingSoonPath(`/maintain/${entity}`)) {
    return <LaunchingSoonShell>{content}</LaunchingSoonShell>;
  }

  return <div className="flex flex-col gap-6">{content}</div>;
}
