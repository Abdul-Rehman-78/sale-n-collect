import type { PermissionKey } from "./catalog";

const MAINTAIN_SLUG: Record<string, string> = {
  customers: "customers",
  vendors: "vendors",
  items: "items",
  uoms: "uoms",
  locations: "locations",
  employees: "employees",
  regions: "regions",
  jobs: "jobs",
  "charge-templates": "charge_templates",
  "asset-categories": "asset_categories",
  boms: "boms",
};

export function masterUpsertPermissionKey(entity: string, isUpdate: boolean): PermissionKey | null {
  if (entity === "users") {
    return "settings.users.update" as PermissionKey;
  }
  if (entity === "company") return "settings.company.update" as PermissionKey;
  if (entity === "financial-years") return "settings.financial_year.update" as PermissionKey;
  if (entity === "print-formats") return "settings.print_formats.update" as PermissionKey;

  const slug = MAINTAIN_SLUG[entity];
  if (!slug) return null;
  const base = `maintain.${slug}` as const;
  return `${base}.${isUpdate ? "update" : "create"}` as PermissionKey;
}
