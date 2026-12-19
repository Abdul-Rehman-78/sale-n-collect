/**
 * Seed posted sale (and optional purchase) documents for one tenant so the home
 * dashboard chart spans the year and recent activity looks active.
 *
 * Gated to abdullah.mughal.9777@gmail.com (mia arabia tenant). Idempotent via notes marker.
 *
 *   node --env-file=.env.local scripts/seed-account-dashboard.mjs
 *   node --env-file=.env.local scripts/seed-account-dashboard.mjs --force
 *
 * For production, point SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY at prod for that run.
 */

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const TARGET_EMAIL = "abdullah.mughal.9777@gmail.com";
const SEED_MARKER = "[jadeedx-dashboard-seed]";
const FORCE = process.argv.includes("--force");

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error("Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or anon key).");
  process.exit(1);
}

const sb = createClient(url, key);

function pad4(n) {
  return String(n).padStart(4, "0");
}

function lineFromItem(item, qty, rate) {
  const amount = Math.round(qty * rate);
  return {
    id: randomUUID(),
    itemId: item.id,
    itemCode: item.sku,
    description: item.name,
    uomCode: "pcs",
    qty,
    rate,
    taxRate: 18,
    hsCode: item.hsCode || "8413.8100",
    amount,
    saleType: "Goods at Standard Rate (default)",
    sroScheduleNo: "",
    sroItemSerialNo: "",
    furtherTax: 0,
    extraTax: 0,
    fedPayable: 0,
    salesTaxWithheldAtSource: 0,
    fixedNotifiedValueOrRetailPrice: 0,
    discount: 0,
    rateId: "",
    rateDesc: "18%",
    descriptionUr: "",
  };
}

function docTotals(lines) {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const taxAmount = lines.reduce((s, l) => s + Math.round(l.amount * (l.taxRate / 100)), 0);
  return { subtotal, taxAmount, grandTotal: subtotal + taxAmount };
}

