import { catalogItemRecordFromRow, dedupeCatalogItems } from "@/lib/catalog-item-utils";
import { partyRecordFromRow } from "@/lib/party-record";
import { dedupeParties, filterPartiesForDocumentEditor } from "@/lib/party-utils";
import { db } from "@/lib/db";
import { getFbrConfig } from "@/lib/fbr-config";
import { canUseFbrSandboxTesting } from "@/lib/fbr-sandbox-access";
import { loadResolvedPermissionsForSession } from "@/lib/permissions/load-session-permissions";
import { requireTenantId } from "@/lib/tenant-scope";

import type { Party } from "@/types/database";

const PARTY_MASTER_SELECT =
  "id,kind,name,nameUr,contactName,ntn,cnic,strn,registrationType,province,phone,email,additionalEmails,ccEmails,address";
const PARTY_MASTER_RENTAL_SELECT = `${PARTY_MASTER_SELECT},houseNo,monthlyRent`;

const PARTY_PAGE_SIZE = 1000;
const MAX_PARTY_SCAN_ROWS = 50_000;

/** Reads every party row for the active tenant in 1,000-row pages so PostgREST caps never truncate. */
export async function listAllTenantParties(opts?: {
  kind?: "customer" | "vendor";
  select?: string;
}): Promise<Party[]> {
  const out: Party[] = [];
  const seen = new Set<string>();
  const where = opts?.kind ? { kind: opts.kind } : undefined;
  for (let from = 0; from < MAX_PARTY_SCAN_ROWS; from += PARTY_PAGE_SIZE) {
    const page = await db.party.findMany({
      ...(where ? { where } : {}),
      ...(opts?.select ? { select: opts.select } : {}),
      orderBy: { id: "asc" },
      range: { from, to: from + PARTY_PAGE_SIZE - 1 },
    });
    let fresh = 0;
    for (const row of page) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
      fresh += 1;
    }
    if (fresh === 0 || page.length < PARTY_PAGE_SIZE) break;
  }
  return out;
}

async function includeSandboxCustomersForSession() {
  const [permissions, config] = await Promise.all([loadResolvedPermissionsForSession(), getFbrConfig()]);
  if (!permissions) return false;
  return canUseFbrSandboxTesting(permissions, config);
}

export async function listMaster(
  entity: string,
  opts?: { includeRentalFields?: boolean; includeUtilityFields?: boolean },
) {
  switch (entity) {
    case "customers": {
      const base = opts?.includeRentalFields ? PARTY_MASTER_RENTAL_SELECT : PARTY_MASTER_SELECT;
      // Meter no. is shown as an optional client column, so it is always loaded.
      const select = `${base},meterNo`;
      const [rows, includeSandbox] = await Promise.all([
        listAllTenantParties({ kind: "customer", select }),
        includeSandboxCustomersForSession(),
      ]);
      return dedupeParties(filterPartiesForDocumentEditor(rows, includeSandbox));
    }
    case "vendors":
      return dedupeParties(
        await listAllTenantParties({ kind: "vendor", select: PARTY_MASTER_SELECT }),
      );
    case "items":
      return dedupeCatalogItems(await db.item.findMany());
    case "uoms":
      return db.uom.findMany();
    case "locations":
      return db.location.findMany();
    case "employees":
      return db.employee.findMany();
    case "regions":
      return db.region.findMany();
    case "jobs":
      return db.job.findMany();
    case "users":
      return db.appUser.findMany({ where: { tenantId: await requireTenantId("AppUser") } });
    case "financial-years":
      return db.financialYear.findMany();
    case "charge-templates":
      return db.chargeTemplate.findMany();
    case "print-formats":
      return db.printFormat.findMany();
    case "movement-types":
      return db.movementType.findMany();
    case "asset-categories":
      return db.assetCategory.findMany();
    case "boms":
      return db.bom.findMany();
    default:
      return [];
  }
}

const EDITOR_ITEM_SELECT =
  "id,name,nameUr,sku,barcode,hsCode,taxRate,saleRate,purchaseRate,qtyPricingEnabled,qtyPricingQty,qtyPricingRate";

export async function lookups() {
  const [rawItems, parties, locations] = await Promise.all([
    db.item.findMany({ select: EDITOR_ITEM_SELECT }),
    listAllTenantParties({
      select:
        "id,name,nameUr,contactName,kind,ntn,strn,phone,email,address,registrationType,cnic,province,tariffCategory,houseNo,monthlyRent",
    }),
    db.location.findMany({ select: "id,name" }),
  ]);
  const items = dedupeCatalogItems(rawItems).map((row) => catalogItemRecordFromRow(row));
  const partyRows = parties.map(partyRecordFromRow);
  const customers = dedupeParties(partyRows.filter((p) => p.kind === "customer"));
  const vendors = dedupeParties(partyRows.filter((p) => p.kind === "vendor"));
  // Full party rows (including duplicate identities) so document partyId always resolves after post/FBR.
  return { items, customers, vendors, locations, parties: partyRows };
}

/** Document editors: omit FBR sandbox fixture customers for company admin/staff (production-only). */
export async function documentEditorLookups(opts?: { alwaysIncludePartyIds?: string[]; skipParties?: boolean }) {
  if (opts?.skipParties) {
    // Editors with a server-searched party picker (`remoteSearch`) never read the full party list, so it is not loaded.
    const [rawItems, locations] = await Promise.all([
      db.item.findMany({ select: EDITOR_ITEM_SELECT }),
      db.location.findMany({ select: "id,name" }),
    ]);
    const empty: ReturnType<typeof partyRecordFromRow>[] = [];
    return {
      items: dedupeCatalogItems(rawItems).map((row) => catalogItemRecordFromRow(row)),
      customers: empty,
      vendors: empty,
      locations,
      parties: empty,
    };
  }
  const base = await lookups();
  const includeSandbox = await includeSandboxCustomersForSession();
  const parties = filterPartiesForDocumentEditor(
    base.parties,
    includeSandbox,
    opts?.alwaysIncludePartyIds,
  );
  const customers = dedupeParties(parties.filter((p) => p.kind === "customer"));
  const vendors = dedupeParties(parties.filter((p) => p.kind === "vendor"));
  return { ...base, parties, customers, vendors };
}

const EDITOR_PARTY_SEARCH_LIMIT = 40;
const EDITOR_PARTY_SEARCH_COLUMNS = ["name", "nameUr", "ntn", "cnic", "phone", "email"];

/**
 * Party search for document editors. Runs on each keystroke (debounced), so it stays small:
 * a limited, indexed-by-tenant query instead of the full party list.
 */
export async function searchEditorParties(kind: "customer" | "vendor", query: string) {
  const term = query.trim();
  const rows = await db.party.findMany({
    where: { kind },
    ...(term ? { search: { columns: EDITOR_PARTY_SEARCH_COLUMNS, term } } : {}),
    orderBy: { name: "asc" },
    take: EDITOR_PARTY_SEARCH_LIMIT,
  });
  const includeSandbox = await includeSandboxCustomersForSession();
  return dedupeParties(filterPartiesForDocumentEditor(rows.map(partyRecordFromRow), includeSandbox));
}
