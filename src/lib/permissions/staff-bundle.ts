import type { PermissionKey } from "./catalog";

/** Default staff assignment keys (org must also enable each). */
export const STAFF_BUNDLE: readonly PermissionKey[] = [
  "main.dashboard.view",
  "sales.sale_invoice.view",
  "sales.sale_invoice.create",
  "sales.sale_invoice.update",
  "sales.sale_invoice.print",
] as PermissionKey[];
