import { describe, expect, it } from "vitest";
import type { PermissionKey } from "@/lib/permissions/catalog";
import type { ResolvedPermissions } from "@/lib/permissions/types";
import { resolveInsightsPermissions } from "@/lib/analytics/insights-permissions";

function permissions(keys: PermissionKey[]): ResolvedPermissions {
  return { keys: new Set(keys), isSuperadminBypass: false };
}

describe("resolveInsightsPermissions", () => {
  it("allows customer names in analytics when user can view sale invoices", () => {
    const perms = resolveInsightsPermissions(
      permissions(["sales.sale_invoice.view" as PermissionKey]),
    );
    expect(perms.canViewSales).toBe(true);
    expect(perms.canViewCustomers).toBe(true);
  });

  it("does not expose customer names without sales or maintain customers access", () => {
    const perms = resolveInsightsPermissions(
      permissions(["purchases.purchase_order.view" as PermissionKey]),
    );
    expect(perms.canViewCustomers).toBe(false);
  });

  it("allows customer names via maintain customers view alone", () => {
    const perms = resolveInsightsPermissions(
      permissions(["maintain.customers.view" as PermissionKey]),
    );
    expect(perms.canViewCustomers).toBe(true);
    expect(perms.canViewSales).toBe(false);
  });
});
