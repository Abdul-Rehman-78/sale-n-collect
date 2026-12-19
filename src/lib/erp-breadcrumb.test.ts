import { describe, expect, it } from "vitest";
import { getErpBackHref, getErpBreadcrumbSegments } from "@/lib/erp-breadcrumb";

describe("erp breadcrumb segments", () => {
  it("identifies collections subpages under Collections and routes top-level back navigation to /", () => {
    expect(getErpBreadcrumbSegments("/collections/board")).toEqual(["Collections", "Collection Board"]);
    expect(getErpBreadcrumbSegments("/collections/receivables")).toEqual(["Collections", "Pending Cash List"]);
    expect(getErpBreadcrumbSegments("/collections/whatsapp")).toEqual(["Collections", "WhatsApp Billing"]);
    expect(getErpBreadcrumbSegments("/collections/import")).toEqual(["Collections", "Import"]);
    expect(getErpBreadcrumbSegments("/collections/templates")).toEqual(["Collections", "Invoice Templates"]);
    expect(getErpBackHref("/collections/receivables")).toBe("/");
    expect(getErpBackHref("/collections/board")).toBe("/");
    expect(getErpBackHref("/collections/bank-statements/stmt-1")).toBe("/collections/bank-statements");
  });
  it("shows purchase new documents under Purchases, like sale new invoices under Sales", () => {
    expect(getErpBreadcrumbSegments("/docs/purchase_invoice_nontax/new")).toEqual([
      "Purchases",
      "New Non-Tax Purchase Invoice",
    ]);
    expect(getErpBreadcrumbSegments("/docs/purchase_invoice/new")).toEqual(["Purchases", "New Purchase Invoice"]);
    expect(getErpBreadcrumbSegments("/docs/import_purchase/new")).toEqual(["Purchases", "New Import Purchase Invoice"]);
    expect(getErpBreadcrumbSegments("/docs/sale_invoice/new")).toEqual(["Sales", "New Sale Invoice"]);
  });

  it("shows the document number on sales and purchase detail pages", () => {
    expect(getErpBreadcrumbSegments("/docs/purchase_invoice/PI-0052")).toEqual(["Purchases", "Purchase Invoice", "PI-0052"]);
    expect(getErpBreadcrumbSegments("/docs/sale_order/SO-0003")).toEqual(["Sales", "Sale Order", "SO-0003"]);
    expect(getErpBreadcrumbSegments("/docs/sale_invoice/SI-0154")).toEqual(["Sales", "Sale Invoice", "SI-0154"]);
  });

  it("leaves list pages unchanged", () => {
    expect(getErpBreadcrumbSegments("/docs/purchase_invoice")).toEqual(["Purchase Invoice"]);
  });

  it("resolves the inventory workspace (including the CSV slider) under Add/Edit Inventory", () => {
    expect(getErpBreadcrumbSegments("/add-inventory")).toEqual(["Maintain", "Add/Edit Inventory"]);
    expect(getErpBreadcrumbSegments("/add-inventory/add")).toEqual(["Maintain", "Add/Edit Inventory"]);
    expect(getErpBreadcrumbSegments("/add-inventory/view")).toEqual(["Maintain", "Add/Edit Inventory"]);
    expect(getErpBreadcrumbSegments("/add-inventory/csv-import")).toEqual(["Maintain", "Add/Edit Inventory"]);
  });
});
