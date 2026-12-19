import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/collections/import",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/language-provider", () => ({
  useI18n: () => ({
    locale: "en",
    t: (key: string, params?: Record<string, string>) => {
      const map: Record<string, string> = {
        "import.wizard.title": "Import CSV",
        "import.wizard.dropAria": "Upload CSV file",
        "import.wizard.dropTitle": "Drop your CSV file here",
        "import.wizard.dropTitleSpreadsheet": "Drop your CSV or Excel file here",
        "import.wizard.maxSizeSpreadsheet": "CSV or .xlsx · up to {size}",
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

vi.mock("@/actions/collections-import", () => ({
  commitCollectionsImport: vi.fn(),
  listCollectionImportBatches: vi.fn(async () => []),
  rollbackCollectionImportBatch: vi.fn(),
}));

vi.mock("@/actions/collections-recurring-import", () => ({
  previewRecurringPlansCsv: vi.fn(),
  commitRecurringPlansCsv: vi.fn(),
}));

vi.mock("@/actions/collections-recurring", () => ({
  generateRecurringInvoiceForPlan: vi.fn(),
  setRecurringPlanStatus: vi.fn(),
}));

import ImportLoading from "@/app/(erp)/collections/import/loading";
import { CollectionsImportWorkspace } from "@/components/collections/collections-import-workspace";
import { RecurringInvoicingWorkspace } from "@/components/collections/recurring/recurring-invoicing-workspace";
import {
  ImportConfirmSummary,
  ImportResultsHero,
  ImportReviewTable,
  ImportStatTiles,
  ImportTemplatePanel,
} from "@/components/import/inventory-csv-import-ui";
import { COLLECTIONS_IMPORT_SAMPLE_ROWS, collectionsImportTemplateHeaders } from "@/lib/collections/csv";

describe("Collections bulk import UI/UX parity with Maintain CSV import", () => {
  it("renders redesigned skeleton in loading.tsx", () => {
    const html = renderToString(createElement(ImportLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading import"');
    expect(html).toContain("grid-cols-5");
    expect(html).toContain("rounded-[22px]");
  });

  it("preserves Maintain items defaults on shared ImportTemplatePanel, tiles, table, and hero", () => {
    const tplHtml = renderToString(
      createElement(ImportTemplatePanel, {
        headers: ["SKU", "Item details", "Rate"],
        rows: [["SKU-001", "Example product A", "1000"], ["", "Example product C", "500"]],
        onDownload: vi.fn(),
      }),
    );
    expect(tplHtml).toContain("Your file should look like this");
    expect(tplHtml).toContain("auto-generated");
    expect(tplHtml).toContain("No SKU on a row? We generate one for you.");

    const reviewHtml = renderToString(
      createElement(ImportReviewTable, {
        rows: [
          { kind: "party_item", key: "r1", row: 2, name: "Bolt", sku: "SKU-1", action: "create" },
          { kind: "party_item", key: "r2", row: 3, name: "Nut", action: "update" },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(reviewHtml).toContain("Search SKU or item");
    expect(reviewHtml).toContain("Updates");
    expect(reviewHtml).toContain("Item details");

    const heroHtml = renderToString(
      createElement(ImportResultsHero, {
        written: 4,
        skipped: 1,
        maintainHref: "/maintain/items",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
      }),
    );
    expect(heroHtml).toContain("items are");
    expect(heroHtml).toContain("in your catalog");
    expect(heroHtml).toContain("View in Items");
  });

  it("renders Collections template panel with scrollable semantic table and required/optional tags", () => {
    const html = renderToString(
      createElement(ImportTemplatePanel, {
        headers: collectionsImportTemplateHeaders(),
        rows: COLLECTIONS_IMPORT_SAMPLE_ROWS,
        onDownload: vi.fn(),
        requiredHeaders: ["Party name", "Amount (PKR)"],
        emptyCellText: "leave blank",
        scrollable: true,
        notes: [
          "Party name and amount (PKR) are required; other fields are optional.",
          "Leave CNIC or NTN blank to omit it, or enter a 7-digit NTN or 13-digit CNIC.",
        ],
      }),
    );
    expect(html).toContain('role="region"');
    expect(html).toContain("<table");
    expect(html).toContain("Party name");
    expect(html).toContain("Amount (PKR)");
    expect(html).toContain("CNIC or NTN");
    expect(html).toContain("leave blank");
    expect(html).toContain("required");
    expect(html).toContain("optional");
  });

  it("renders Collections stat tiles, review table, confirm summary, and results hero", () => {
    const tilesHtml = renderToString(
      createElement(ImportStatTiles, { create: 5, update: 0, skip: 1, warnings: 2, mode: "collections" }),
    );
    expect(tilesHtml).toContain("New records");
    expect(tilesHtml).toContain("Added to collections");
    expect(tilesHtml).toContain("Warnings");
    expect(tilesHtml).toContain("Check contact info");
    expect(tilesHtml).not.toContain("Updates");

    const tableWithSkipHtml = renderToString(
      createElement(ImportReviewTable, {
        mode: "collections",
        rows: [
          {
            kind: "party_item",
            key: "c1",
            row: 2,
            name: "Alpha Traders (Pvt) Ltd",
            amount: "250,000",
            action: "create",
            reason: "Phone is not a valid Pakistan mobile number.",
          },
          {
            kind: "party_item",
            key: "c2",
            row: 3,
            name: "Bad Row",
            amount: "0",
            action: "skip",
            reason: "Amount must be a positive number.",
          },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(tableWithSkipHtml).toContain("Search party or amount");
    expect(tableWithSkipHtml).toContain("Party name");
    expect(tableWithSkipHtml).toContain("Amount (PKR)");
    expect(tableWithSkipHtml).toContain("Bad Row");
    expect(tableWithSkipHtml).toContain("Amount must be a positive number.");
    expect(tableWithSkipHtml).not.toContain(">SKU<");
    expect(tableWithSkipHtml).not.toContain(">Updates<");

    const cleanTableHtml = renderToString(
      createElement(ImportReviewTable, {
        mode: "collections",
        rows: [
          {
            kind: "party_item",
            key: "c1",
            row: 2,
            name: "Alpha Traders (Pvt) Ltd",
            amount: "250,000",
            action: "create",
            reason: "Phone is not a valid Pakistan mobile number.",
          },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(cleanTableHtml).toContain("Alpha Traders (Pvt) Ltd");
    expect(cleanTableHtml).toContain("250,000");
    expect(cleanTableHtml).toContain("Phone is not a valid Pakistan mobile number.");
    expect(cleanTableHtml).toContain("text-amber-700");

    const confirmHtml = renderToString(
      createElement(ImportConfirmSummary, { create: 5, update: 0, skip: 1, warnings: 2, mode: "collections" }),
    );
    expect(confirmHtml).toContain("5 rows will be saved to collections.");

    const heroHtml = renderToString(
      createElement(ImportResultsHero, {
        written: 5,
        skipped: 1,
        maintainHref: "/collections/receivables",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
        mode: "collections",
      }),
    );
    expect(heroHtml).toContain("receivables are");
    expect(heroHtml).toContain("in collections");
    expect(heroHtml).toContain("View in Receivables");
    expect(heroHtml).toContain("Saved to collections");
  });

  it("renders CollectionsImportWorkspace with Maintain-style wizard, tabs, and recent batches", () => {
    const html = renderToString(
      createElement(CollectionsImportWorkspace, {
        canCommit: true,
        canManage: true,
        initialBatches: [
          {
            id: "b1",
            tenantId: "t1",
            fileName: "MAB-collections-import.csv",
            uploadedBy: "u1",
            totalRows: 10,
            validRows: 9,
            errorRows: 1,
            status: "done",
            errorReport: "row,customer_name,monthly_amount,errors\r\n2,Bad Co,100,Missing customer",
            createdAt: "2026-06-11T00:00:00.000Z",
            canRollback: true,
          },
          {
            id: "b2",
            tenantId: "t1",
            fileName: "old-batch.csv",
            uploadedBy: "u1",
            totalRows: 5,
            validRows: 5,
            errorRows: 0,
            status: "rolled_back",
            errorReport: "",
            createdAt: "2026-06-10T00:00:00.000Z",
            canRollback: false,
          },
        ],
      }),
    );
    expect(html).toContain("Import from CSV");
    expect(html).toContain("Manual");
    expect(html).toContain("Recurring Plans");
    expect(html).toContain("Import receivables");
    expect(html).toContain('aria-label="Import progress"');
    expect(html).toContain("Drop your CSV or Excel file here");
    expect(html).toContain("Browse files");
    expect(html).toContain(".csv or .xlsx");
    expect(html).toContain("UTF-8");
    expect(html).toContain("Your file should look like this");
    expect(html).toContain("No file selected yet");
    expect(html).toContain("Continue");
    expect(html).toContain("Recent batches");
    expect(html).toContain("MAB-collections-import.csv");
    expect(html).toContain("11 Jun 2026");
    expect(html).toContain("Errors CSV");
    expect(html).toContain("Rolled back");
    expect(html).toContain("Rollback");
  });

  it("renders Recurring Plans tab on CollectionsImportWorkspace and Import link on RecurringInvoicingWorkspace", () => {
    const importHtml = renderToString(
      createElement(CollectionsImportWorkspace, {
        initialBatches: [],
        initialEntry: "recurring",
        canCommit: true,
        canManage: true,
        canViewRecurring: true,
        canManageRecurring: true,
      }),
    );
    expect(importHtml).toContain("Import recurring plans");
    expect(importHtml).toContain("Drop your CSV or Excel file here");
    expect(importHtml).toContain("Your file should look like this");
    expect(importHtml).toContain("leave blank");
    expect(importHtml).toContain("Customer name");
    expect(importHtml).toContain("Billing day");
    expect(importHtml).toContain("No file selected yet");
    expect(importHtml).toContain("Continue");
    expect(importHtml).not.toContain("Skip existing plans (Recommended)");

    const hiddenTabHtml = renderToString(
      createElement(CollectionsImportWorkspace, {
        initialBatches: [],
        initialEntry: "recurring",
        canCommit: true,
        canViewRecurring: false,
      }),
    );
    expect(hiddenTabHtml).not.toContain("Recurring Plans");
    expect(hiddenTabHtml).toContain("Import receivables");

    const tilesHtml = renderToString(
      createElement(ImportStatTiles, {
        create: 3,
        update: 2,
        skip: 1,
        warnings: 1,
        mode: "recurring_plans",
      }),
    );
    expect(tilesHtml).toContain("New plans");
    expect(tilesHtml).toContain("Updates");
    expect(tilesHtml).toContain("1 row has a warning");

    const reviewHtml = renderToString(
      createElement(ImportReviewTable, {
        mode: "recurring_plans",
        rows: [
          {
            kind: "party_item",
            key: "r1",
            row: 2,
            name: "Alpha Traders (Pvt) Ltd",
            subtitle: "Collections · Monthly Retainership Fee · 5th of month",
            amount: "25,000",
            action: "update",
            reason: "Amount Rs 20,000 → Rs 25,000",
            warning: "Already billed for November 2026 — changes apply to future invoices only.",
          },
        ],
        localizeReason: (r) => r,
      }),
    );
    expect(reviewHtml).toContain("Search customer, service, or amount");
    expect(reviewHtml).toContain("Monthly (PKR)");
    expect(reviewHtml).toContain("Amount Rs 20,000 → Rs 25,000");
    expect(reviewHtml).toContain("Already billed for November 2026");

    const confirmHtml = renderToString(
      createElement(ImportConfirmSummary, {
        create: 3,
        update: 2,
        skip: 1,
        warnings: 0,
        mode: "recurring_plans",
      }),
    );
    expect(confirmHtml).toContain("3 new plans will be created and 2 existing plans will be updated.");

    const heroHtml = renderToString(
      createElement(ImportResultsHero, {
        written: 5,
        skipped: 1,
        maintainHref: "/collections/recurring?tab=plans",
        onViewItems: vi.fn(),
        onDone: vi.fn(),
        mode: "recurring_plans",
      }),
    );
    expect(heroHtml).toContain("recurring plans are");
    expect(heroHtml).toContain("View in Recurring Invoicing");
    expect(heroHtml).toContain("Saved to recurring plans");

    const recurringHtml = renderToString(
      createElement(RecurringInvoicingWorkspace, {
        canBulkImport: true,
        initialData: {
          schemaReady: true,
          today: "2026-11-27",
          currentMonth: "2026-11",
          currentMonthLabel: "November 2026",
          summary: {
            schemaReady: true,
            currentMonth: "2026-11",
            currentMonthLabel: "November 2026",
            activeCount: 0,
            pausedCount: 0,
            cancelledCount: 0,
            dueCount: 0,
            dueAmount: 0,
            flaggedDueCount: 0,
            upcoming30Count: 0,
            upcoming7Count: 0,
            upcoming7Amount: 0,
            pendingFbrCount: 0,
            monthlyRecurringTotal: 0,
          },
          dueQueue: [],
          upcoming: [],
          plans: [],
          customers: [],
          catalogServices: [],
          collectionServiceSuggestions: [],
          capabilities: {
            canManage: true,
            canGenerate: true,
            canFiscalizeDirect: true,
          },
        },
      }),
    );
    expect(recurringHtml).toContain("Import");
    expect(recurringHtml).toContain("/collections/import?tab=recurring");
  });
});
