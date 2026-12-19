import { describe, expect, it } from "vitest";
import type { NavGroupData } from "@/lib/nav-types";
import { filterNavGroupsForPermissions } from "./nav-filter";
import type { PermissionKey } from "./catalog";

function pk(id: string): PermissionKey {
  return id as PermissionKey;
}

const sampleGroups: NavGroupData[] = [
  {
    items: [
      { id: "/", title: "Dashboard", href: "/", icon: () => null },
      {
        id: "purchases",
        title: "Purchases",
        icon: () => null,
        children: [
          {
            id: "/purchases/import",
            title: "Import",
            href: "/purchases/import",
            icon: () => null,
          },
          {
            id: "/docs/purchase_order",
            title: "PO",
            href: "/docs/purchase_order",
            icon: () => null,
          },
        ],
      },
    ],
  },
];

describe("filterNavGroupsForPermissions", () => {
  it("hides nested children without view permission", () => {
    const filtered = filterNavGroupsForPermissions(sampleGroups, {
      keys: new Set([pk("purchases.purchase_order.view")]),
      isSuperadminBypass: false,
    });

    const purchases = filtered[0]?.items.find((item) => item.id === "purchases");
    expect(purchases?.children?.map((c) => c.href)).toEqual(["/docs/purchase_order"]);
  });

  it("removes accordion parents when all children are denied", () => {
    const filtered = filterNavGroupsForPermissions(sampleGroups, {
      keys: new Set([pk("main.dashboard.view")]),
      isSuperadminBypass: false,
    });

    expect(filtered[0]?.items.some((item) => item.id === "purchases")).toBe(false);
  });
});
