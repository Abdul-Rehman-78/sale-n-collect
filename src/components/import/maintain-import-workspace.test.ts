import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/maintain/import",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/language-provider", () => ({
  EnglishOnlyContent: ({ children }: { children: React.ReactNode }) => children,
  useI18n: () => ({
    locale: "en",
    t: (key: string, params?: Record<string, string>) => {
      const map: Record<string, string> = {
        "common.import": "Import",
        "common.export": "Export",
        "import.wizard.title": "Import CSV",
        "import.wizard.dropAria": "Upload CSV file",
        "import.wizard.dropTitle": "Drop your CSV or Excel file here",
        "import.wizard.dropHint": "or click to browse",
        "import.wizard.dropActive": "Drop to upload",
        "import.wizard.changeFile": "Choose a different file",
        "import.wizard.next": "Next",
        "import.wizard.back": "Back",
        "import.wizard.import": "Import",
        "import.wizard.done": "Done",
      };
      let text = map[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(`{${k}}`, v);
        }
      }
      return text;
    },
  }),
}));

vi.mock("@/components/loading/loading-provider", () => ({
  useLoadingRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/actions/party-csv", () => ({
  exportPartyCsv: vi.fn(),
  previewPartyCsv: vi.fn(),
  commitPartyCsv: vi.fn(),
}));

vi.mock("@/actions/item-csv", () => ({
  previewItemCsv: vi.fn(),
  commitItemCsv: vi.fn(),
}));

import MaintainImportLoading from "@/app/(erp)/maintain/import/loading";
import { InventoryWorkspaceTabs } from "@/components/add-inventory/inventory-workspace-tabs";
import {
  ImportConfirmSummary,
  ImportResultsHero,
  ImportReviewTable,
  ImportStatTiles,
} from "@/components/import/inventory-csv-import-ui";
import { MaintainImportWorkspace } from "@/components/import/maintain-import-workspace";
import { MasterCsvToolbar } from "@/components/maintain/master-csv-toolbar";
import { getErpBreadcrumbSegments } from "@/lib/erp-breadcrumb";
import { isEnglishOnlyErpRoute } from "@/lib/i18n/english-only-routes";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { canViewPath } from "@/lib/permissions/routes";

const keys = (list: string[]) => ({
  keys: new Set(list as PermissionKey[]),
  isSuperadminBypass: false,
});

