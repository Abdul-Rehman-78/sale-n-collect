/**
 * One-time clone of public schema data from prod Supabase to dev.
 *
 * Usage (prod keys only needed for this run):
 *   SUPABASE_PROD_URL=... SUPABASE_PROD_ANON_KEY=... \
 *   node --env-file=.env.local scripts/clone-supabase-prod-to-dev.mjs
 *
 * Expects dev target in SUPABASE_URL / SUPABASE_ANON_KEY (or NEXT_PUBLIC_*).
 */

import { createClient } from "@supabase/supabase-js";

const prodUrl = process.env.SUPABASE_PROD_URL;
const prodKey = process.env.SUPABASE_PROD_ANON_KEY;
const devUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const devKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!prodUrl || !prodKey) {
  console.error("Missing SUPABASE_PROD_URL and SUPABASE_PROD_ANON_KEY");
  process.exit(1);
}
if (!devUrl || !devKey) {
  console.error("Missing dev SUPABASE_URL and anon/service key in .env.local");
  process.exit(1);
}

const prod = createClient(prodUrl, prodKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const dev = createClient(devUrl, devKey, {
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
  console.log("Cloning public data prod → dev…");
  for (const table of TABLES) {
    const rows = await fetchAll(prod, table);
    if (!rows.length) {
      console.log(`  ${table}: 0 rows (skip)`);
      continue;
    }
    await insertBatch(dev, table, rows);
    console.log(`  ${table}: ${rows.length} rows`);
  }
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
