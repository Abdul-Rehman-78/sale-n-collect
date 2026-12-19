import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

// Deterministic UUID v4-shaped helper from a label
function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-test:${TENANT_ID}:${label}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

// Mirrors src/lib/purchase-import/draft-identity.ts
function purchaseImportDraftId(tenantId: string, importId: string): string {
  const hex = crypto.createHash("sha256").update(`purchase-import:${tenantId}:${importId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// 1x1 transparent PNG base64
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

async function main() {
  const { data: existingVendors } = await sb
    .from("Party")
    .select("id, name")
    .eq("tenantId", TENANT_ID)
    .eq("kind", "vendor")
    .limit(5);

  if (!existingVendors?.length) {
    throw new Error("No vendors found for tenant " + TENANT_ID);
  }
  const primaryVendor = existingVendors[0];

  // Upsert a rich second vendor for multi-vendor filtering, email prefill, and Insights supplier donut
  const atlasVendorId = detUuid("vendor-atlas");
  const { error: vendorErr } = await sb.from("Party").upsert(
    {
      id: atlasVendorId,
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW Atlas Industrial Suppliers",
      ntn: "4123456",
      strn: "3277876123456",
      cnic: "",
      registrationType: "Registered",
      phone: "+923001234567",
      email: "atlas-pw@example.com",
      address: "Plot 44, Industrial Area, Lahore",
      province: "Punjab",
      regionId: null,
      nameUr: "",
    },
    { onConflict: "id" },
  );
  if (vendorErr) throw new Error(`Vendor upsert Atlas: ${vendorErr.message}`);

  const { data: items } = await sb
    .from("Item")
    .select("id, sku, name, purchaseRate, uomId")
    .eq("tenantId", TENANT_ID)
    .limit(5);

  const item = items?.[0];
  const defaultUomId = item?.uomId || "torg-uom-pcs";

  // Seed deterministic edge-case catalog items
  const stockBearingId = detUuid("item-stock-bearing");
  const zeroRateItemId = detUuid("item-zero-rate");
  const seedItems = [
    {
      id: stockBearingId,
      tenantId: TENANT_ID,
      sku: "ITM-PW-STK",
      barcode: "ITM-PW-STK",
      name: "PW Stock Tracked Bearing",
      hsCode: "8482.1000",
      uomId: defaultUomId,
      taxRate: 18,
      saleRate: 1500,
      purchaseRate: 1200,
      reorderLevel: 5,
      locationId: null,
      nameUr: "",
      qtyPricingEnabled: true,
      qtyPricingQty: 50,
      qtyPricingRate: 1500,
      itemType: "product",
      showItemNumberOnInvoice: false,
    },
    {
      id: zeroRateItemId,
      tenantId: TENANT_ID,
      sku: "ITM-PW-ZERO",
      barcode: "ITM-PW-ZERO",
      name: "PW Zero Tax Exempt Material",
      hsCode: "4901.9990",
      uomId: defaultUomId,
      taxRate: 0,
      saleRate: 0,
      purchaseRate: 0,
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
  for (const it of seedItems) {
    const { error: itemErr } = await sb.from("Item").upsert(it, { onConflict: "id" });
    if (itemErr) throw new Error(`Item upsert ${it.sku}: ${itemErr.message}`);
  }

  const poChainId = detUuid("po-chain-1");
  const grnChainId = detUuid("grn-chain-1");
  const piChainId = detUuid("pi-chain-1");

  const docs = [
    {
      id: detUuid("po-draft-1"),
      type: "purchase_order",
      number: "PO-PW-001",
      date: "2026-11-10",
      status: "draft",
      partyId: primaryVendor.id,
      sourceId: null as string | null,
      subtotal: 10000,
      taxAmount: 1800,
      discount: 0,
      grandTotal: 11800,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW seeded draft PO",
    },
    {
      id: detUuid("grn-posted-1"),
      type: "goods_receipt",
      number: "GRN-PW-001",
      date: "2026-11-11",
      status: "posted",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 5000,
      taxAmount: 900,
      discount: 0,
      grandTotal: 5900,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW seeded posted GRN",
    },
    {
      id: detUuid("grn-draft-1"),
      type: "goods_receipt",
      number: "GRN-PW-002",
      date: "2026-11-12",
      status: "draft",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 3000,
      taxAmount: 540,
      discount: 0,
      grandTotal: 3540,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW seeded draft GRN",
    },
    {
      id: detUuid("pi-posted-1"),
      type: "purchase_invoice",
      number: "PI-PW-001",
      date: "2026-11-12",
      status: "posted",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 25000,
      taxAmount: 4500,
      discount: 500,
      grandTotal: 29000,
      poNo: "PO-PW-REF-1",
      deliveryChallanNo: "DC-PW-REF-1",
      notes: "PW seeded posted Purchase Invoice",
    },
    {
      id: detUuid("pi-posted-atlas"),
      type: "purchase_invoice",
      number: "PI-PW-ATLAS-001",
      date: "2026-11-13",
      status: "posted",
      partyId: atlasVendorId,
      sourceId: null,
      subtotal: 40000,
      taxAmount: 7200,
      discount: 1000,
      grandTotal: 46200,
      poNo: "PO-ATLAS-1",
      deliveryChallanNo: "DC-ATLAS-1",
      notes: "PW seeded posted Atlas Purchase Invoice",
    },
    {
      id: detUuid("pi-draft-1"),
      type: "purchase_invoice",
      number: "PI-PW-002",
      date: "2026-11-13",
      status: "draft",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 12000,
      taxAmount: 2160,
      discount: 0,
      grandTotal: 14160,
      poNo: "PO-PW-REF-2",
      deliveryChallanNo: "",
      notes: "PW seeded draft Purchase Invoice",
    },
    {
      id: detUuid("pr-posted-1"),
      type: "purchase_return",
      number: "PR-PW-001",
      date: "2026-11-13",
      status: "posted",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 2000,
      taxAmount: 360,
      discount: 0,
      grandTotal: 2360,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW seeded posted Purchase Return",
    },
    {
      id: detUuid("pin-posted-1"),
      type: "purchase_invoice_nontax",
      number: "PIN-PW-001",
      date: "2026-11-13",
      status: "posted",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 8000,
      taxAmount: 0,
      discount: 0,
      grandTotal: 8000,
      poNo: "PO-NT-1",
      deliveryChallanNo: "DC-NT-1",
      notes: "PW seeded Non-Tax Purchase Invoice",
    },
    {
      id: detUuid("prn-posted-1"),
      type: "purchase_return_nontax",
      number: "PRN-PW-001",
      date: "2026-11-13",
      status: "posted",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 1500,
      taxAmount: 0,
      discount: 0,
      grandTotal: 1500,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW seeded Non-Tax Purchase Return",
    },
    {
      id: detUuid("imp-posted-1"),
      type: "import_purchase",
      number: "IMP-PW-001",
      date: "2026-11-13",
      status: "posted",
      partyId: primaryVendor.id,
      sourceId: null,
      subtotal: 100000,
      taxAmount: 18000,
      discount: 0,
      grandTotal: 118000,
      poNo: "IMP-PO-99",
      deliveryChallanNo: "BL-9988",
      notes: "PW seeded Import Purchase Invoice",
    },
    // Full 3-hop chain (PO -> GRN -> PI) with discount preserved
    {
      id: poChainId,
      type: "purchase_order",
      number: "PO-PW-CHAIN-1",
      date: "2026-11-10",
      status: "posted",
      partyId: atlasVendorId,
      sourceId: null,
      subtotal: 10000,
      taxAmount: 1800,
      discount: 500,
      grandTotal: 11300,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW seeded chained PO with discount",
    },
    {
      id: grnChainId,
      type: "goods_receipt",
      number: "GRN-PW-CHAIN-1",
      date: "2026-11-11",
      status: "posted",
      partyId: atlasVendorId,
      sourceId: poChainId,
      subtotal: 10000,
      taxAmount: 1800,
      discount: 500,
      grandTotal: 11300,
      poNo: "PO-PW-CHAIN-1",
      deliveryChallanNo: "",
      notes: "Converted from PO-PW-CHAIN-1",
    },
    {
      id: piChainId,
      type: "purchase_invoice",
      number: "PI-PW-CHAIN-1",
      date: "2026-11-12",
      status: "posted",
      partyId: atlasVendorId,
      sourceId: grnChainId,
      subtotal: 10000,
      taxAmount: 1800,
      discount: 500,
      grandTotal: 11300,
      poNo: "PO-PW-CHAIN-1",
      deliveryChallanNo: "DC-PW-CHAIN-1",
      notes: "Converted from GRN-PW-CHAIN-1",
    },
    // Standalone deletable fixtures (reset on each seed run)
    {
      id: detUuid("po-del-draft"),
      type: "purchase_order",
      number: "PO-PW-DEL-DRAFT",
      date: "2026-11-13",
      status: "draft",
      partyId: atlasVendorId,
      sourceId: null,
      subtotal: 4000,
      taxAmount: 720,
      discount: 0,
      grandTotal: 4720,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW deletable draft PO",
    },
    {
      id: detUuid("grn-del-posted"),
      type: "goods_receipt",
      number: "GRN-PW-DEL-POSTED",
      date: "2026-11-13",
      status: "posted",
      partyId: atlasVendorId,
      sourceId: null,
      subtotal: 6000,
      taxAmount: 1080,
      discount: 0,
      grandTotal: 7080,
      poNo: "",
      deliveryChallanNo: "",
      notes: "PW deletable posted GRN",
    },
  ];

  for (const d of docs) {
    const now = new Date().toISOString();
    const { error: docErr } = await sb.from("Document").upsert(
      {
        id: d.id,
        tenantId: TENANT_ID,
        type: d.type,
        number: d.number,
        date: d.date,
        partyId: d.partyId,
        locationId: null,
        sourceId: d.sourceId,
        status: d.status,
        fbrStatus: "draft",
        taxInclusive: false,
        notes: d.notes,
        subtotal: d.subtotal,
        taxAmount: d.taxAmount,
        discount: d.discount,
        grandTotal: d.grandTotal,
        cancelled: false,
        poNo: d.poNo,
        deliveryChallanNo: d.deliveryChallanNo,
        fbrEnvironment: "production",
        createdAt: now,
        updatedAt: now,
      },
      { onConflict: "id" },
    );
    if (docErr) throw new Error(`Document upsert ${d.number}: ${docErr.message}`);

    const lineId = detUuid(`line-${d.number}`);
    const taxRate = d.taxAmount > 0 ? 18 : 0;
    const { error: lineErr } = await sb.from("DocumentLine").upsert(
      {
        id: lineId,
        documentId: d.id,
        itemId: item?.id || stockBearingId,
        description: item?.name || "PW Seeded Purchase Item",
        qty: 10,
        rate: d.subtotal / 10,
        taxRate,
        hsCode: "8421.1900",
        amount: d.subtotal,
        itemCode: item?.sku || "ITM-PW-1",
        uomCode: "pcs",
        saleType: "Goods at Standard Rate (default)",
        rateDesc: `${taxRate}%`,
        furtherTax: 0,
        extraTax: 0,
        fedPayable: 0,
        salesTaxWithheldAtSource: 0,
        fixedNotifiedValueOrRetailPrice: 0,
        discount: 0,
      },
      { onConflict: "id" },
    );
    if (lineErr) throw new Error(`DocumentLine upsert ${d.number}: ${lineErr.message}`);
  }

  // Clean up any previously confirmed draft from import-confirm-1 so the confirm flow is repeatable
  const importConfirmId = detUuid("import-confirm-1");
  const importConfirmDraftId = purchaseImportDraftId(TENANT_ID, importConfirmId);
  await sb.from("DocumentLine").delete().eq("documentId", importConfirmDraftId);
  await sb.from("Document").delete().eq("id", importConfirmDraftId);

  // Seed PurchaseDocumentImport rows
  const now = new Date().toISOString();
  const imports = [
    {
      id: detUuid("import-review-1"),
      tenantId: TENANT_ID,
      documentType: "purchase_invoice",
      fileName: "pw-vendor-bill-review.png",
      fileSize: 68,
      mimeType: "image/png",
      storagePath: `${TENANT_ID}/purchase_invoice/pw-vendor-bill-review.png`,
      fileData: TINY_PNG_BASE64,
      extractionStatus: "needs_review",
      extractionError: "",
      documentId: null,
      extractedData: {
        vendorName: primaryVendor.name,
        documentNumber: "VND-BILL-401",
        documentDate: "2026-11-12",
        poNumber: "PO-PW-001",
        deliveryChallan: "DC-401",
        notes: "Extracted from PW test bill",
        subtotal: 15000,
        taxAmount: 2700,
        discount: 0,
        grandTotal: 17700,
        lines: [
          {
            description: "Industrial Valve 2-inch",
            qty: 5,
            rate: 3000,
            taxRate: 18,
            uomCode: "pcs",
            hsCode: "8481.8090",
          },
        ],
      },
      reviewedData: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: importConfirmId,
      tenantId: TENANT_ID,
      documentType: "purchase_invoice",
      fileName: "pw-vendor-bill-confirm.png",
      fileSize: 68,
      mimeType: "image/png",
      storagePath: `${TENANT_ID}/purchase_invoice/pw-vendor-bill-confirm.png`,
      fileData: TINY_PNG_BASE64,
      extractionStatus: "needs_review",
      extractionError: "",
      documentId: null,
      extractedData: {
        vendorName: "PW Atlas Industrial Suppliers",
        documentNumber: "VND-BILL-CONFIRM",
        documentDate: "2026-11-12",
        poNumber: "PO-PW-CHAIN-1",
        deliveryChallan: "DC-CONFIRM-1",
        notes: "Ready for confirmImportDraft test",
        subtotal: 12000,
        taxAmount: 2160,
        discount: 0,
        grandTotal: 14160,
        lines: [
          {
            description: "PW Stock Tracked Bearing",
            qty: 10,
            rate: 1200,
            taxRate: 18,
            uomCode: "pcs",
            hsCode: "8482.1000",
          },
        ],
      },
      reviewedData: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: detUuid("import-failed-1"),
      tenantId: TENANT_ID,
      documentType: "purchase_order",
      fileName: "pw-corrupted-po.png",
      fileSize: 68,
      mimeType: "image/png",
      storagePath: `${TENANT_ID}/purchase_order/pw-corrupted-po.png`,
      fileData: TINY_PNG_BASE64,
      extractionStatus: "failed",
      extractionError: "Simulated extraction timeout for QA",
      documentId: null,
      extractedData: null,
      reviewedData: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: detUuid("import-linked-1"),
      tenantId: TENANT_ID,
      documentType: "goods_receipt",
      fileName: "pw-grn-linked.png",
      fileSize: 68,
      mimeType: "image/png",
      storagePath: `${TENANT_ID}/goods_receipt/pw-grn-linked.png`,
      fileData: TINY_PNG_BASE64,
      extractionStatus: "linked",
      extractionError: "",
      documentId: detUuid("grn-posted-1"),
      extractedData: {
        vendorName: primaryVendor.name,
        documentNumber: "GRN-PW-001",
        documentDate: "2026-11-11",
        subtotal: 5000,
        taxAmount: 900,
        grandTotal: 5900,
        lines: [
          {
            description: "Filter",
            qty: 10,
            rate: 500,
            taxRate: 18,
            uomCode: "pcs",
          },
        ],
      },
      reviewedData: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const imp of imports) {
    const { error: impErr } = await sb
      .from("PurchaseDocumentImport")
      .upsert(imp, { onConflict: "id" });
    if (impErr) throw new Error(`Import upsert ${imp.fileName}: ${impErr.message}`);
  }

  console.log("Seeded PW test data for tenant:", TENANT_ID);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
