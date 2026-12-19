import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_EMAIL = "abdullah.mughal.9777@gmail.com";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export function detUuid(label: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`pw-accounts-test:${TENANT_ID}:${label}`)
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

const SEED_ACCOUNT_LABELS = [
  "parent-asset",
  "sub-one",
  "sub-two",
  "journal-locked",
  "bank-linked",
  "deletable-leaf",
  "xss-liability",
  "formula-equity",
  "unicode-income",
  "long-expense",
];

async function cleanupDynamicRows() {
  // Clean up any accounts created dynamically during tests (PW-COA-*)
  const { data: dynAccounts } = await sb
    .from("Account")
    .select("id")
    .eq("tenantId", TENANT_ID)
    .or("name.ilike.PW-COA-%,name.ilike.PW-CSV-%,name.ilike.PW-PERF-%");

  if (dynAccounts?.length) {
    const ids = dynAccounts.map((r) => r.id);
    await sb.from("JournalLine").delete().in("accountId", ids);
    await sb.from("Bank").delete().eq("tenantId", TENANT_ID).in("accountId", ids);
    // Clear parentId first so child->parent delete order never hits FK
    await sb.from("Account").update({ parentId: null }).eq("tenantId", TENANT_ID).in("id", ids);
    await sb.from("Account").delete().eq("tenantId", TENANT_ID).in("id", ids);
    console.log(`Cleaned up ${ids.length} dynamic PW-COA-* accounts.`);
  }

  // Also clean up any stray CSV-imported test accounts by code range 1970-1999, 2970-2999, 5970-5999
  const { data: csvRangeAccounts } = await sb
    .from("Account")
    .select("id,code,name")
    .eq("tenantId", TENANT_ID)
    .gte("code", "1950")
    .lte("code", "1999");
  const pwCsvRange = (csvRangeAccounts ?? []).filter((a) => String(a.name).startsWith("PW-"));
  if (pwCsvRange.length) {
    const ids = pwCsvRange.map((a) => a.id);
    await sb.from("Account").update({ parentId: null }).eq("tenantId", TENANT_ID).in("id", ids);
    await sb.from("Account").delete().eq("tenantId", TENANT_ID).in("id", ids);
  }
}

async function cleanupSeededFixtures() {
  const seedAccountIds = SEED_ACCOUNT_LABELS.map(detUuid);
  const jeId = detUuid("je-lock");
  const jlId = detUuid("jl-lock");
  const bankId = detUuid("bank-lock");

  await sb.from("JournalLine").delete().eq("id", jlId);
  await sb.from("JournalEntry").delete().eq("tenantId", TENANT_ID).eq("id", jeId);
  await sb.from("Bank").delete().eq("tenantId", TENANT_ID).eq("id", bankId);
  await sb.from("Account").update({ parentId: null }).eq("tenantId", TENANT_ID).in("id", seedAccountIds);
  await sb.from("Account").delete().eq("tenantId", TENANT_ID).in("id", seedAccountIds);
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");
  await verifyUserAndTenant();
  await cleanupDynamicRows();
  await cleanupSeededFixtures();

  if (cleanupOnly) {
    console.log("Removed all PW-COA-* test fixtures.");
    return;
  }

  const parentId = detUuid("parent-asset");
  const journalAcctId = detUuid("journal-locked");
  const bankAcctId = detUuid("bank-linked");

  const accounts = [
    {
      id: parentId,
      tenantId: TENANT_ID,
      code: "1700",
      name: "PW-COA-Parent-Asset",
      type: "asset",
      parentId: null,
    },
    {
      id: detUuid("sub-one"),
      tenantId: TENANT_ID,
      code: "1710",
      name: "PW-COA-Sub-One",
      type: "asset",
      parentId,
    },
    {
      id: detUuid("sub-two"),
      tenantId: TENANT_ID,
      code: "1720",
      name: "PW-COA-Sub-Two",
      type: "asset",
      parentId,
    },
    {
      id: journalAcctId,
      tenantId: TENANT_ID,
      code: "1800",
      name: "PW-COA-Journal-Locked",
      type: "asset",
      parentId: null,
    },
    {
      id: bankAcctId,
      tenantId: TENANT_ID,
      code: "1810",
      name: "PW-COA-Bank-Linked",
      type: "asset",
      parentId: null,
    },
    {
      id: detUuid("deletable-leaf"),
      tenantId: TENANT_ID,
      code: "1890",
      name: "PW-COA-Deletable-Leaf",
      type: "asset",
      parentId: null,
    },
    {
      id: detUuid("xss-liability"),
      tenantId: TENANT_ID,
      code: "2700",
      name: "PW-COA-XSS <script>alert(1)</script>",
      type: "liability",
      parentId: null,
    },
    {
      id: detUuid("formula-equity"),
      tenantId: TENANT_ID,
      code: "3700",
      name: "=PW-COA-Formula(1+1)",
      type: "equity",
      parentId: null,
    },
    {
      id: detUuid("unicode-income"),
      tenantId: TENANT_ID,
      code: "4700",
      name: "PW-COA-Unicode نقد آمدنی Sales",
      type: "income",
      parentId: null,
    },
    {
      id: detUuid("long-expense"),
      tenantId: TENANT_ID,
      code: "5700",
      name: `PW-COA-Long-${"X".repeat(108)}`,
      type: "expense",
      parentId: null,
    },
  ];

  const { error: accErr } = await sb.from("Account").upsert(accounts);
  if (accErr) throw accErr;

  const jeId = detUuid("je-lock");
  const { error: jeErr } = await sb.from("JournalEntry").upsert({
    id: jeId,
    tenantId: TENANT_ID,
    date: "2026-11-01",
    number: "PW-COA-JV-0001",
    memo: "PW COA journal delete guard fixture",
    source: "manual",
    posted: true,
  });
  if (jeErr) throw jeErr;

  const { error: jlErr } = await sb.from("JournalLine").upsert({
    id: detUuid("jl-lock"),
    entryId: jeId,
    accountId: journalAcctId,
    debit: 1000,
    credit: 0,
    memo: "PW COA test line",
  });
  if (jlErr) throw jlErr;

  const { error: bankErr } = await sb.from("Bank").upsert({
    id: detUuid("bank-lock"),
    tenantId: TENANT_ID,
    name: "PW-COA-Test-Bank",
    accountNo: "000111222",
    accountId: bankAcctId,
    kind: "bank",
    active: true,
    branch: "Main",
    title: "PW COA Bank",
    currency: "PKR",
  });
  if (bankErr) throw bankErr;

  console.log(`Seeded ${accounts.length} PW-COA-* accounts, 1 JournalLine lock, and 1 Bank lock for ${USER_EMAIL}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
