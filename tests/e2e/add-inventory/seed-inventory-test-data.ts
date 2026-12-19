import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_EMAIL = "abdullah.mughal.9777@gmail.com";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-inv-test:${TENANT_ID}:${label}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function verifyUserAndTenant() {
  const { data: user, error: userErr } = await sb
    .from("AppUser")
    .select("id,email,tenantId")
    .eq("email", USER_EMAIL)
    .single();
  if (userErr || !user || user.tenantId !== TENANT_ID) {
    throw new Error(`Safety check failed for ${USER_EMAIL}: ${JSON.stringify(user)} / ${userErr?.message}`);
  }
  return user;
}

async function cleanupDynamicTestItems() {
  // Only delete dynamic items created by Playwright runs (prefix PW-E2E-ADD-)
  const { data: rows, error } = await sb
    .from("Item")
    .select("id,name")
    .eq("tenantId", TENANT_ID)
    .ilike("name", "PW-E2E-ADD-%");
  if (error) throw error;
  if (rows && rows.length > 0) {
    const ids = rows.map((r) => r.id);
    const { error: delErr } = await sb
      .from("Item")
      .delete()
      .eq("tenantId", TENANT_ID)
      .in("id", ids);
    if (delErr) throw delErr;
    console.log(`Cleaned up ${ids.length} dynamic PW-E2E-ADD-* items.`);
  }
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");
  await verifyUserAndTenant();
  await cleanupDynamicTestItems();

  if (cleanupOnly) {
    const seedIds = [
      "svc-01",
      "svc-02",
      "zero-stock",
      "frac-stock",
      "long-xss",
      "edit-target",
    ].map(detUuid);
    const { error } = await sb
      .from("Item")
      .delete()
      .eq("tenantId", TENANT_ID)
      .in("id", seedIds);
    if (error) throw error;
    console.log("Removed seeded PW-INV-* edge-case items.");
    return;
  }

  const [{ data: uoms, error: uomErr }, { data: locs, error: locErr }] = await Promise.all([
    sb.from("Uom").select("id,code,name").eq("tenantId", TENANT_ID).order("id", { ascending: true }),
    sb.from("Location").select("id,name").eq("tenantId", TENANT_ID).order("id", { ascending: true }),
  ]);
  if (uomErr || !uoms?.length) throw new Error(`Missing UOM for ${TENANT_ID}: ${uomErr?.message}`);
  if (locErr) throw new Error(`Failed loading locations: ${locErr.message}`);

  const uomId = uoms[0].id;
  const locationId = locs?.[0]?.id ?? null;

  const seedItems = [
    {
      id: detUuid("svc-01"),
      tenantId: TENANT_ID,
      itemType: "service",
      sku: "PW-SVC-001",
      barcode: "PW-BC-SVC-01",
      name: "PW-INV-SVC Installation & Calibration Service",
      nameUr: "",
      hsCode: "9983.1100",
      uomId,
      taxRate: 16,
      saleRate: 15000,
      purchaseRate: 0,
      reorderLevel: 0,
      locationId,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("svc-02"),
      tenantId: TENANT_ID,
      itemType: "service",
      sku: "PW-SVC-002",
      barcode: "",
      name: "PW-INV-SVC Exempt Advisory Retainer",
      nameUr: "",
      hsCode: "",
      uomId,
      taxRate: 0,
      saleRate: 2500,
      purchaseRate: 0,
      reorderLevel: 0,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("zero-stock"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-ZRO-001",
      barcode: "8964000123456",
      name: "PW-INV-ZERO Out of Stock Bearing 6204",
      nameUr: "",
      hsCode: "8482.1000",
      uomId,
      taxRate: 18,
      saleRate: 1200,
      purchaseRate: 900,
      reorderLevel: 15,
      locationId,
      qtyPricingEnabled: true,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("frac-stock"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-FRC-001",
      barcode: "PW-BC-FRC-99",
      name: "PW-INV-FRAC Copper Coil Zero-Rate Test",
      nameUr: "",
      hsCode: "7304.4100",
      uomId,
      taxRate: 18,
      saleRate: 0,
      purchaseRate: 0,
      reorderLevel: 2.5,
      locationId: null,
      qtyPricingEnabled: true,
      qtyPricingQty: 12.375,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("long-xss"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-LNG-001",
      barcode: "BC-99998888777766665555",
      name: 'PW-INV-LONG <img src=x onerror=alert(1)> Stainless Steel Industrial Manifold Valve Heavy Duty Grade-316L',
      nameUr: "",
      hsCode: "8481.8090",
      uomId,
      taxRate: 18,
      saleRate: 12500000,
      purchaseRate: 9850000,
      reorderLevel: 5,
      locationId,
      qtyPricingEnabled: true,
      qtyPricingQty: 42,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("edit-target"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-EDT-001",
      barcode: "PW-BC-EDIT-01",
      name: "PW-INV-EDIT Mutable Valve Widget",
      nameUr: "",
      hsCode: "8481.8090",
      uomId,
      taxRate: 18,
      saleRate: 4500,
      purchaseRate: 3200,
      reorderLevel: 10,
      locationId,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
  ];

  const { error: upsertErr } = await sb.from("Item").upsert(seedItems, { onConflict: "id" });
  if (upsertErr) throw upsertErr;

  console.log(`Seeded ${seedItems.length} edge-case items for ${USER_EMAIL} (${TENANT_ID}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
