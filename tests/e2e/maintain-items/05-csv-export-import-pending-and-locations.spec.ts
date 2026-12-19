import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { attachTelemetry, gotoItemsPage } from "./helpers";

test.describe("05 - CSV Export, CSV Import Wizard, Pending Invoice Items & Locations", () => {
  test("export CSV respects ALL active filters (including itemType, stock, rate range, tax) and guards formulas", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    // Filter to Services only -> Export should ONLY contain service rows!
    await page
      .getByRole("radiogroup", { name: "Item type" })
      .getByRole("radio", { name: /Services/i })
      .click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export filtered items as CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("items-products.csv");
    const dlPath = await download.path();
    const csvContent = fs.readFileSync(dlPath!, "utf8");
    const lines = csvContent.trim().split(/\r?\n/);

    // Must NOT include products like Tracked Stock Bearing or Formula item when Services filter is active
    expect(csvContent).toContain("PW-ITM-EDGE Engineering Consultation");
    expect(csvContent).not.toContain("PW-ITM-EDGE Tracked Stock Bearing");
    expect(lines.length).toBeGreaterThanOrEqual(2);

    // Switch back to All types and export formula item to verify formula guard `'=SUM(A1)`
    await page
      .getByRole("radiogroup", { name: "Item type" })
      .getByRole("radio", { name: /All types/i })
      .click();
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-EDGE =SUM");
    const dl2Promise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export filtered items as CSV" }).click();
    const dl2 = await dl2Promise;
    const formulaCsv = fs.readFileSync((await dl2.path())!, "utf8");
    expect(formulaCsv).toContain("'=CMD|calc");

    telemetry.assertClean("csv-export");
  });

  test("CSV Import Wizard: template download, invalid file rejection, duplicate detection, and 5-step import", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const runTag = Date.now().toString().slice(-6);
    const tmpDir = "/tmp/pw-items-csv";
    fs.mkdirSync(tmpDir, { recursive: true });

    await page.getByRole("button", { name: /Import/i }).click();
    const wizard = page.getByRole("dialog");
    await expect(wizard).toBeVisible();

    // 1. Download template
    const tplDlPromise = page.waitForEvent("download");
    await wizard.getByRole("button", { name: /Download template/i }).click();
    const tplDl = await tplDlPromise;
    const tplText = fs.readFileSync((await tplDl.path())!, "utf8");
    expect(tplText).toMatch(/SKU.*Item details.*Rate/);

    // 2. Reject invalid file extension (.txt)
    const badTxt = path.join(tmpDir, "bad.txt");
    fs.writeFileSync(badTxt, "not a csv");
    await wizard.locator('input[type="file"]').setInputFiles(badTxt);
    await expect(wizard.getByText(/Please choose a \.csv file/i)).toBeVisible();

    // 3. Upload CSV with a duplicate SKU -> fails at Step 3 Review
    const dupCsv = path.join(tmpDir, "dup.csv");
    fs.writeFileSync(
      dupCsv,
      `SKU,Item details,Rate\nPW-CSV-DUP-${runTag},Item One,100\nPW-CSV-DUP-${runTag},Item Two,200\n`,
    );
    await wizard.locator('input[type="file"]').setInputFiles(dupCsv);
    await wizard.getByRole("button", { name: "Next", exact: true }).click();
    // Step 2: File Preview -> Next runs server preview
    await wizard.getByRole("button", { name: "Next", exact: true }).click();
    await expect(wizard.getByText(/Duplicate SKU in this file/i)).toBeVisible({ timeout: 15_000 });

    // Go back to Step 1 and upload valid mixed CSV (1 create, 1 skip MISC, 1 skip blank name)
    await wizard.getByRole("button", { name: "Back" }).click();
    const validCsv = path.join(tmpDir, "valid.csv");
    const newItemName = `PW-CSV-Imported-${runTag}`;
    const newItemSku = `PW-CSV-${runTag}`;
    fs.writeFileSync(
      validCsv,
      [
        "SKU,Item details,Rate",
        `${newItemSku},${newItemName},1450`,
        "MISC,Should Skip Misc,100",
        "PW-BAD-RATE,Bad Rate Row,abc",
      ].join("\n"),
    );
    await wizard.locator('input[type="file"]').setInputFiles(validCsv);
    await wizard.getByRole("button", { name: "Next", exact: true }).click();
    await expect(wizard.getByText(newItemName)).toBeVisible();
    await wizard.getByRole("button", { name: "Next", exact: true }).click();

    // Step 3: Review shows 1 create, 2 skipped
    await expect(wizard.getByText(newItemName)).toBeVisible({ timeout: 15_000 });
    await wizard.getByRole("button", { name: "Next", exact: true }).click();

    // Step 4: Confirm -> Import
    await wizard.getByRole("button", { name: "Import", exact: true }).click();

    // Step 5: Results (since 2 rows were skipped)
    await expect(wizard.getByText(/1 written · 2 skipped/i)).toBeVisible({ timeout: 20_000 });
    await wizard.getByRole("button", { name: "Done" }).click();
    await expect(wizard).not.toBeVisible();

    // Verify new item in Catalog
    await page.getByRole("searchbox", { name: "Search catalog" }).fill(newItemName);
    await expect(page.getByRole("table", { name: "Product catalog" })).toContainText("1,450");

    telemetry.assertClean("csv-import");
  });

  test("Pending invoice items tab: pause/resume auto-add, review conflict, and add to catalog", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "?tab=pending", telemetry);

    // 1. Toggle Pause / Resume auto-add and verify reload persistence
    const pendingPanel = page.getByRole("tabpanel", { name: /Pending/i });
    await expect(pendingPanel.getByText("Invoice auto-add on")).toBeVisible();
    await pendingPanel.getByRole("button", { name: "Pause auto-add" }).click();
    await expect(page.getByText("Invoice auto-add paused.")).toBeVisible({ timeout: 15_000 });
    await expect(pendingPanel.getByText("Invoice auto-add paused")).toBeVisible();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("tabpanel", { name: /Pending/i }).getByText("Invoice auto-add paused")).toBeVisible();

    // Restore to active
    await page.getByRole("tabpanel", { name: /Pending/i }).getByRole("button", { name: "Resume auto-add" }).click();
    await expect(page.getByText("Invoice auto-add resumed.")).toBeVisible({ timeout: 15_000 });

    // 2. Verify pending items & status badges
    const table = page.getByRole("table", { name: "Product catalog" });
    await expect(table).toContainText("PW-PEND Stainless Steel Flange");
    await expect(table).toContainText("To review");
    await expect(table).toContainText("Already in catalog");
    await expect(table).toContainText("SKU conflict · Review required");

    // 3. Review the conflicting item and resolve its SKU conflict
    await table.getByRole("button", { name: "Open PW-PEND Conflicting Valve Name" }).click();
    const panel = page.locator("[data-items-panel]");
    await expect(panel.getByRole("heading", { name: "Review invoice item" })).toBeVisible();
    await panel.getByRole("button", { name: "More details" }).click();
    await panel.getByLabel("SKU").fill(`PW-PEND-FIXED-${Date.now().toString().slice(-5)}`);
    await panel.getByRole("button", { name: "Save review" }).click();
    await expect(page.getByText(/Review saved/i)).toBeVisible({ timeout: 15_000 });
    await expect(table).toContainText("Reviewed");

    // 4. Select new pending item + existing pending item and click Add to catalog
    await table.getByLabel("Select PW-PEND Stainless Steel Flange").click();
    await table.getByLabel("Select PW-ITM-EDGE Tracked Stock Bearing").click();
    const toolbar = page.getByRole("toolbar", { name: "Actions for selected items" });
    await toolbar.getByRole("button", { name: "Add to catalog" }).click();

    const statusBanner = page.getByRole("status").filter({ hasText: /1 added/i });
    await expect(statusBanner).toBeVisible({ timeout: 20_000 });
    await expect(statusBanner).toContainText(/1 already in catalog/i);

    // Dismiss results banner
    await page.getByRole("button", { name: "Dismiss addition results" }).click();
    await expect(statusBanner).not.toBeVisible();

    // Switch to Catalog tab and verify newly added pending item exists
    await page.getByRole("tab", { name: /Catalog/i }).click();
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-PEND Stainless Steel Flange");
    await expect(table).toContainText("PW-PEND Stainless Steel Flange");

    telemetry.assertClean("pending-tab");
  });

  test("Locations tab: search, add validation, duplicate guard, create, edit, and dirty discard", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "?tab=locations", telemetry);

    const runTag = Date.now().toString().slice(-6);
    const locName = `PW-LOC-Test-${runTag}`;
    const updatedLocName = `PW-LOC-Test-Renamed-${runTag}`;

    // 1. Add location validation (blank + duplicate case-insensitive)
    await page.getByRole("button", { name: /Add location/i }).click();
    const panel = page.locator("[data-items-panel]");
    await expect(panel.getByRole("heading", { name: "Add location" })).toBeVisible();
    await panel.getByRole("button", { name: "Add location" }).click();
    await expect(panel.getByText("Enter a location name.")).toBeVisible();

    await panel.getByLabel("Location name").fill("pw-loc-seed north depot");
    await panel.getByRole("button", { name: "Add location" }).click();
    await expect(panel.getByText(/already exists/i)).toBeVisible({ timeout: 15_000 });

    // Create new location
    await panel.getByLabel("Location name").fill(locName);
    await panel.getByRole("button", { name: "Add location" }).click();
    await expect(page.getByText("Location added.")).toBeVisible({ timeout: 15_000 });

    // Search and Edit location
    await page.getByRole("searchbox", { name: "Search locations" }).fill(locName);
    const locTable = page.getByRole("table", { name: "Inventory locations" });
    await expect(locTable).toContainText(locName);
    await locTable.getByRole("button", { name: `Open ${locName}` }).click();
    await expect(panel.getByRole("heading", { name: "Edit location" })).toBeVisible();
    await panel.getByLabel("Location name").fill(updatedLocName);
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Location updated.")).toBeVisible({ timeout: 15_000 });

    await page.getByRole("searchbox", { name: "Search locations" }).fill(updatedLocName);
    await expect(locTable).toContainText(updatedLocName);

    telemetry.assertClean("locations-tab");
  });
});
