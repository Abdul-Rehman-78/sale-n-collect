import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/purchases/import",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/language-provider", () => ({
  EnglishOnlyContent: ({ children }: { children: React.ReactNode }) => children,
  useI18n: () => ({
    locale: "en",
    t: (key: string, params?: Record<string, string>) => {
      const map: Record<string, string> = {
        "import.wizard.dropAria": "Upload CSV file",
        "import.wizard.dropTitle": "Drop your CSV file here",
        "import.wizard.dropHint": "or click to browse",
        "import.wizard.dropActive": "Drop to upload",
        "import.wizard.changeFile": "Choose a different file",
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

vi.mock("@/actions/sales-spreadsheet-import", () => ({
  readSalesSpreadsheetGrid: vi.fn(),
  previewSalesSpreadsheet: vi.fn(),
}));

vi.mock("@/actions/purchase-imports", () => ({
  uploadPurchaseImport: vi.fn(),
  retryPurchaseImport: vi.fn(),
  getPurchaseImportStatuses: vi.fn(async () => []),
}));

import PurchaseImportLoading from "@/app/(erp)/purchases/import/loading";
import SaleImportLoading from "@/app/(erp)/sales/import/loading";
import { DocumentImportWorkspace } from "@/components/import/document-import-workspace";
import {
  ImportConfirmSummary,
  ImportResultsHero,
  ImportReviewTable,
  ImportStatTiles,
} from "@/components/import/inventory-csv-import-ui";

describe("Unified Sales & Purchases Import Document UI/UX parity with Maintain Import", () => {
  it("renders the redesigned Maintain-style loading skeleton on both /sales/import and /purchases/import", () => {
    const saleHtml = renderToString(createElement(SaleImportLoading));
    expect(saleHtml).toContain('role="status"');
    expect(saleHtml).toContain('aria-label="Loading sales import"');
    expect(saleHtml).toContain("grid-cols-5");
    expect(saleHtml).toContain("rounded-[22px]");

    const purchaseHtml = renderToString(createElement(PurchaseImportLoading));
    expect(purchaseHtml).toContain('role="status"');
    expect(purchaseHtml).toContain('aria-label="Loading purchase import"');
    expect(purchaseHtml).toContain("grid-cols-5");
    expect(purchaseHtml).toContain("rounded-[22px]");
  });

  it("renders all four Sales import tabs, shared dropzone, template panel, and recent imports", () => {
    const html = renderToString(
      createElement(DocumentImportWorkspace, {
        module: "sale",
        initialTab: "sale_invoice",
        rows: [],
        setup: { ready: true, message: "" },
        canUpload: true,
      }),
    );
    expect(html).toContain("Import sale invoices");
    expect(html).toContain(">Sale Invoice<");
    expect(html).toContain(">Sale Order<");
    expect(html).toContain(">Delivery Challan<");
    expect(html).toContain(">Quotation<");
    expect(html).toContain("Customer name");
    expect(html).toContain('aria-label="Import progress"');
    expect(html).toContain("Drop your file here");
    expect(html).toContain("Browse files");
    expect(html).toContain("Your Excel file should look like this");
    expect(html).toContain("No file selected yet");
    expect(html).toContain("Continue");
    expect(html).toContain("Recent imports");

    const orderHtml = renderToString(
      createElement(DocumentImportWorkspace, {
        module: "sale",
        initialTab: "sale_order",
        rows: [],
        setup: { ready: true, message: "" },
        canUpload: true,
      }),
    );
    expect(orderHtml).toContain("Import sale orders");
  });

  it("renders all three Purchases import tabs, vendor template panel, equal-height dropzone, and recent imports", () => {
    const html = renderToString(
      createElement(DocumentImportWorkspace, {
        module: "purchase",
        initialTab: "purchase_invoice",
        rows: [],
        setup: { ready: true, message: "" },
        canUpload: true,
      }),
    );
    expect(html).toContain("Import purchase invoices");
    expect(html).toContain(">Purchase Invoice<");
    expect(html).toContain(">Purchase Order<");
    expect(html).toContain(">Goods Receipt (GRN)<");
    expect(html).toContain("Vendor name");
    expect(html).toContain("Example vendor");
    expect(html).toContain('aria-label="Import progress"');
    expect(html).toContain("Drop your file here");
    expect(html).toContain("Browse files");
    expect(html).toContain("Your Excel file should look like this");
    expect(html).toContain("No file selected yet");
    expect(html).toContain("Continue");
    expect(html).toContain("Recent imports");

    const grnHtml = renderToString(
      createElement(DocumentImportWorkspace, {
        module: "purchase",
        initialTab: "goods_receipt",
        rows: [],
        setup: { ready: true, message: "" },
        canUpload: true,
      }),
    );
    expect(grnHtml).toContain("Import goods receipts");
  });

  it("reuses shared ImportStatTiles, ImportReviewTable, ImportConfirmSummary, and ImportResultsHero for sales and purchase modes", () => {
    const purchaseTilesHtml = renderToString(
      createElement(ImportStatTiles, {
        mode: "purchase_invoice",
        create: 2,
        update: 0,
        skip: 1,
        linesCount: 5,
        newClientsCount: 1,
        readyRowsCount: 3,
      }),
    );
    expect(purchaseTilesHtml).toContain("Ready to import");
    expect(purchaseTilesHtml).toContain("Draft purchase invoices");
    expect(purchaseTilesHtml).toContain("Line items");
    expect(purchaseTilesHtml).toContain("Across 3 rows");
    expect(purchaseTilesHtml).toContain("New vendors");
    expect(purchaseTilesHtml).toContain("Added to directory");
    expect(purchaseTilesHtml).toContain("Needs a fix");

    const reviewWithSkipHtml = renderToString(
      createElement(ImportReviewTable, {
        mode: "purchase_invoice",
        rows: [
          {
            kind: "party_item",
            key: "r1",
            row: 2,
            name: "Airflow Co",
            subtitle: "NTN 2046004 · 2026-10-24 · Industrial fan",
            amount: "3,540",
            action: "create",
            reason: "Draft #1 · Existing vendor (1 line)",
          },
          {
            kind: "party_item",
            key: "r2",
            row: 3,
            name: "Bad Vendor",
            subtitle: "2026-10-24 · Pipe",
            action: "skip",
            reason: "Vendor NTN must be 7 digits.",
          },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(reviewWithSkipHtml).toContain("Search vendor, NTN, or item");
    expect(reviewWithSkipHtml).toContain("Est. total (PKR)");
    expect(reviewWithSkipHtml).toContain("Bad Vendor");
    expect(reviewWithSkipHtml).toContain("Vendor NTN must be 7 digits.");
    expect(reviewWithSkipHtml).not.toContain(">Updates<");

    const cleanReviewHtml = renderToString(
      createElement(ImportReviewTable, {
        mode: "purchase_invoice",
        rows: [
          {
            kind: "party_item",
            key: "r1",
            row: 2,
            name: "Airflow Co",
            subtitle: "NTN 2046004 · 2026-10-24 · Industrial fan",
            amount: "3,540",
            action: "create",
            reason: "Draft #1 · Existing vendor (1 line)",
          },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(cleanReviewHtml).toContain("Airflow Co");
    expect(cleanReviewHtml).toContain("3,540");
    expect(cleanReviewHtml).toContain("Draft #1");

    const purchaseConfirmHtml = renderToString(
      createElement(ImportConfirmSummary, {
        mode: "purchase_order",
        create: 2,
        update: 0,
        skip: 1,
        linesCount: 4,
        newClientsCount: 1,
        readyRowsCount: 3,
      }),
    );
    expect(purchaseConfirmHtml).toContain("2 draft purchase orders (4 line items) will be created.");
    expect(purchaseConfirmHtml).toContain("1 new vendor will be added to your directory.");
    expect(purchaseConfirmHtml).toContain("1 skipped rows stay out.");

    const purchaseHeroHtml = renderToString(
      createElement(ImportResultsHero, {
        mode: "purchase_invoice",
        written: 2,
        skipped: 1,
        createdLinks: [
          { number: "PI-0010", href: "/docs/purchase_invoice/PI-0010", subtitle: "Airflow Co · 2 rows" },
        ],
        lines: [{ key: "skip-4", text: "Row 4: Sample row was left in the file." }],
        maintainHref: "/docs/purchase_invoice",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
      }),
    );
    expect(purchaseHeroHtml).toContain("purchase invoices are");
    expect(purchaseHeroHtml).toContain("ready as drafts");
    expect(purchaseHeroHtml).toContain("View in Purchase Invoices");
    expect(purchaseHeroHtml).toContain("PI-0010");
    expect(purchaseHeroHtml).toContain("/docs/purchase_invoice/PI-0010");
    expect(purchaseHeroHtml).toContain("Created drafts &amp; skipped rows");
    expect(purchaseHeroHtml).toContain("Row 4: Sample row was left in the file.");
  });
});
