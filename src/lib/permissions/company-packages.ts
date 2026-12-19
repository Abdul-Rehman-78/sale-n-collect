import { PERMISSION_CATALOG } from "./catalog";

export type CompanyPackage = "basic" | "premium";
export type CompanyPackageOptions = { inbox: boolean; billing: boolean };

const coreGroups = new Set(["settings", "sales", "purchases", "maintain"]);

/** Complete permission presets, including the master data needed by documents. */
export function companyPackagePolicies(
  plan: CompanyPackage,
  options: CompanyPackageOptions = { inbox: false, billing: false },
): Record<string, boolean> {
  return Object.fromEntries(PERMISSION_CATALOG.map((entry) => {
    let enabled = entry.key === "main.dashboard.view" || coreGroups.has(entry.groupId);
    if (entry.groupId === "collections") enabled = plan === "premium";
    if (entry.key.startsWith("collections.whatsapp.") || entry.key.startsWith("collections.email.")) {
      enabled = plan === "premium" && options.billing;
    }
    if (entry.groupId === "whatsapp") enabled = plan === "premium" && options.inbox;
    return [entry.key, enabled];
  }));
}

export function detectCompanyPackage(policies: Record<string, boolean>): CompanyPackage | "custom" {
  const options = { inbox: Boolean(policies["whatsapp.inbox.view"]), billing: Boolean(policies["collections.whatsapp.view"]) };
  for (const plan of ["basic", "premium"] as const) {
    const expected = companyPackagePolicies(plan, options);
    if (PERMISSION_CATALOG.every(({ key }) => Boolean(policies[key]) === expected[key])) return plan;
  }
  return "custom";
}
