/**
 * Clone public schema data from dev Supabase to prod (destructive on prod).
 *
 * Truncate prod public tables via Supabase MCP/SQL before running.
 *
 * Usage:
 *   SUPABASE_PROD_URL=... SUPABASE_PROD_ANON_KEY=... \
 *   node --env-file=.env.local scripts/clone-supabase-dev-to-prod.mjs
 *
 * Dev source: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or anon) in .env.local.
 */

import { createClient } from "@supabase/supabase-js";

const devUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const devKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const prodUrl = process.env.SUPABASE_PROD_URL;
const prodKey =
  process.env.SUPABASE_PROD_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_PROD_ANON_KEY;

if (!devUrl || !devKey) {
  console.error("Missing dev SUPABASE_URL and key in .env.local");
  process.exit(1);
}
if (!prodUrl || !prodKey) {
  console.error("Missing SUPABASE_PROD_URL and SUPABASE_PROD_ANON_KEY (or service role)");
  process.exit(1);
}

const dev = createClient(devUrl, devKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const prod = createClient(prodUrl, prodKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Insert order: parents before children (public ERP tables). */
const TABLES = [
  "Company",
  "AppUser",
  "FinancialYear",
  "Region",
  "Account",
  "Party",
  "Bank",
  "Uom",
  "Location",
  "Item",
  "PosCounter",
  "Employee",
  "FinalSettlement",
  "Job",
  "ChargeTemplate",
  "MovementType",
  "PrintFormat",
  "FbrConfig",
  "FbrRefProvince",
  "FbrRefUom",
  "FbrRefHsCode",
  "FbrRefTransType",
  "FbrRefSroSchedule",
  "FbrRefSroItem",
  "FbrRefSaleTypeRate",
  "OrgPermissionPolicy",
  "UserPermissionAssignment",
  "UserInvitation",
  "AppLlmProviderSettings",
  "CompanyLlmProviderSettings",
  "PayrollRun",
  "StaffAdvance",
  "StaffLoan",
  "StaffOvertime",
  "AssetCategory",
  "Asset",
  "DepreciationRun",
  "AssetDisposal",
  "Bom",
  "Document",
  "DocumentLine",
  "DocumentEmailLog",
  "StockMove",
  "CashTxn",
  "JournalEntry",
  "JournalLine",
  "FbrSubmissionLog",
  "AuditEvent",
  "AppSetting",
  "PurchaseDocumentImport",
  "BomLine",
  "PayrollLine",
];

const BATCH = 200;

async function fetchAll(client, table) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await client
      .from(table)
      .select("*")
      .range(from, from + BATCH - 1);
    if (error) throw new Error(`${table} read: ${error.message}`);
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < BATCH) break;
    from += BATCH;
  }
  return rows;
}

async function insertBatch(client, table, rows) {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const { error } = await client.from(table).insert(chunk);
    if (error) throw new Error(`${table} insert: ${error.message}`);
  }
}

async function main() {
  console.log("Cloning public data dev → prod…");
  for (const table of TABLES) {
    const rows = await fetchAll(dev, table);
    if (!rows.length) {
      console.log(`  ${table}: 0 rows (skip)`);
      continue;
    }
    await insertBatch(prod, table, rows);
    console.log(`  ${table}: ${rows.length} rows`);
  }
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
