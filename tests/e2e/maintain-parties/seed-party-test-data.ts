import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_EMAIL = "abdullah.mughal.9777@gmail.com";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-party-test:${TENANT_ID}:${label}`).digest("hex");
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

const SEED_PARTY_LABELS = [
  "cust-cnic-ur",
  "cust-alpha-ntn",
  "cust-xss",
  "cust-formula",
  "cust-in-doc",
  "vend-full-opt",
  "vend-alpha-ntn",
  "vend-xss",
  "vend-in-doc",
];

const SEED_DOC_LABELS = ["doc-cust-lock", "doc-vend-lock"];

async function cleanupDynamicParties() {
  const { data: rows, error } = await sb
    .from("Party")
    .select("id,name")
    .eq("tenantId", TENANT_ID)
    .ilike("name", "PW-PTY-%");
  if (error) throw error;
  if (rows && rows.length > 0) {
    const ids = rows.map((r) => r.id);
    const { error: delErr } = await sb.from("Party").delete().eq("tenantId", TENANT_ID).in("id", ids);
    if (delErr) throw delErr;
    console.log(`Cleaned up ${ids.length} dynamic PW-PTY-* parties.`);
  }
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");
  const user = await verifyUserAndTenant();
  await cleanupDynamicParties();

  const seedDocIds = SEED_DOC_LABELS.map(detUuid);
  const seedPartyIds = SEED_PARTY_LABELS.map(detUuid);

  if (cleanupOnly) {
    await sb.from("DocumentLine").delete().in("documentId", seedDocIds);
    await sb.from("Document").delete().eq("tenantId", TENANT_ID).in("id", seedDocIds);
    await sb.from("Party").delete().eq("tenantId", TENANT_ID).in("id", seedPartyIds);
    console.log("Removed all seeded PW-PARTY-* edge-case records and docs.");
    return;
  }

  const seedParties = [
    {
      id: detUuid("cust-cnic-ur"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-EDGE Unreg CNIC Urdu Client",
      nameUr: "المعروف ٹریڈرز لاہور",
      ntn: "",
      cnic: "35202-1234567-1",
      strn: "32-77-8765-432-10",
      registrationType: "Unregistered",
      province: "Punjab",
      phone: "+923001234567",
      address: "Plot 19-B, Sundar Industrial Estate, Raiwind Road, Lahore",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-alpha-ntn"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-EDGE Alpha NTN Client",
      nameUr: "الفا کارپوریشن",
      ntn: "D123456-7",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Sindh",
      phone: "03009876543",
      address: "Suite 804, Clifton Block 4, Karachi",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-xss"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: 'PW-EDGE XSS <img src=x onerror=alert(1)> Client',
      nameUr: "",
      ntn: "7654321",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Islamabad Capital Territory",
      phone: "",
      address: '<script>window.__pwPartyXss=1</script>Sector F-8/3, Islamabad',
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-formula"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-EDGE Formula & Quotes, \"Inc\"",
      nameUr: "",
      ntn: "5551234",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Khyber Pakhtunkhwa",
      phone: "+966501234567",
      address: "=1+1, @SUM(A1), Ring Road Peshawar",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-in-doc"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-EDGE Document-Locked Client",
      nameUr: "",
      ntn: "8881112",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "03211234567",
      address: "Document locked address, Lahore",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-full-opt"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-EDGE Full Optional Vendor",
      nameUr: "پاک اسٹیل سپلائرز",
      ntn: "3334445",
      cnic: "61101-7654321-3",
      strn: "03-01-4200-001-19",
      registrationType: "Registered",
      province: "Balochistan",
      phone: "03451234567",
      address: "Plot 2, Hub Industrial Estate, Balochistan",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-alpha-ntn"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-EDGE Alpha NTN Vendor",
      nameUr: "",
      ntn: "K987654-3",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Gilgit-Baltistan",
      phone: "",
      address: "Main Bazar, Gilgit",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-xss"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: 'PW-EDGE XSS <svg onload=alert(1)> Vendor',
      nameUr: "",
      ntn: "2223334",
      cnic: "",
      strn: "",
      registrationType: "Unregistered",
      province: "Azad Jammu and Kashmir",
      phone: "",
      address: '<img src=x onerror=alert("xss")> Muzaffarabad',
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-in-doc"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-EDGE Document-Locked Vendor",
      nameUr: "",
      ntn: "9991112",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "03121234567",
      address: "Document locked vendor address, Gujranwala",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
  ];

  const { error: partyErr } = await sb.from("Party").upsert(seedParties, { onConflict: "id" });
  if (partyErr) throw partyErr;

  // Seed lightweight draft documents locking cust-in-doc and vend-in-doc so delete-protection can be tested deterministically.
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const seedDocs = [
    {
      id: detUuid("doc-cust-lock"),
      tenantId: TENANT_ID,
      type: "sale_quotation",
      number: "PW-SQ-LOCK-01",
      date: today,
      partyId: detUuid("cust-in-doc"),
      status: "draft",
      subtotal: 1000,
      taxAmount: 180,
      grandTotal: 1180,
      notes: "PW party delete-lock fixture",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: detUuid("doc-vend-lock"),
      tenantId: TENANT_ID,
      type: "purchase_order",
      number: "PW-PO-LOCK-01",
      date: today,
      partyId: detUuid("vend-in-doc"),
      status: "draft",
      subtotal: 1000,
      taxAmount: 180,
      grandTotal: 1180,
      notes: "PW party delete-lock fixture",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const { error: docErr } = await sb.from("Document").upsert(seedDocs, { onConflict: "id" });
  if (docErr) throw docErr;

  console.log(`Seeded ${seedParties.length} edge-case parties + ${seedDocs.length} lock docs for ${USER_EMAIL}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
