import { describe, expect, it } from "vitest";
import { LayoutDashboard, Receipt, Wallet } from "lucide-react";
import type { NavGroupData } from "@/lib/nav-types";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { availableQuickCreate, flattenNavEntries } from "@/lib/sidebar-entries";
import { parseRecentVisits } from "@/lib/use-command-recents";
import { parsePins } from "@/lib/sidebar-pins-settings";

describe("sidebar-entries", () => {
  it("flattens nav groups while preserving exactHref", () => {
    const groups: NavGroupData[] = [
      {
        items: [
          { id: "/", title: "Dashboard", href: "/", icon: LayoutDashboard },
          {
            id: "collections",
            title: "Collections",
            icon: Wallet,
            children: [
              { id: "/collections", title: "Overview", href: "/collections", exactHref: true, icon: LayoutDashboard },
            ],
          },
          {
            id: "sales",
            title: "Sales",
            icon: Receipt,
            children: [{ id: "/docs/sale_invoice", title: "Sale Invoice", href: "/docs/sale_invoice", icon: Receipt }],
          },
        ],
      },
    ];

    const entries = flattenNavEntries(groups);
    expect(entries).toHaveLength(3);
    expect(entries.find((e) => e.href === "/collections")?.exactHref).toBe(true);
    expect(entries.find((e) => e.href === "/docs/sale_invoice")?.parent).toBe("Sales");
  });

  it("gates Quick Create actions by .create permissions when permissionKeys are supplied", () => {
    const entries = flattenNavEntries([
      {
        items: [
          { id: "/docs/sale_invoice", title: "Sale Invoice", href: "/docs/sale_invoice", icon: Receipt },
          { id: "/docs/purchase_invoice", title: "Purchase Invoice", href: "/docs/purchase_invoice", icon: Receipt },
          { id: "/add-inventory", title: "Add Inventory", href: "/add-inventory", icon: Receipt },
        ],
      },
    ]);

    const viewOnly = availableQuickCreate(entries, {
      includeSecondary: true,
      permissionKeys: ["sales.sale_invoice.view", "purchases.purchase_invoice.view"] as PermissionKey[],
    });
    expect(viewOnly.map((d) => d.id)).toEqual(["add_inventory"]);

    const canCreateSale = availableQuickCreate(entries, {
      includeSecondary: true,
      permissionKeys: [
        "sales.sale_invoice.view",
        "sales.sale_invoice.create",
        "purchases.purchase_invoice.view",
      ] as PermissionKey[],
    });
    expect(canCreateSale.map((d) => d.id)).toEqual(["sale_invoice", "add_inventory"]);

    const bypassed = availableQuickCreate(entries, {
      includeSecondary: true,
      permissionKeys: [],
      permissionBypass: true,
    });
    expect(bypassed.map((d) => d.id)).toEqual(["sale_invoice", "purchase_invoice", "add_inventory"]);
  });

  it("deduplicates stored sidebar pins and recent visits", () => {
    expect(parsePins(JSON.stringify(["/docs/sale_invoice", "/docs/sale_invoice", "/ai", "bad-path"]))).toEqual([
      "/docs/sale_invoice",
      "/ai",
    ]);

    const visits = parseRecentVisits(
      JSON.stringify([
        { href: "/docs/sale_invoice", title: "Sale Invoice", kind: "page", visitedAt: 10 },
        { href: "/docs/sale_invoice", title: "Duplicate", kind: "page", visitedAt: 20 },
        { href: "/ai", title: "Insights", kind: "page", visitedAt: 30 },
      ]),
    );
    expect(visits.map((v) => v.href)).toEqual(["/docs/sale_invoice", "/ai"]);
  });
});
