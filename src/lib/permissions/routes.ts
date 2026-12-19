import { redirect } from "next/navigation";
import { normalizeRequestPathname } from "@/lib/pathname";
import type { PermissionKey } from "./catalog";
import { PERMISSION_CATALOG } from "./catalog";
import { documentViewKey } from "./document-actions";
import { hasPermission } from "./require";
import type { ResolvedPermissions } from "./resolve";

/** Paths that do not require a module view permission. */
export const ROUTE_ALLOWLIST: readonly string[] = [
  "/settings/profile",
  "/accept-invitation",
] as const;

const allowlistSet = new Set<string>(ROUTE_ALLOWLIST);

export const COMPANY_WORKSPACE_VIEW_KEYS = [
  "settings.company.view", "settings.financial_year.view", "settings.documents.view",
] as PermissionKey[];

export const ITEMS_WORKSPACE_VIEW_KEYS = [
  "maintain.items.view",
] as PermissionKey[];

const exactPathToView = new Map<string, PermissionKey>();
for (const entry of PERMISSION_CATALOG) {
  if (entry.kind === "view" && entry.href) {
    exactPathToView.set(entry.href, entry.key);
  }
}

function normalizePathname(pathname: string): string {
  return normalizeRequestPathname(pathname);
}

function isAllowlisted(path: string): boolean {
  if (allowlistSet.has(path)) return true;
  if (path === "/accept-invitation" || path.startsWith("/accept-invitation/")) {
    return true;
  }
  return false;
}

/**
 * Returns the view permission required for an ERP pathname, or null when allowlisted
 * or unknown (Wave 2 middleware may treat unknown as forbidden).
 */
export function permissionForPath(pathname: string): PermissionKey | null {
  const path = normalizePathname(pathname);
  if (isAllowlisted(path)) return null;

  if (path === "/add-inventory/view" || path === "/add-inventory/add") {
    return "inventory.add.view" as PermissionKey;
  }
  if (path === "/add-inventory/csv-import") {
    return "inventory.csv_import.view" as PermissionKey;
  }
  if (path === "/maintain/items/bulk" || path === "/maintain/locations") {
    return "maintain.items.view" as PermissionKey;
  }

  const exact = exactPathToView.get(path);
  if (exact) return exact;

  const docMatch = /^\/docs\/([^/]+)/.exec(path);
  if (docMatch?.[1]) {
    try {
      return documentViewKey(docMatch[1]);
    } catch {
      return null;
    }
  }

  return null;
}

/** Retired Collections screens. Bookmarks land on the Dashboard for every role. */
const RETIRED_COLLECTIONS_PATHS = new Set([
  "/collections",
  "/collections/invoices",
  "/collections/payments",
  "/collections/settings",
]);

/** Retired Maintain screens removed from the catalog; non-superadmin bookmarks redirect to `/`. */
const RETIRED_MAINTAIN_PATHS = new Set([
  "/maintain/employees",
  "/maintain/regions",
  "/maintain/jobs",
  "/maintain/charge-templates",
  "/maintain/uoms",
  "/maintain/barcode-labels",
  "/docs/opening_balance",
]);

/** Redirect to `/` when the path requires a view key the user lacks (not on `/`). */
export function assertViewPermissionOrRedirect(
  pathname: string,
  resolved: ResolvedPermissions,
): void {
  const path = normalizePathname(pathname);
  if (RETIRED_COLLECTIONS_PATHS.has(path)) redirect("/");
  if (RETIRED_MAINTAIN_PATHS.has(path)) redirect("/");
  if (canViewPath(path, resolved)) return;
  if (path !== "/") redirect("/");
}

export function canViewPath(pathname: string, resolved: ResolvedPermissions): boolean {
  if (resolved.isSuperadminBypass) return true;
  const path = normalizePathname(pathname);
  if (RETIRED_MAINTAIN_PATHS.has(path)) return false;
  if (path === "/add-inventory/csv-import") {
    return (
      hasPermission("inventory.add.view" as PermissionKey, resolved) &&
      hasPermission("inventory.csv_import.view" as PermissionKey, resolved)
    );
  }
  if (path === "/maintain/import") {
    return (
      hasPermission("maintain.customers.view" as PermissionKey, resolved) ||
      hasPermission("maintain.vendors.view" as PermissionKey, resolved) ||
      hasPermission("maintain.items.view" as PermissionKey, resolved) ||
      (hasPermission("inventory.add.view" as PermissionKey, resolved) &&
        hasPermission("inventory.csv_import.view" as PermissionKey, resolved))
    );
  }
  if (path === "/collections/parents") {
    return hasPermission("collections.receivables.view" as PermissionKey, resolved);
  }
  if (path === "/collections/whatsapp") {
    return (
      hasPermission("collections.whatsapp.view" as PermissionKey, resolved) &&
      hasPermission("collections.receivables.view" as PermissionKey, resolved)
    );
  }
  if (path === "/collections/email") {
    return (
      hasPermission("collections.email.view" as PermissionKey, resolved) &&
      hasPermission("collections.receivables.view" as PermissionKey, resolved)
    );
  }
  if (path === "/maintain/items") {
    return ITEMS_WORKSPACE_VIEW_KEYS.some(key => hasPermission(key, resolved));
  }
  if (path === "/settings/bank-details") {
    return COMPANY_WORKSPACE_VIEW_KEYS.some((key) => hasPermission(key, resolved));
  }
  if (path === "/settings/company") {
    return COMPANY_WORKSPACE_VIEW_KEYS.some((key) => hasPermission(key, resolved));
  }
  const key = permissionForPath(path);
  return !key || hasPermission(key, resolved);
}
