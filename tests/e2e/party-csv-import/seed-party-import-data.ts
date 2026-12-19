import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_EMAIL = "abdullah.mughal.9777@gmail.com";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-csvimp:${TENANT_ID}:${label}`).digest("hex");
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

const SEED_LABELS = [
  "cust-upd-ntn",
  "cust-upd-cnic",
  "cust-upd-blank",
  "cust-dup-name-1",
  "cust-dup-name-2",
  "cust-dup-ntn-1",
  "cust-dup-ntn-2",
  "cust-shared",
  "vend-upd-ntn",
  "vend-upd-alpha",
  "vend-dup-cnic-1",
  "vend-dup-cnic-2",
  "vend-shared",
];

async function cleanupDynamicRows() {
  for (const prefix of ["PW-CSVIMP-%", "Example Customer %", "Example Vendor %"]) {
    const { data: rows, error } = await sb
      .from("Party")
      .select("id,name")
      .eq("tenantId", TENANT_ID)
      .ilike("name", prefix);
    if (error) throw error;
    if (rows && rows.length > 0) {
      const ids = rows.map((r) => r.id);
      const { error: delErr } = await sb.from("Party").delete().eq("tenantId", TENANT_ID).in("id", ids);
      if (delErr) throw delErr;
      console.log(`Cleaned up ${ids.length} parties matching ${prefix}.`);
    }
  }
  const { data: formulaRows } = await sb
    .from("Party")
    .select("id,name")
    .eq("tenantId", TENANT_ID)
    .eq("name", "=PWCSVFORMULA()");
  if (formulaRows && formulaRows.length > 0) {
    await sb.from("Party").delete().eq("tenantId", TENANT_ID).in("id", formulaRows.map((r) => r.id));
  }
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");
  await verifyUserAndTenant();
  await cleanupDynamicRows();

  const seedIds = SEED_LABELS.map(detUuid);
  if (cleanupOnly) {
    await sb.from("Party").delete().eq("tenantId", TENANT_ID).in("id", seedIds);
    console.log("Removed all PW-CSVIMP-* seeded parties.");
    return;
  }

  const seedParties = [
    {
      id: detUuid("cust-upd-ntn"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP Update NTN Client",
      nameUr: "اپڈیٹ کلائنٹ",
      ntn: "4412345-8",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "+923001112233",
      address: "Old NTN Address, Lahore",
      email: "keep-my-email@example.com",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-upd-cnic"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP Update CNIC Client",
      nameUr: "",
      ntn: "",
      cnic: "35202-7654321-1",
      strn: "",
      registrationType: "Unregistered",
      province: "Sindh",
      phone: "+923002223344",
      address: "Old CNIC Address, Karachi",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-upd-blank"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP Update BlankTax Client",
      nameUr: "",
      ntn: "",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "",
      address: "Old BlankTax Address",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-dup-name-1"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP DupName Client",
      nameUr: "",
      ntn: "",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "",
      address: "Dup 1",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-dup-name-2"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP DupName Client",
      nameUr: "",
      ntn: "",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Sindh",
      phone: "",
      address: "Dup 2",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-dup-ntn-1"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP DupNTN Client",
      nameUr: "",
      ntn: "6611223",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "",
      address: "Dup NTN 1",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-dup-ntn-2"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP DupNTN Client",
      nameUr: "",
      ntn: "6611223-4",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "",
      address: "Dup NTN 2",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("cust-shared"),
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW-CSVIMP SharedParty",
      nameUr: "",
      ntn: "7788990",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "",
      address: "Customer side",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-upd-ntn"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-CSVIMP Update NTN Vendor",
      nameUr: "",
      ntn: "5512345",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "+923211112233",
      address: "Old Vendor Address",
      email: "vendor-keep@example.com",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-upd-alpha"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-CSVIMP Alpha Vendor",
      nameUr: "",
      ntn: "K554433-2",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Khyber Pakhtunkhwa",
      phone: "",
      address: "Old Alpha Address",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-dup-cnic-1"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-CSVIMP DupCNIC Vendor",
      nameUr: "",
      ntn: "",
      cnic: "61101-1234567-1",
      strn: "",
      registrationType: "Unregistered",
      province: "Islamabad Capital Territory",
      phone: "",
      address: "Dup CNIC 1",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-dup-cnic-2"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-CSVIMP DupCNIC Vendor",
      nameUr: "",
      ntn: "",
      cnic: "6110112345671",
      strn: "",
      registrationType: "Unregistered",
      province: "Islamabad Capital Territory",
      phone: "",
      address: "Dup CNIC 2",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
    {
      id: detUuid("vend-shared"),
      tenantId: TENANT_ID,
      kind: "vendor",
      name: "PW-CSVIMP SharedParty",
      nameUr: "",
      ntn: "7788990",
      cnic: "",
      strn: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "",
      address: "Vendor side",
      email: "",
      houseNo: "",
      tariffCategory: "",
    },
  ];

  const { error } = await sb.from("Party").upsert(seedParties, { onConflict: "id" });
  if (error) throw error;
  console.log(`Seeded ${seedParties.length} PW-CSVIMP-* parties for ${USER_EMAIL}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