async function main() {
  const { data: users, error: userErr } = await sb
    .from("AppUser")
    .select("id,email,tenantId,name")
    .eq("email", TARGET_EMAIL)
    .limit(1);

  if (userErr) throw userErr;
  const user = users?.[0];
  if (!user?.tenantId) {
    console.error(`No user found for ${TARGET_EMAIL}`);
    process.exit(1);
  }

  const tenantId = user.tenantId;
  console.log(`Seeding dashboard demo for ${user.name} (${TARGET_EMAIL}) tenant=${tenantId}`);

  const { data: existingSeed } = await sb
    .from("Document")
    .select("id")
    .eq("tenantId", tenantId)
    .ilike("notes", `%${SEED_MARKER}%`)
    .limit(1);

  if (existingSeed?.length && !FORCE) {
    console.log("Seed documents already present. Pass --force to add another batch.");
    process.exit(0);
  }

  const { data: company } = await sb.from("Company").select("id,name").eq("tenantId", tenantId).limit(1).single();
  console.log(`Company: ${company?.name ?? "?"}`);

  const { data: parties } = await sb
    .from("Party")
    .select("id,name,kind")
    .eq("tenantId", tenantId)
    .eq("kind", "customer");

  const customers = (parties ?? []).filter(
    (p) =>
      !/fbr sandbox|fertilizer manufac/i.test(p.name)
  );
  if (!customers.length) {
    console.error("No usable customers on tenant.");
    process.exit(1);
  }

  const { data: items } = await sb.from("Item").select("id,sku,name,hsCode").eq("tenantId", tenantId).limit(20);
  if (!items?.length) {
    console.error("No catalog items on tenant.");
    process.exit(1);
  }

  const { data: location } = await sb
    .from("Location")
    .select("id")
    .eq("tenantId", tenantId)
    .eq("isDefault", true)
    .limit(1)
    .maybeSingle();
  const locationId = location?.id ?? null;

  const { data: fy } = await sb
    .from("FinancialYear")
    .select("id")
    .eq("tenantId", tenantId)
    .eq("isCurrent", true)
    .limit(1)
    .maybeSingle();
  const fyId = fy?.id ?? null;

  const { data: existingSi } = await sb
    .from("Document")
    .select("number")
    .eq("tenantId", tenantId)
    .eq("type", "sale_invoice")
    .like("number", "SI-%");

  let maxSi = 0;
  for (const row of existingSi ?? []) {
    const m = row.number.match(/^SI-(\d+)$/);
    if (m) maxSi = Math.max(maxSi, Number.parseInt(m[1], 10));
  }

  const year = new Date().getFullYear();
  const monthlyRates = [
    [2, 185_000],
    [2, 142_000],
    [1, 268_000],
    [2, 198_000],
    [1, 156_000],
    [2, 224_000],
    [1, 312_000],
    [2, 276_000],
    [1, 189_000],
    [1, 385_000],
    [2, 412_000],
    [2, 498_000],
  ];

  const now = new Date().toISOString();
  let seq = maxSi;
  const saleDocs = [];

  for (let month = 0; month < 12; month++) {
    const [count, baseRate] = monthlyRates[month];
    for (let i = 0; i < count; i++) {
      seq += 1;
      const day = Math.min(26, 5 + i * 9 + (month % 3));
      const fixedDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

      const customer = customers[(month + i) % customers.length];
      const item = items[(month + i) % items.length];
      const qty = 1 + ((month + i) % 4);
      const rate = baseRate + i * 17_500 + month * 3_200;
      const line = lineFromItem(item, qty, rate);
      const totals = docTotals([line]);
      const fiscalized = (month + i) % 4 === 0;

      saleDocs.push({
        header: {
          id: randomUUID(),
          tenantId,
          type: "sale_invoice",
          number: `SI-${pad4(seq)}`,
          date: fixedDate,
          partyId: customer.id,
          locationId,
          fyId,
          status: "posted",
          fbrStatus: fiscalized ? "fiscalized" : "draft",
          fbrIrn: fiscalized ? `SEED-IRN-${seq}` : null,
          fbrQrPayload: fiscalized ? `seed-qr-${seq}` : null,
          taxInclusive: true,
          notes: SEED_MARKER,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          discount: 0,
          grandTotal: totals.grandTotal,
          poNo: "",
          deliveryChallanNo: "",
          scenarioId: "",
          invoiceRefNo: "",
          fbrEnvironment: "production",
          cancelled: false,
          createdAt: now,
          updatedAt: now,
        },
        line: { ...line, documentId: undefined },
      });
    }
  }

  for (const { header, line } of saleDocs) {
    line.documentId = header.id;
    const { error: docErr } = await sb.from("Document").insert(header);
    if (docErr) {
      console.error("Document insert failed:", header.number, docErr.message);
      continue;
    }
    const { error: lineErr } = await sb.from("DocumentLine").insert(line);
    if (lineErr) {
      console.error("Line insert failed:", header.number, lineErr.message);
      await sb.from("Document").delete().eq("id", header.id);
    }
  }

  console.log(`Inserted ${saleDocs.length} sale invoices (SI-${pad4(maxSi + 1)} … SI-${pad4(seq)}).`);

  const { data: vendors } = await sb
    .from("Party")
    .select("id,name")
    .eq("tenantId", tenantId)
    .eq("kind", "vendor")
    .limit(5);

  if (vendors?.length) {
    const { data: existingPi } = await sb
      .from("Document")
      .select("number")
      .eq("tenantId", tenantId)
      .eq("type", "purchase_invoice")
      .like("number", "PI-%");

    let maxPi = 0;
    for (const row of existingPi ?? []) {
      const m = row.number.match(/^PI-(\d+)$/);
      if (m) maxPi = Math.max(maxPi, Number.parseInt(m[1], 10));
    }

    const purchaseDates = [
      `${year}-10-08`,
      `${year}-09-19`,
      `${year}-08-04`,
      `${year}-07-22`,
    ];
    const purchaseAmounts = [186_400, 92_750, 241_300, 67_890];

    for (let i = 0; i < purchaseDates.length; i++) {
      maxPi += 1;
      const subtotal = purchaseAmounts[i];
      const taxAmount = Math.round(subtotal * 0.18);
      const docId = randomUUID();
      const vendor = vendors[i % vendors.length];
      const item = items[i % items.length];

      const { error } = await sb.from("Document").insert({
        id: docId,
        tenantId,
        type: "purchase_invoice",
        number: `PI-${pad4(maxPi)}`,
        date: purchaseDates[i],
        partyId: vendor.id,
        locationId,
        fyId,
        status: "posted",
        fbrStatus: "draft",
        taxInclusive: true,
        notes: SEED_MARKER,
        subtotal,
        taxAmount,
        discount: 0,
        grandTotal: subtotal + taxAmount,
        poNo: "",
        deliveryChallanNo: "",
        scenarioId: "",
        invoiceRefNo: "",
        fbrEnvironment: "production",
        cancelled: false,
        createdAt: now,
        updatedAt: now,
      });
      if (error) {
        console.warn("Purchase insert skipped:", error.message);
        continue;
      }
      await sb.from("DocumentLine").insert({
        id: randomUUID(),
        documentId: docId,
        itemId: item.id,
        itemCode: item.sku,
        description: item.name,
        uomCode: "pcs",
        qty: 1,
        rate: subtotal,
        taxRate: 18,
        hsCode: item.hsCode || "8413.8100",
        amount: subtotal,
        saleType: "",
        sroScheduleNo: "",
        sroItemSerialNo: "",
        furtherTax: 0,
        extraTax: 0,
        fedPayable: 0,
        salesTaxWithheldAtSource: 0,
        fixedNotifiedValueOrRetailPrice: 0,
        discount: 0,
        rateId: "",
        rateDesc: "18%",
        descriptionUr: "",
      });
    }
    console.log(`Inserted up to ${purchaseDates.length} posted purchase invoices.`);
  }

  console.log("Done. Refresh the home dashboard (hard refresh if needed).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
