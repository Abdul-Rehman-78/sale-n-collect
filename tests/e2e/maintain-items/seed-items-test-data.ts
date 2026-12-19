import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_EMAIL = "abdullah.mughal.9777@gmail.com";
const PENDING_KEY = "pending_invoice_catalog_items";
const PAUSED_KEY = "invoice_catalog_sync_paused";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export function detUuid(label: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`pw-items-test:${TENANT_ID}:${label}`)
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function verifyUserAndTenant() {
  const { data: user, error: userErr } = await sb
    .from("AppUser")
    .select("id,email,tenantId")
    .eq("email", USER_EMAIL)
    .single();
  if (userErr || !user || user.tenantId !== TENANT_ID) {
    throw new Error(
      `Safety check failed for ${USER_EMAIL}: ${JSON.stringify(user)} / ${userErr?.message}`,
    );
  }
  return user;
}

const SEED_ITEM_LABELS = [
  "svc-consult",
  "tracked-bearing",
  "missing-pipe",
  "xss-bolt",
  "formula-item",
  "doc-locked-valve",
];
const SEED_LOC_LABELS = ["loc-north"];
const SEED_DOC_LABELS = ["doc-item-lock"];
const SEED_DOCLINE_LABELS = ["docline-item-lock"];

async function cleanupDynamicRows() {
  const { data: dynItems } = await sb
    .from("Item")
    .select("id")
    .eq("tenantId", TENANT_ID)
    .or("name.ilike.PW-ITM-%,name.ilike.PW-CSV-%,name.ilike.PW-PEND%");
  if (dynItems?.length) {
    const ids = dynItems.map((r) => r.id);
    await sb.from("DocumentLine").delete().in("itemId", ids);
    await sb.from("Item").delete().eq("tenantId", TENANT_ID).in("id", ids);
    console.log(`Cleaned up ${ids.length} dynamic PW test items.`);
  }

  const { data: dynLocs } = await sb
    .from("Location")
    .select("id")
    .eq("tenantId", TENANT_ID)
    .ilike("name", "PW-LOC-%");
  if (dynLocs?.length) {
    const ids = dynLocs.map((r) => r.id);
    await sb.from("Item").update({ locationId: null }).eq("tenantId", TENANT_ID).in("locationId", ids);
    await sb.from("Location").delete().eq("tenantId", TENANT_ID).in("id", ids);
    console.log(`Cleaned up ${ids.length} dynamic PW-LOC-* locations.`);
  }
}

