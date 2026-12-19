import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_EMAIL = "abdullah.mughal.9777@gmail.com";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-deep-test:${TENANT_ID}:${label}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function main() {
  // Verify user belongs ONLY to TENANT_ID
  const { data: user, error: userErr } = await sb
    .from("AppUser")
    .select("id,email,tenantId")
    .eq("email", USER_EMAIL)
    .single();
  if (userErr || !user || user.tenantId !== TENANT_ID) {
    throw new Error(`Safety check failed for ${USER_EMAIL}: ${JSON.stringify(user)} / ${userErr?.message}`);
  }

  // Ensure inv_fbr_utility_bill is granted for this tenant
  const { data: grant } = await sb
    .from("TenantTemplateConfig")
    .select("id,granted")
    .eq("tenantId", TENANT_ID)
    .eq("templateId", "inv_fbr_utility_bill")
    .maybeSingle();
  if (!grant?.granted) {
    throw new Error("inv_fbr_utility_bill is not granted for mia-arabia-df404b6e");
  }

  // 1. Seed edge-case customers for Abdullah's tenant
  const utilityCustomerId = detUuid("utility-resident-irfan");
  const freshCustomerId = detUuid("utility-fresh-customer");
  const longNameCustomerId = detUuid("edge-long-special-customer");

  const customers = [
    {
      id: utilityCustomerId,
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW Utility Resident Irfan",
      nameUr: "",
      ntn: "",
      strn: "",
      cnic: "35202-2349171-7",
      registrationType: "Unregistered",
      province: "Punjab",
      phone: "+923001112233",
      email: "irfan-pw@example.com",
      address: "Plot 14-A Sector M-2, Lake City, Lahore",
      regionId: null,
      tariffCategory: "Residential",
      houseNo: "14-A",
    },
    {
      id: freshCustomerId,
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW Utility Fresh Consumer",
      nameUr: "",
      ntn: "4411223-4",
      strn: "",
      cnic: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "+923004445566",
      email: "fresh-utility-pw@example.com",
      address: "House 88, Block C, Lahore",
      regionId: null,
      tariffCategory: "",
      houseNo: "",
    },
    {
      id: longNameCustomerId,
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW Alpha & Omega Engineering Services (Pvt.) Ltd. — Lahore Division",
      nameUr: "",
      ntn: "9876543-2",
      strn: "3277876543210",
      cnic: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "+923007778899",
      email: "alpha-pw@example.com",
      address: "Suite 402, 4th Floor, Gulberg Commercial Boulevard, Main Boulevard Gulberg III, Lahore",
      regionId: null,
      tariffCategory: "Commercial",
      houseNo: "402",
    },
  ];

  for (const cust of customers) {
    const { error } = await sb.from("Party").upsert(cust, { onConflict: "id" });
    if (error) throw new Error(`Party upsert ${cust.name}: ${error.message}`);
  }

  // 2. Seed catalog items (stock-tracked + no-HS item + standard item)
  const { data: uoms } = await sb.from("Uom").select("id").limit(1);
  const defaultUomId = uoms?.[0]?.id || "torg-uom-pcs";

  const { data: existingItems } = await sb
    .from("Item")
    .select("id,sku")
    .eq("tenantId", TENANT_ID)
    .in("sku", ["PW-DEEP-STK", "PW-DEEP-NOHS"]);
  const stkId = existingItems?.find((i) => i.sku === "PW-DEEP-STK")?.id || detUuid("item-deep-stk");
  const noHsId = existingItems?.find((i) => i.sku === "PW-DEEP-NOHS")?.id || detUuid("item-deep-nohs");

  const items = [
    {
      id: stkId,
      tenantId: TENANT_ID,
      sku: "PW-DEEP-STK",
      barcode: "PW-DEEP-STK",
      name: "PW Deep Test Ceiling Fan 56",
      hsCode: "8414.5110",
      uomId: defaultUomId,
      taxRate: 18,
      saleRate: 8500,
      purchaseRate: 6200,
      reorderLevel: 5,
      locationId: null,
      nameUr: "",
      qtyPricingEnabled: true,
      qtyPricingQty: 10,
      qtyPricingRate: 8500,
      itemType: "product",
      showItemNumberOnInvoice: false,
    },
    {
      id: noHsId,
      tenantId: TENANT_ID,
      sku: "PW-DEEP-NOHS",
      barcode: "PW-DEEP-NOHS",
      name: "Electric Copper Cable 4mm",
      hsCode: "",
      uomId: defaultUomId,
      taxRate: 18,
      saleRate: 1200,
      purchaseRate: 900,
      reorderLevel: 0,
      locationId: null,
      nameUr: "",
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      qtyPricingRate: 0,
      itemType: "product",
      showItemNumberOnInvoice: false,
    },
  ];
  for (const it of items) {
    const { error } = await sb.from("Item").upsert(it, { onConflict: "id" });
    if (error) throw new Error(`Item upsert ${it.sku}: ${error.message}`);
  }

  // 3. Seed a previous posted Electricity Backup Generation Bill + meter reading for PW Utility Resident Irfan
  const { data: locs } = await sb.from("Location").select("id").eq("tenantId", TENANT_ID).limit(1);
  const { data: fys } = await sb.from("FinancialYear").select("id").eq("tenantId", TENANT_ID).eq("isCurrent", true).limit(1);
  const locationId = locs?.[0]?.id ?? null;
  const fyId = fys?.[0]?.id ?? null;

  const prevBillId = detUuid("prev-utility-bill-irfan");
  const now = new Date().toISOString();
  const prevBill = {
    id: prevBillId,
    tenantId: TENANT_ID,
    type: "sale_invoice",
    number: "SI-PW-BILL-PREV",
    date: "2026-10-01",
    partyId: utilityCustomerId,
    locationId,
    posCounterId: null,
    jobId: null,
    fyId,
    status: "posted",
    fbrStatus: "draft",
    fbrIrn: null,
    fbrQrPayload: null,
    taxInclusive: true,
    notes: "Seeded previous utility bill for meter carry-forward test",
    subtotal: 42028.25,
    taxAmount: 7565.09,
    discount: 0,
    grandTotal: 49593.34,
    sourceId: null,
    cancelled: false,
    createdAt: "2026-10-01T10:00:00.000Z",
    updatedAt: now,
    poNo: "",
    deliveryChallanNo: "",
    scenarioId: "",
    invoiceRefNo: "",
    fbrInvoiceNumber: "",
    fbrEnvironment: "production",
    invoiceTemplateId: "inv_fbr_utility_bill",
    dueDate: "2026-10-12",
    billingPeriod: "2026-09",
    readingDate: "2026-09-28",
    arrearsAmount: 0,
    adjustmentAmount: 0,
    incomeTaxAmount: 0,
    lateSurchargeAmount: 4215,
    totalPayable: 49593,
    billConfigSnapshot: null,
  };
  const { error: docErr } = await sb.from("Document").upsert(prevBill, { onConflict: "id" });
  if (docErr) throw new Error(`Document upsert prevBill: ${docErr.message}`);

  await sb.from("DocumentLine").delete().eq("documentId", prevBillId);
  const { error: lineErr } = await sb.from("DocumentLine").insert({
    id: detUuid("prev-utility-bill-line-1"),
    documentId: prevBillId,
    itemId: noHsId,
    itemCode: "",
    description: "Electricity",
    uomCode: "kWh",
    qty: 725,
    rate: 57.97,
    taxRate: 18,
    hsCode: "2716.0000",
    amount: 42028.25,
    saleType: "Goods at standard rate (default)",
  });
  if (lineErr) throw new Error(`DocumentLine insert prevBill: ${lineErr.message}`);

  await sb.from("DocumentMeterReading").delete().eq("documentId", prevBillId);
  const { error: meterErr } = await sb.from("DocumentMeterReading").insert({
    id: detUuid("prev-utility-bill-meter-1"),
    tenantId: TENANT_ID,
    documentId: prevBillId,
    meterNo: "202013004008",
    meterType: "Single Phase",
    previousReading: 38006,
    currentReading: 38731,
    consumedUnits: 725,
    readingDate: "2026-09-28",
    createdAt: "2026-10-01T10:00:00.000Z",
  });
  if (meterErr) throw new Error(`DocumentMeterReading insert prevBill: ${meterErr.message}`);

  console.log("Seeded deep test data for Abdullah Mughal (mia-arabia-df404b6e) successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
