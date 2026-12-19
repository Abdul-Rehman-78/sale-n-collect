import { describe, expect, it } from "vitest";
import { canViewPath } from "./routes";
import { getErpNavGroups } from "@/lib/erp-nav-groups";
import type { PermissionKey } from "./catalog";

describe("merged items workspace access", () => {
  it.each(["/maintain/items", "/maintain/locations", "/maintain/items/bulk"])(
    "allows entry to %s with maintain.items.view",
    (path) => {
      expect(canViewPath(path, { keys: new Set(["maintain.items.view" as PermissionKey]), isSuperadminBypass: false })).toBe(true);
    },
  );
  it("does not grant entry from mutation permissions alone", () => {
    expect(canViewPath("/maintain/items", { keys: new Set(["maintain.items.bulk_update" as PermissionKey]), isSuperadminBypass: false })).toBe(false);
    expect(canViewPath("/maintain/locations", { keys: new Set(["maintain.items.bulk_update" as PermissionKey]), isSuperadminBypass: false })).toBe(false);
    expect(canViewPath("/maintain/items/bulk", { keys: new Set(["maintain.items.bulk_update" as PermissionKey]), isSuperadminBypass: false })).toBe(false);
  });
  it.each([
    "/maintain/employees",
    "/maintain/regions",
    "/maintain/jobs",
    "/maintain/charge-templates",
    "/maintain/uoms",
    "/maintain/barcode-labels",
    "/docs/opening_balance",
  ])("blocks retired maintain path %s for non-superadmin users", (path) => {
    expect(canViewPath(path, { keys: new Set(["maintain.items.view" as PermissionKey]), isSuperadminBypass: false })).toBe(false);
  });
  it("removes the two standalone sidebar destinations", () => {
    const nav = JSON.stringify(getErpNavGroups());
    expect(nav).not.toContain('"href":"/maintain/items/bulk"');
    expect(nav).not.toContain('"href":"/maintain/locations"');
    expect(nav).toContain('"href":"/maintain/items"');
    expect(nav).toContain('"href":"/add-inventory"');
  });

  it("allows add inventory with inventory.add.view", () => {
    expect(
      canViewPath("/add-inventory", {
        keys: new Set(["inventory.add.view" as PermissionKey]),
        isSuperadminBypass: false,
      }),
    ).toBe(true);
  });
});