async function cleanupPendingTestRows() {
  const { data: row } = await sb
    .from("AppSetting")
    .select("id,value")
    .eq("tenantId", TENANT_ID)
    .eq("key", PENDING_KEY)
    .maybeSingle();
  if (row) {
    try {
      const parsed = JSON.parse(row.value) as Array<{ id?: string }>;
      if (Array.isArray(parsed)) {
        const remaining = parsed.filter((p) => !String(p.id || "").startsWith("pw-pend-"));
        await sb
          .from("AppSetting")
          .update({ value: JSON.stringify(remaining) })
          .eq("id", row.id);
      }
    } catch {
      // ignore malformed
    }
  }
  // Reset sync paused back to false on cleanup
  await sb
    .from("AppSetting")
    .delete()
    .eq("tenantId", TENANT_ID)
    .eq("key", PAUSED_KEY);
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");
  await verifyUserAndTenant();
  await cleanupDynamicRows();
  await cleanupPendingTestRows();

  const seedItemIds = SEED_ITEM_LABELS.map(detUuid);
  const seedLocIds = SEED_LOC_LABELS.map(detUuid);
  const seedDocIds = SEED_DOC_LABELS.map(detUuid);
  const seedDocLineIds = SEED_DOCLINE_LABELS.map(detUuid);

  if (cleanupOnly) {
    await sb.from("DocumentLine").delete().in("id", seedDocLineIds);
    await sb.from("Document").delete().eq("tenantId", TENANT_ID).in("id", seedDocIds);
    await sb.from("Item").delete().eq("tenantId", TENANT_ID).in("id", seedItemIds);
    await sb.from("Location").delete().eq("tenantId", TENANT_ID).in("id", seedLocIds);
    console.log("Removed all seeded PW-ITM-* / PW-LOC-* / pending test fixtures.");
    return;
  }

  const { data: uoms, error: uomErr } = await sb
    .from("Uom")
    .select("id,code,name")
    .eq("tenantId", TENANT_ID)
    .order("id", { ascending: true });
  if (uomErr || !uoms?.length) {
    throw new Error(`Missing UOM for ${TENANT_ID}: ${uomErr?.message}`);
  }
  const uomId = uoms[0]!.id;

  const seedLocs = [
    {
      id: detUuid("loc-north"),
      tenantId: TENANT_ID,
      name: "PW-LOC-SEED North Depot",
      isDefault: false,
    },
  ];
  const { error: locErr } = await sb.from("Location").upsert(seedLocs, { onConflict: "id" });
  if (locErr) throw locErr;

  const seedItems = [
    {
      id: detUuid("svc-consult"),
      tenantId: TENANT_ID,
      itemType: "service",
      sku: "PW-ITM-SVC-01",
      barcode: "PW-BC-SVC-01",
      name: "PW-ITM-EDGE Engineering Consultation",
      nameUr: "انجینئرنگ مشاورت",
      hsCode: "9983.1100",
      uomId,
      taxRate: 16,
      saleRate: 25000,
      purchaseRate: 0,
      reorderLevel: 0,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("tracked-bearing"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-ITM-STK-01",
      barcode: "PW-BC-881",
      name: "PW-ITM-EDGE Tracked Stock Bearing",
      nameUr: "",
      hsCode: "8482.1000",
      uomId,
      taxRate: 18,
      saleRate: 12500,
      purchaseRate: 8000,
      reorderLevel: 10,
      locationId: detUuid("loc-north"),
      qtyPricingEnabled: true,
      qtyPricingQty: 40,
      qtyPricingRate: 12000,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("missing-pipe"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-ITM-MIS-01",
      barcode: "",
      name: "PW-ITM-EDGE Missing HS Pipe",
      nameUr: "",
      hsCode: "",
      uomId,
      taxRate: 0,
      saleRate: 500,
      purchaseRate: 350,
      reorderLevel: 5,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("xss-bolt"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-ITM-XSS-01",
      barcode: '<img src=x onerror="alert(1)">',
      name: 'PW-ITM-EDGE XSS <svg onload=alert(1)> Bolt',
      nameUr: "",
      hsCode: "7318.1590",
      uomId,
      taxRate: 5,
      saleRate: 1500000,
      purchaseRate: 1000000,
      reorderLevel: 0,
      locationId: detUuid("loc-north"),
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("formula-item"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "=CMD|calc",
      barcode: "",
      name: "PW-ITM-EDGE =SUM(A1) Gasket",
      nameUr: "",
      hsCode: "3926.9099",
      uomId,
      taxRate: 18,
      saleRate: 750,
      purchaseRate: 500,
      reorderLevel: 0,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
    {
      id: detUuid("doc-locked-valve"),
      tenantId: TENANT_ID,
      itemType: "product",
      sku: "PW-ITM-LOCK-01",
      barcode: "",
      name: "PW-ITM-EDGE Doc-Locked Valve",
      nameUr: "",
      hsCode: "8481.8090",
      uomId,
      taxRate: 18,
      saleRate: 4200,
      purchaseRate: 3000,
      reorderLevel: 2,
      locationId: null,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      showItemNumberOnInvoice: false,
    },
  ];

  const { error: itemErr } = await sb.from("Item").upsert(seedItems, { onConflict: "id" });
  if (itemErr) throw itemErr;

  // Seed lightweight draft quotation + line referencing doc-locked-valve so delete protection can be tested.
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const { error: docErr } = await sb.from("Document").upsert(
    [
      {
        id: detUuid("doc-item-lock"),
        tenantId: TENANT_ID,
        type: "sale_quotation",
        number: "PW-SQ-ITEM-LOCK-01",
        date: today,
        partyId: null,
        status: "draft",
        subtotal: 4200,
        taxAmount: 756,
        grandTotal: 4956,
        notes: "PW item delete-lock fixture",
        createdAt: now,
        updatedAt: now,
      },
    ],
    { onConflict: "id" },
  );
  if (docErr) throw docErr;

  const { error: lineErr } = await sb.from("DocumentLine").upsert(
    [
      {
        id: detUuid("docline-item-lock"),
        documentId: detUuid("doc-item-lock"),
        itemId: detUuid("doc-locked-valve"),
        description: "PW-ITM-EDGE Doc-Locked Valve",
        descriptionUr: "",
        qty: 1,
        rate: 4200,
        taxRate: 18,
        hsCode: "8481.8090",
        amount: 4200,
        itemCode: "PW-ITM-LOCK-01",
        uomCode: uoms[0]!.code,
        saleType: "Goods at standard rate (default)",
        sroScheduleNo: "",
        sroItemSerialNo: "",
        furtherTax: 0,
        extraTax: 0,
        fedPayable: 0,
        salesTaxWithheldAtSource: 0,
        fixedNotifiedValueOrRetailPrice: 0,
        discount: 0,
        rateId: "",
        rateDesc: "",
        showItemNumber: false,
      },
    ],
    { onConflict: "id" },
  );
  if (lineErr) throw lineErr;

  // Seed pending invoice catalog items in AppSetting
  const { data: existingPending } = await sb
    .from("AppSetting")
    .select("id,value")
    .eq("tenantId", TENANT_ID)
    .eq("key", PENDING_KEY)
    .maybeSingle();

  let currentQueue: Array<Record<string, unknown>> = [];
  if (existingPending?.value) {
    try {
      const parsed = JSON.parse(existingPending.value);
      if (Array.isArray(parsed)) {
        currentQueue = parsed.filter((p: { id?: string }) => !String(p?.id || "").startsWith("pw-pend-"));
      }
    } catch {
      currentQueue = [];
    }
  }

  const seededQueue = [
    ...currentQueue,
    {
      id: "pw-pend-new-1",
      revision: "",
      itemCode: "PW-PEND-SKU-01",
      description: "PW-PEND Stainless Steel Flange",
      hsCode: "7307.2100",
      rate: 3200,
      taxRate: 18,
      queuedAt: now,
    },
    {
      id: "pw-pend-existing-1",
      revision: "",
      itemCode: "PW-ITM-STK-01",
      description: "PW-ITM-EDGE Tracked Stock Bearing",
      hsCode: "8482.1000",
      rate: 12500,
      taxRate: 18,
      queuedAt: now,
    },
    {
      id: "pw-pend-conflict-1",
      revision: "",
      itemCode: "PW-ITM-LOCK-01",
      description: "PW-PEND Conflicting Valve Name",
      hsCode: "8481.8090",
      rate: 4500,
      taxRate: 18,
      queuedAt: now,
    },
  ];

  if (existingPending) {
    const { error: upErr } = await sb
      .from("AppSetting")
      .update({ value: JSON.stringify(seededQueue) })
      .eq("id", existingPending.id);
    if (upErr) throw upErr;
  } else {
    const { error: insErr } = await sb.from("AppSetting").insert({
      id: detUuid("appsetting-pending"),
      tenantId: TENANT_ID,
      key: PENDING_KEY,
      value: JSON.stringify(seededQueue),
    });
    if (insErr) throw insErr;
  }

  console.log(
    `Seeded ${seedItems.length} items, ${seedLocs.length} location, 1 lock doc, and 3 pending invoice items for ${USER_EMAIL}.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
