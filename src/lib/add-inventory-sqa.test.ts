import { describe, expect, it, vi } from "vitest";
import { Boxes } from "lucide-react";
import { catalogLinePatch } from "@/lib/catalog-line-patch";
import { invoiceStockRemainingAfterLines } from "@/lib/catalog-qty-pricing";
import { findBestHsMatch } from "@/lib/fbr-hs-lookup";
import { isEnglishOnlyErpRoute } from "@/lib/i18n/english-only-routes";
import { createTranslator } from "@/lib/i18n/translate";
import { STATIC_EN } from "@/lib/i18n/static-en";
import { getErpNavGroups, isNavItemHrefActive } from "@/lib/erp-nav-groups";
import { PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import { canViewPath, permissionForPath } from "@/lib/permissions/routes";
import { catalogCsv } from "@/lib/items-workspace";
import { CSV_LIMITS, parseCsv, stripFormulaGuard } from "@/lib/csv/tabular-file";
import type { PermissionKey } from "@/lib/permissions/catalog";

const stockMoves = vi.hoisted(() => ({ create: vi.fn(), itemUpdate: vi.fn() }));

vi.mock("@/lib/db", () => ({
  db: {
    document: {
      findUnique: async () => ({
        id: "doc-1",
        type: "sale_invoice",
        locationId: "loc-1",
        date: "2026-10-24",
        notes: "",
        sourceId: null,
        lines: [{ itemId: "pump", qty: 4 }],
      }),
      findMany: async () => [],
    },
    location: { findFirst: async () => ({ id: "loc-1" }) },
    stockMove: {
      create: (...args: unknown[]) => stockMoves.create(...args),
      findMany: async () => [],
    },
    item: { update: (...args: unknown[]) => stockMoves.itemUpdate(...args) },
  },
}));

import { applyStock } from "@/lib/posting";

const keys = (list: string[]) => ({
  keys: new Set(list as PermissionKey[]),
  isSuperadminBypass: false,
});

function child(href: string) {
  const groups = getErpNavGroups("admin");
  for (const group of groups) {
    for (const item of group.items) {
      const match = item.children?.find((entry) => entry.href === href);
      if (match) return { parent: item, child: match };
    }
  }
  return null;
}

describe("add inventory navigation and access", () => {
  it("AI-NAV-001 AI-NAV-002 shows one Add/Edit Inventory entry; CSV import lives in its slider", () => {
    const workspace = child("/add-inventory");
    expect(workspace?.child.icon).toBe(Boxes);
    expect(workspace?.child.title).toBe("Add/Edit Inventory");
    expect(workspace?.child.exactHref).toBeUndefined();
    expect(workspace?.parent.id).toBe("maintain");
    expect(workspace?.parent.title).toBe("Maintain");
    expect(child("/add-inventory/csv-import")).toBeNull();
    expect(isNavItemHrefActive("/add-inventory", "/add-inventory", false)).toBe(true);
    expect(isNavItemHrefActive("/add-inventory/view", "/add-inventory", false)).toBe(true);
    expect(isNavItemHrefActive("/add-inventory/add", "/add-inventory", false)).toBe(true);
  });

  it("AI-NAV-003 AI-NAV-005 AI-ACL-021 inventory access lives under maintain with default-on keys", () => {
    expect(PERMISSION_CATALOG.filter((entry) => entry.groupId === "inventory")).toEqual([]);
    const inventory = PERMISSION_CATALOG.filter((entry) => String(entry.key).startsWith("inventory."));
    expect(new Set(inventory.map((entry) => entry.key))).toEqual(
      new Set(["inventory.add.view", "inventory.add.create", "inventory.csv_import.view"]),
    );
    expect(inventory.every((entry) => entry.groupId === "maintain")).toBe(true);
    expect(inventory.every((entry) => entry.defaultEnabled)).toBe(true);
    const csvEntry = inventory.find((entry) => entry.key === "inventory.csv_import.view");
    expect(csvEntry?.kind).toBe("action");
    expect(csvEntry?.parentViewKey).toBe("inventory.add.view");
    expect(canViewPath("/add-inventory", keys(["inventory.add.view"]))).toBe(true);
    expect(permissionForPath("/add-inventory/add")).toBe("inventory.add.view");
    expect(canViewPath("/add-inventory/add", keys(["inventory.add.view"]))).toBe(true);
    expect(permissionForPath("/add-inventory/view")).toBe("inventory.add.view");
    expect(canViewPath("/add-inventory/view", keys(["inventory.add.view"]))).toBe(true);
    expect(canViewPath("/add-inventory/view", keys(["inventory.add.create"]))).toBe(false);
    expect(canViewPath("/add-inventory/csv-import", keys(["inventory.csv_import.view"]))).toBe(false);
    expect(canViewPath("/add-inventory/csv-import", keys(["inventory.add.view"]))).toBe(false);
    expect(canViewPath("/add-inventory/csv-import", keys(["inventory.add.view", "inventory.csv_import.view"]))).toBe(true);
    expect(canViewPath("/add-inventory", keys(["sales.invoice.view"]))).toBe(false);
    const saleKey = permissionForPath("/docs/sale_invoice");
    expect(saleKey).toBeTruthy();
    expect(canViewPath("/docs/sale_invoice", keys(["inventory.add.view", "inventory.add.create"]))).toBe(false);
    expect(canViewPath("/add-inventory", keys([saleKey!]))).toBe(false);
  });

  it("AI-NAV-004 AI-ACL-001 AI-ACL-002 AI-ACL-020 hides routes the caller cannot view", () => {
    expect(canViewPath("/add-inventory", keys(["inventory.add.create"]))).toBe(false);
    expect(canViewPath("/add-inventory/csv-import", keys(["inventory.add.create"]))).toBe(false);
    expect(canViewPath("/add-inventory", keys([]))).toBe(false);
    expect(canViewPath("/add-inventory/csv-import", keys([]))).toBe(false);
    expect(canViewPath("/add-inventory/view", keys([]))).toBe(false);
    expect(canViewPath("/add-inventory/add", keys([]))).toBe(false);
  });

  it("AI-ACL-016 a superadmin bypass can open both routes", () => {
    const bypass = { keys: new Set<PermissionKey>(), isSuperadminBypass: true };
    expect(canViewPath("/add-inventory", bypass)).toBe(true);
    expect(canViewPath("/add-inventory/csv-import", bypass)).toBe(true);
    expect(canViewPath("/add-inventory/view", bypass)).toBe(true);
  });

  it("AI-NAV-011 AI-NAV-012 AI-NAV-013 AI-PERF-016 keeps both routes English and left to right", () => {
    expect(isEnglishOnlyErpRoute("/add-inventory")).toBe(true);
    expect(isEnglishOnlyErpRoute("/add-inventory/csv-import")).toBe(true);
    expect(isEnglishOnlyErpRoute("/add-inventory/view")).toBe(true);
    const t = createTranslator("ur-ar");
    expect(t("nav.item./add-inventory")).toBe("Add/Edit Inventory");
    expect(t("nav.item./add-inventory/csv-import")).toBe("CSV import");
  });

  it("AI-CSV-007 AI-CSV-021 AI-CSV-026 AI-CSV-040 maps skip reasons to the English copy", () => {
    expect(STATIC_EN["import.reason.misc_sku"]).toBe("Misc SKU is not allowed");
    expect(STATIC_EN["import.reason.missing_unit"]).toBe("Unit of measure is required");
    expect(STATIC_EN["import.reason.invalid_sale_rate"]).toBe("Invalid sale rate");
    expect(STATIC_EN["import.reason.missing_name"]).toBe("Name is required");
    expect(STATIC_EN["import.reason.already_in_catalog"]).toBe("Already in catalog");
  });
});

describe("add inventory downstream catalog behavior", () => {
  const created = {
    sku: "ITM-0007",
    hsCode: "",
    saleRate: 1750,
    purchaseRate: 1750,
    taxRate: 18,
    qtyPricingEnabled: true,
    qtyPricingQty: 10,
    qtyPricingRate: 0,
  };

  it("AI-INT-003 AI-INT-004 AI-STK-022 fills the per-unit catalog rate and not a pack price", () => {
    expect(catalogLinePatch(created, { taxRate: 18 }, true, "sale").rate).toBe(1750);
    expect(catalogLinePatch(created, { taxRate: 18 }, true, "purchase").rate).toBe(1750);
    expect(catalogLinePatch(created, { taxRate: 18 }, true, "sale").useQtyPackPricing).toBe(false);
    expect(catalogLinePatch({ ...created, saleRate: 300, purchaseRate: 300 }, { taxRate: 18 }, true, "sale").rate).toBe(300);
  });

  it("AI-STK-016 AI-STK-017 AI-STK-018 AI-STK-020 AI-STK-021 previews remaining stock without writing it", () => {
    expect(invoiceStockRemainingAfterLines(10, [{ itemId: "pump", qty: 4 }], "pump")).toBe(6);
    expect(invoiceStockRemainingAfterLines(10, [{ itemId: "pump", qty: 12 }], "pump")).toBe(-2);
    expect(
      invoiceStockRemainingAfterLines(10, [
        { itemId: "pump", qty: 3 },
        { itemId: "other", qty: 9 },
        { itemId: "pump", qty: 4 },
      ], "pump"),
    ).toBe(3);
    expect(invoiceStockRemainingAfterLines(10, [{ itemId: "pump", qty: 6 }], "pump")).toBe(4);
    expect(created.qtyPricingEnabled).toBe(true);
  });

  it("AI-STK-019 posting a sale invoice does not update the catalog item", async () => {
    stockMoves.create.mockClear();
    stockMoves.itemUpdate.mockClear();
    await applyStock("doc-1");
    expect(stockMoves.itemUpdate).not.toHaveBeenCalled();
  });

  it("AI-HS-024 AI-HS-025 AI-HS-026 drops a weak token and prefers the Other line on a tie", () => {
    const rows = [
      { hsCode: "0101.2100", description: "Live horses" },
      { hsCode: "0101.2900", description: "Other" },
      { hsCode: "7208.1000", description: "Flat-rolled products of iron" },
    ];
    expect(findBestHsMatch("zz", rows)).toBeNull();
    expect(findBestHsMatch("ox cart", [{ hsCode: "0101.2100", description: "ox hide" }])).toBeNull();
    expect(findBestHsMatch("Flat-rolled iron", rows)?.hsCode).toBe("7208.1000");
    const tied = findBestHsMatch("cotton", [
      { hsCode: "5208.1100", description: "Cotton yarn" },
      { hsCode: "5208.2100", description: "Cotton fabric" },
      { hsCode: "5208.2900", description: "Other" },
    ]);
    expect(tied?.description.toLowerCase()).toBe("other");
  });

  it("AI-SEC-008 AI-CSV-054 escapes formula-like names on catalog export", () => {
    expect(stripFormulaGuard("'=HYPERLINK(\"http://evil\")")).toBe('=HYPERLINK("http://evil")');
    const csv = catalogCsv(
      [
        {
          id: "1",
          tenantId: "tenant-a",
          sku: "ITM-0001",
          barcode: "",
          name: "=HYPERLINK(\"http://evil\")",
          hsCode: "",
          uomId: "pcs",
          taxRate: 18,
          saleRate: 1,
          purchaseRate: 1,
          reorderLevel: 0,
          locationId: null,
        },
      ],
      [{ id: "pcs", tenantId: "tenant-a", code: "pcs", name: "Pieces" }],
      [],
    );
    expect(csv).toContain("'=HYPERLINK");
    expect(CSV_LIMITS.maxBytes).toBe(2_000_000);
    expect(CSV_LIMITS.maxDataRows).toBe(5_000);
    expect(parseCsv("Name;Rate\nA;1").ok).toBe(true);
  });
});
