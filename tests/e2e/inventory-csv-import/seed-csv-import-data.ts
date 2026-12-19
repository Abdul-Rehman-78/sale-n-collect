import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

export const TENANT_ID = "mia-arabia-df404b6e";
export const USER_EMAIL = "abdullah.mughal.9777@gmail.com";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.");
  }
  return createClient(url, key);
}

function detUuid(label: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`pw-csv-import-test:${TENANT_ID}:${label}`)
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function verifyUserAndTenant() {
  const sb = getSupabaseAdmin();
  const { data: user, error } = await sb
    .from("AppUser")
    .select("id,email,tenantId")
    .eq("email", USER_EMAIL)
    .single();
  if (error || !user || user.tenantId !== TENANT_ID) {
    throw new Error(`Safety check failed for ${USER_EMAIL}: ${JSON.stringify(user)} / ${error?.message}`);
  }
  return { sb, user };
}

export async function cleanupDynamicCsvImportItems() {
  const { sb } = await verifyUserAndTenant();
  const { data: rows, error } = await sb
    .from("Item")
    .select("id,name,sku")
    .eq("tenantId", TENANT_ID)
    .or("name.ilike.PW-CSV-E2E-%,sku.ilike.PW-CSV-E2E-%");
  if (error) throw error;
  if (rows && rows.length > 0) {
    const ids = rows.map((r) => r.id);
    const { error: delErr } = await sb.from("Item").delete().eq("tenantId", TENANT_ID).in("id", ids);
    if (delErr) throw delErr;
    console.log(`Cleaned up ${ids.length} dynamic PW-CSV-E2E-* items.`);
  }
}

export async function seedCsvImportFixtures() {
  const { sb } = await verifyUserAndTenant();
  await cleanupDynamicCsvImportItems();

  const { data: uoms, error: uomErr } = await sb
    .from("Uom")
    .select("id,code,name")
    .eq("tenantId", TENANT_ID)
    .order("id", { ascending: true });
  if (uomErr || !uoms?.length) throw new Error(`Missing UOM for ${TENANT_ID}: ${uomErr?.message}`);
  const uomId = uoms[0].id;

  const seedItems = [
    {
      id: detUuid("existing-sku"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-CSV-SEED-01",
      barcode: "",
      name: "PW-CSV-SEED Existing Hydraulic Pump",
      nameUr: "",
      hsCode: "8413.8100",
      uomId,
      taxRate: 18,
      saleRate: 4200,
      purchaseRate: 3500,
      reorderLevel: 5,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("existing-name-only"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-CSV-SEED-02",
      barcode: "",
      name: "PW-CSV-SEED Copper Gasket Set",
      nameUr: "",
      hsCode: "8484.1000",
      uomId,
      taxRate: 18,
      saleRate: 950,
      purchaseRate: 700,
      reorderLevel: 0,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
  ];

  const { error: upsertErr } = await sb.from("Item").upsert(seedItems, { onConflict: "id" });
  if (upsertErr) throw upsertErr;
  return { seedItems };
}

export async function removeSeedCsvImportFixtures() {
  const { sb } = await verifyUserAndTenant();
  await cleanupDynamicCsvImportItems();
  const seedIds = ["existing-sku", "existing-name-only"].map(detUuid);
  const { error } = await sb.from("Item").delete().eq("tenantId", TENANT_ID).in("id", seedIds);
  if (error) throw error;
  console.log("Removed seeded PW-CSV-SEED-* fixtures.");
}

if (require.main === module) {
  const cleanupOnly = process.argv.includes("--cleanup");
  (cleanupOnly ? removeSeedCsvImportFixtures() : seedCsvImportFixtures())
    .then(() => console.log("Done."))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