describe("Unified Maintain CSV Import (/maintain/import)", () => {
  it("renders the redesigned loading skeleton", () => {
    const html = renderToString(createElement(MaintainImportLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading import"');
    expect(html).toContain("grid-cols-5");
    expect(html).toContain("rounded-[22px]");
  });

  it("renders all four Maintain import tabs and filters by allowedTabs", () => {
    const allHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["clients", "vendors", "items", "inventory"],
        initialTab: "clients",
      }),
    );
    expect(allHtml).toContain("Import clients");
    expect(allHtml).toContain(">Import clients</button>");
    expect(allHtml).toContain(">Import vendors</button>");
    expect(allHtml).toContain(">Import items/products</button>");
    expect(allHtml).toContain(">Import inventory</button>");
    expect(allHtml).toContain('aria-label="Import progress"');
    expect(allHtml).toContain("Drop your CSV or Excel file here");
    expect(allHtml).toContain("Browse files");
    expect(allHtml).toContain("Your file should look like this");
    expect(allHtml).toContain("Example Customer A");
    expect(allHtml).toContain("Continue");

    const vendorsOnlyHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["vendors"],
        initialTab: "clients",
      }),
    );
    expect(vendorsOnlyHtml).toContain("Import vendors");
    expect(vendorsOnlyHtml).toContain("Example Vendor A");
    expect(vendorsOnlyHtml).not.toContain("Import clients");
    expect(vendorsOnlyHtml).not.toContain("Import items/products");
    expect(vendorsOnlyHtml).not.toContain("Import inventory");
  });

  it("renders items and inventory tabs with 3-column template and mode-specific guidance", () => {
    const itemsHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["clients", "vendors", "items", "inventory"],
        initialTab: "items",
      }),
    );
    expect(itemsHtml).toContain("SKU-001");
    expect(itemsHtml).toContain("Rows matching an existing SKU or name update the item&#x27;s sale rate.");

    const inventoryHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["clients", "vendors", "items", "inventory"],
        initialTab: "inventory",
      }),
    );
    expect(inventoryHtml).toContain("SKU-001");
    expect(inventoryHtml).toContain("Creates new inventory items only");
  });

  it("renders clients, vendors, and inventory stat tiles, review tables, confirm summaries, and results heroes", () => {
    const clientsTiles = renderToString(
      createElement(ImportStatTiles, { create: 3, update: 2, skip: 1, mode: "clients" }),
    );
    expect(clientsTiles).toContain("New clients");
    expect(clientsTiles).toContain("Added to your directory");
    expect(clientsTiles).toContain("Existing clients changed");

    const vendorsReview = renderToString(
      createElement(ImportReviewTable, {
        mode: "vendors",
        rows: [
          { kind: "party_item", key: "v1", row: 2, name: "Acme Supplies", action: "create" },
          { kind: "party_item", key: "v2", row: 3, name: "Delta Corp", action: "update" },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(vendorsReview).toContain("Vendor name");
    expect(vendorsReview).toContain("Search vendor name");
    expect(vendorsReview).toContain("Acme Supplies");
    expect(vendorsReview).not.toContain(">SKU<");
    expect(vendorsReview).not.toContain("auto-generated");

    const inventoryConfirm = renderToString(
      createElement(ImportConfirmSummary, { create: 4, update: 0, skip: 1, mode: "inventory" }),
    );
    expect(inventoryConfirm).toContain("4 rows will be saved to your inventory catalog.");
    expect(inventoryConfirm).toContain("Existing items are skipped");

    const clientsHero = renderToString(
      createElement(ImportResultsHero, {
        written: 3,
        skipped: 0,
        maintainHref: "/maintain/clients",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
        mode: "clients",
      }),
    );
    expect(clientsHero).toContain("clients are");
    expect(clientsHero).toContain("in your directory");
    expect(clientsHero).toContain("View in Clients");

    const vendorsHero = renderToString(
      createElement(ImportResultsHero, {
        written: 1,
        skipped: 0,
        maintainHref: "/maintain/vendors",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
        mode: "vendors",
      }),
    );
    expect(vendorsHero).toContain("vendor is");
    expect(vendorsHero).toContain("View in Vendors");

    const inventoryHero = renderToString(
      createElement(ImportResultsHero, {
        written: 5,
        skipped: 2,
        maintainHref: "/add-inventory",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
        mode: "inventory",
      }),
    );
    expect(inventoryHero).toContain("items are");
    expect(inventoryHero).toContain("in your inventory");
    expect(inventoryHero).toContain("View in Inventory");
  });

  it("links Clients, Vendors, and Add/Edit Inventory toolbars to /maintain/import?tab=...", () => {
    const clientToolbar = renderToString(createElement(MasterCsvToolbar, { kind: "customer" }));
    expect(clientToolbar).toContain('href="/maintain/import?tab=clients"');
    expect(clientToolbar).toContain("Import");
    expect(clientToolbar).toContain("Export");

    const vendorToolbar = renderToString(createElement(MasterCsvToolbar, { kind: "vendor" }));
    expect(vendorToolbar).toContain('href="/maintain/import?tab=vendors"');

    const inventoryTabs = renderToString(
      createElement(InventoryWorkspaceTabs, {
        activeTab: "view",
        onChange: vi.fn(),
        canCsvImport: true,
      }),
    );
    expect(inventoryTabs).toContain('href="/maintain/import?tab=inventory"');
    expect(inventoryTabs).not.toContain("CSV import");
  });

  it("enforces permissions, breadcrumbs, and LTR English-only settings for /maintain/import", () => {
    expect(canViewPath("/maintain/import", keys([]))).toBe(false);
    expect(canViewPath("/maintain/import", keys(["inventory.add.view"]))).toBe(false);
    expect(canViewPath("/maintain/import", keys(["inventory.csv_import.view"]))).toBe(false);
    expect(canViewPath("/maintain/import", keys(["maintain.customers.view"]))).toBe(true);
    expect(canViewPath("/maintain/import", keys(["maintain.vendors.view"]))).toBe(true);
    expect(canViewPath("/maintain/import", keys(["maintain.items.view"]))).toBe(true);
    expect(
      canViewPath("/maintain/import", keys(["inventory.add.view", "inventory.csv_import.view"])),
    ).toBe(true);
    expect(canViewPath("/maintain/import", { keys: new Set(), isSuperadminBypass: true })).toBe(true);

    expect(getErpBreadcrumbSegments("/maintain/import")).toEqual(["Maintain", "Import"]);
    expect(isEnglishOnlyErpRoute("/maintain/import")).toBe(true);
  });

  it("shows Property no. and Monthly rent in the Clients import template only when rentalBillEnabled is true", () => {
    const disabledHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["clients", "vendors"],
        initialTab: "clients",
        rentalBillEnabled: false,
      }),
    );
    expect(disabledHtml).not.toContain("Property no.");
    expect(disabledHtml).not.toContain("Monthly rent");

    const enabledClientsHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["clients", "vendors"],
        initialTab: "clients",
        rentalBillEnabled: true,
      }),
    );
    expect(enabledClientsHtml).toContain("Property no.");
    expect(enabledClientsHtml).toContain("Monthly rent");
    expect(enabledClientsHtml).toContain("C63");

    const enabledVendorsHtml = renderToString(
      createElement(MaintainImportWorkspace, {
        allowedTabs: ["clients", "vendors"],
        initialTab: "vendors",
        rentalBillEnabled: true,
      }),
    );
    expect(enabledVendorsHtml).not.toContain("Property no.");
    expect(enabledVendorsHtml).not.toContain("Monthly rent");
  });
});
