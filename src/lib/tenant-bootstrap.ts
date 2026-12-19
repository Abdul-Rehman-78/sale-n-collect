import { db } from "@/lib/db";
import {
  copyDemoPrintFormatsToTenant,
  seedOrgPermissionPoliciesForTenant,
} from "@/lib/permission-seed";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ensureCompanyOnboardedDate } from "@/lib/superadmin/platform-company-ops-persist";
import { runUnscoped } from "@/lib/tenant-scope";
import type { SignupInput } from "@/lib/validations/signup";

export function slugifyTenantId(companyName: string) {
  const base = companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  const suffix = crypto.randomUUID().slice(0, 8);
  return `${base || "company"}-${suffix}`;
}

export type CompanyProfileInput = {
  companyName: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
  email?: string;
  phone?: string;
};

/**
 * Create a company tenant with chart of accounts, units, and location.
 * Runs unscoped because the new tenant is not the caller's own.
 */
export async function createCompanyTenant(input: CompanyProfileInput & { active?: boolean }) {
  const tenantId = slugifyTenantId(input.companyName);
  await runUnscoped(async () => {
    await db.company.create({
      data: {
        tenantId,
        name: input.companyName.trim(),
        ntn: input.ntn.trim(),
        strn: input.strn?.trim() || "",
        address: input.address.trim(),
        phone: input.phone?.trim() || "",
        email: input.email?.trim().toLowerCase() || "",
        posId: "",
        province: input.province.trim() || "Sindh",
        active: input.active !== false,
      },
    });

    await seedTenantDefaults(tenantId, {
      province: input.province.trim() || "Sindh",
    });
  });

  return { tenantId };
}

async function seedTenantDefaults(tenantId: string, opts: { province: string }) {
  const now = new Date();
  const year = now.getFullYear();
  const fyStartYear = now.getMonth() + 1 >= 7 ? year : year - 1;

  await db.financialYear.create({
    data: {
      tenantId,
      name: `FY ${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`,
      startDate: `${fyStartYear}-07-01`,
      endDate: `${fyStartYear + 1}-06-30`,
      isCurrent: true,
    },
  });

  const accounts = [
    ["1000", "Cash in Hand", "asset"],
    ["1010", "Bank", "asset"],
    ["1100", "Accounts Receivable", "asset"],
    ["1200", "Inventory", "asset"],
    ["2000", "Accounts Payable", "liability"],
    ["2100", "Sales Tax Payable", "liability"],
    ["3000", "Capital", "equity"],
    ["4000", "Sales", "income"],
    ["5000", "Cost of Goods Sold", "expense"],
  ] as const;

  for (const [code, name, type] of accounts) {
    await db.account.create({ data: { tenantId, code, name, type } });
  }

  await db.region.create({ data: { tenantId, name: opts.province } });
  await db.uom.create({ data: { tenantId, code: "PCS", name: "Pieces" } });
  await db.location.create({ data: { tenantId, name: "Main Warehouse", isDefault: true } });

  await seedOrgPermissionPoliciesForTenant(tenantId);
  await copyDemoPrintFormatsToTenant(tenantId);
}

/** Create the company admin account for a tenant. */
export async function createCompanyAdmin(input: {
  tenantId: string;
  name: string;
  email: string;
  role?: string;
  active?: boolean;
}) {
  return runUnscoped(() =>
    db.appUser.create({
      data: {
        tenantId: input.tenantId,
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        role: input.role === "staff" ? "staff" : "admin",
        active: input.active !== false,
      },
    })
  );
}

/** Self sign-up: create the company and its first admin together. */
export async function bootstrapTenant(input: SignupInput) {
  const { signupApprovalRequired } = await getPlatformSettings();
  const { tenantId } = await createCompanyTenant({
    companyName: input.companyName,
    ntn: input.ntn,
    strn: input.strn,
    address: input.address,
    province: input.province,
    email: input.email,
  });

  await ensureCompanyOnboardedDate(tenantId);

  const user = await createCompanyAdmin({
    tenantId,
    name: input.name,
    email: input.email,
    // When platform approval is required, the account exists but cannot sign in yet.
    active: !signupApprovalRequired,
  });

  return { tenantId, user, pendingApproval: signupApprovalRequired };
}
