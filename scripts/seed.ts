/**
 * Reseed demo tenant via Supabase. Requires SUPABASE_URL + anon/service key in .env.local
 */
import { db } from "../src/lib/db";
import { getSupabase } from "../src/lib/supabase/server";
import { setUserPassword } from "../src/lib/user-profile";
import { FBR_SCENARIOS } from "../src/lib/fbr-scenarios";

const DEMO_PASSWORD = "Demo@123";

const tables = [
  "FbrSubmissionLog",
  "DocumentLine",
  "Document",
  "JournalLine",
  "JournalEntry",
  "StockMove",
  "CashTxn",
  "BomLine",
  "Bom",
  "Item",
  "Party",
  "Account",
  "AppUser",
  "Company",
  "FinancialYear",
  "Uom",
  "Location",
  "Employee",
  "Region",
  "Job",
  "Bank",
  "ChargeTemplate",
  "PayrollRun",
  "PayrollLine",
  "StaffAdvance",
  "StaffLoan",
  "StaffOvertime",
  "FinalSettlement",
  "AssetCategory",
  "Asset",
  "DepreciationRun",
  "AssetDisposal",
  "AppSetting",
  "PrintFormat",
  "MovementType",
  "AuditEvent",
] as const;

async function clearAll() {
  const sb = getSupabase();
  for (const table of tables) {
    const { error } = await sb.from(table).delete().neq("id", "");
    if (error) console.warn(`clear ${table}:`, error.message);
  }
}

async function main() {
  await clearAll();
  const T = "demo";
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  await db.company.create({
    data: {
      id: "co1",
      tenantId: T,
      name: "Noor Traders (Pvt) Ltd",
      ntn: "1234567-8",
      strn: "3277876123456",
      address: "Plot 14, S.I.T.E., Karachi",
      phone: "021-111-667-667",
      email: "accounts@noortraders.pk",
      posId: "POS-KHI-01",
    },
  });

  const sb = getSupabase();
  await sb.from("AppUser").insert([
    {
      id: "u0",
      tenantId: "platform",
      name: "JadeedX Superadmin",
      email: "superadmin@jadeedx.com",
      role: "superadmin",
      active: true,
    },
    { id: "u1", tenantId: T, name: "Ayesha Khan", email: "ayesha@noortraders.pk", role: "admin", active: true },
    { id: "u2", tenantId: T, name: "Bilal Ahmed", email: "bilal@noortraders.pk", role: "admin", active: true },
    { id: "u3", tenantId: T, name: "Sana Malik", email: "sana@noortraders.pk", role: "admin", active: true },
  ]);

  for (const userId of ["u0", "u1", "u2", "u3"]) {
    await setUserPassword(userId, DEMO_PASSWORD);
  }

  await db.financialYear.create({
    data: {
      id: "fy1",
      tenantId: T,
      name: "FY 2025-26",
      startDate: "2025-07-01",
      endDate: "2026-06-30",
      isCurrent: true,
    },
  });

  const accounts = [
    ["1000", "Cash in Hand", "asset"],
    ["1010", "Bank - HBL", "asset"],
    ["1100", "Accounts Receivable", "asset"],
    ["1200", "Inventory", "asset"],
    ["1500", "Fixed Assets", "asset"],
    ["2000", "Accounts Payable", "liability"],
    ["2100", "Sales Tax Payable", "liability"],
    ["3000", "Capital", "equity"],
    ["4000", "Sales", "income"],
    ["5000", "Cost of Goods Sold", "expense"],
    ["5100", "Salaries", "expense"],
    ["5200", "Depreciation", "expense"],
  ] as const;
  for (const [code, name, type] of accounts) {
    await db.account.create({ data: { code, name, type } });
  }

  const bankAcc = await db.account.findFirst({ where: { code: "1010" } });

  await sb.from("Region").insert([
    { id: "r1", tenantId: T, name: "Sindh" },
    { id: "r2", tenantId: T, name: "Punjab" },
  ]);

  await sb.from("Party").insert([
    {
      id: "c-reg",
      tenantId: T,
      kind: "customer",
      name: "FBR Sandbox Registered Buyer",
      ntn: "1234567-8",
      strn: "3277876123456",
      phone: "021-11111111",
      address: "Plot 12, Clifton Block 5, Karachi",
      province: "Sindh",
      regionId: "r1",
      registrationType: "Registered",
    },
    {
      id: "c-unreg",
      tenantId: T,
      kind: "customer",
      name: "FBR Sandbox Unregistered Buyer",
      ntn: "",
      strn: "",
      phone: "0300-1234567",
      address: "Shop 4, Saddar Bazaar, Karachi",
      province: "Sindh",
      regionId: "r1",
      registrationType: "Unregistered",
    },
    { id: "c1", tenantId: T, kind: "customer", name: "Karachi Retail Mart", ntn: "", strn: "", phone: "021-34567890", address: "Saddar, Karachi", province: "Sindh", regionId: "r1", registrationType: "Unregistered" },
    { id: "c2", tenantId: T, kind: "customer", name: "Lahore Wholesale Co", ntn: "5566778-9", strn: "3277876556677", phone: "042-111222333", address: "Hall Road, Lahore", province: "Punjab", regionId: "r2", registrationType: "Registered" },
    { id: "v1", tenantId: T, kind: "vendor", name: "Pak Distributors", ntn: "3344556-7", strn: "3277876334455", phone: "021-98765432", address: "Korangi, Karachi", regionId: "r1", registrationType: "Registered" },
  ]);

  await db.bank.create({ data: { id: "b1", name: "HBL Current", accountNo: "0012-334455", accountId: bankAcc!.id } });

  await sb.from("Uom").insert([
    { id: "uom1", tenantId: T, code: "PCS", name: "Pieces" },
    { id: "uom2", tenantId: T, code: "CTN", name: "Carton" },
  ]);

  await sb.from("Location").insert([
    { id: "loc1", tenantId: T, name: "Main Warehouse", isDefault: true },
    { id: "loc2", tenantId: T, name: "Shop Floor", isDefault: false },
  ]);

  const scenarioItems = FBR_SCENARIOS.map((scenario, index) => ({
    id: `sn-${scenario.id.toLowerCase()}`,
    tenantId: T,
    sku: scenario.itemSku,
    barcode: scenario.itemSku,
    name: scenario.itemName,
    hsCode: scenario.hsCode,
    uomId: "uom1",
    taxRate: scenario.taxRate,
    saleRate: scenario.id === "SN017" ? 100 : 10000 + index * 100,
    purchaseRate: scenario.id === "SN017" ? 75 : 7500 + index * 100,
    reorderLevel: 0,
    locationId: "loc1",
  }));

  await sb.from("Item").insert([
    ...scenarioItems,
    { id: "i1", tenantId: T, sku: "FAN-24", barcode: "890123456001", name: 'Ceiling Fan 56"', hsCode: "8414.5110", uomId: "uom1", taxRate: 18, saleRate: 8500, purchaseRate: 6200, reorderLevel: 8, locationId: "loc1" },
    { id: "i2", tenantId: T, sku: "LED-12", barcode: "890123456002", name: "LED Bulb 12W", hsCode: "8539.5210", uomId: "uom1", taxRate: 18, saleRate: 450, purchaseRate: 280, reorderLevel: 50, locationId: "loc1" },
    { id: "i3", tenantId: T, sku: "EXT-10", barcode: "890123456003", name: "Extension Lead 10m", hsCode: "8544.4210", uomId: "uom1", taxRate: 18, saleRate: 1200, purchaseRate: 740, reorderLevel: 20, locationId: "loc1" },
  ]);

  console.log("Demo data seeded.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
