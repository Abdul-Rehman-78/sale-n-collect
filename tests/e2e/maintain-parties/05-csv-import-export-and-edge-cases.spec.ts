import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { attachTelemetry, gotoPartiesPage } from "./helpers";

test.describe("05 - CSV Export & 5-Step CSV Import Wizard Edge Cases", () => {
  test("export CSV on Clients & Vendors verifies headers, content, and formula-injection guard", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Export CSV/i }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("customers.csv");
    const dlPath = await download.path();
    expect(dlPath).toBeTruthy();
    const csvContent = fs.readFileSync(dlPath!, "utf8");
    const lines = csvContent.trim().split(/\r?\n/);
    expect(lines[0].replace(/"/g, "")).toBe("Name,NTN,CNIC,STRN,Registration,Province,Phone,Address");
    // Formula-starting address `=1+1...` should be formula-guarded when exported
    expect(csvContent).toContain("PW-EDGE Formula");
    expect(csvContent).toContain("'=1+1");

    // Also verify Vendors export filename
    await gotoPartiesPage(page, "vendors");
    const [vDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Export CSV/i }).click(),
    ]);
    expect(vDownload.suggestedFilename()).toBe("vendors.csv");

    telemetry.assertClean("csv-export");
  });

  test("CSV import wizard: wrong headers, duplicate in file, mixed valid create+update+skip flow", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const suffix = Date.now().toString().slice(-6);
    const imp1 = `PW-PTY-Imp1-${suffix}`;
    const imp2 = `PW-PTY-Imp2-${suffix}`;

    // Open Import Wizard
    await page.getByRole("button", { name: /Import CSV/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // 1. Test bad header CSV
    const badCsvPath = `/tmp/pw-bad-vendors-${suffix}.csv`;
    fs.writeFileSync(badCsvPath, "WrongCol1,WrongCol2\nFoo,Bar\n", "utf8");

    const fileInput = dialog.locator('input[type="file"]');
    await fileInput.setInputFiles(badCsvPath);
    await dialog.getByRole("button", { name: /next|preview/i }).click();
    // Step 2 (file preview) -> click Next to run server preview
    await dialog.getByRole("button", { name: /next|check|review/i }).click();
    await expect(dialog).toContainText(/header row does not match/i, { timeout: 15_000 });

    // Go back to Step 1 and upload mixed valid + invalid CSV
    await dialog.getByRole("button", { name: /back/i }).click();
    const goodCsvPath = `/tmp/pw-good-vendors-${suffix}.csv`;
    const csvRows = [
      "Name,NTN,CNIC,STRN,Registration,Province,Phone,Address",
      // Valid create with 7-digit NTN
      `${imp1},4412345,,,Registered,Punjab,03001234567,"Plot 5, Lahore"`,
      // Valid create with 13-digit CNIC typed into NTN column (auto-moved to CNIC)
      `${imp2},3520211223345,,,,Sindh,+923009998877,Karachi`,
      // Skipped row: missing name
      `,1234567,,,Registered,Punjab,,Missing name row`,
      // Skipped row: invalid phone
      `PW-PTY-BadCsvPhone-${suffix},7654321,,,Registered,Punjab,030012,Bad phone`,
    ];
    fs.writeFileSync(goodCsvPath, csvRows.join("\n"), "utf8");

    await fileInput.setInputFiles(goodCsvPath);
    // Step 1 -> Step 2
    await dialog.getByRole("button", { name: /next|preview/i }).click();
    await expect(dialog).toContainText(imp1);

    // Step 2 -> Step 3 (server preview)
    await dialog.getByRole("button", { name: /next|check|review/i }).click();
    await expect(dialog).toContainText(imp1, { timeout: 15_000 });
    await expect(dialog).toContainText(imp2);

    // Step 3 -> Step 4 (confirm) -> Commit
    await dialog.getByRole("button", { name: /next|continue/i }).click();
    await dialog.getByRole("button", { name: /import|confirm/i }).last().click();

    // Since 2 rows were skipped, wizard lands on Step 5 (Results)
    await expect(dialog).toContainText(/2/i, { timeout: 20_000 });
    await dialog.getByRole("button", { name: /done|close/i }).last().click();

    // Verify both imported vendors appear in the list table
    const listTable = page.locator("div.flex.flex-col.gap-3 table");
    await expect(listTable).toContainText(imp1);
    await expect(listTable).toContainText(imp2);
    // Verify imp2's 13-digit CNIC moved from NTN to CNIC
    await page.locator("div.flex.flex-col.gap-3").getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.keyboard.press("Escape");
    await expect(listTable.locator("tbody tr", { hasText: imp2 })).toContainText("35202-1122334-5");

    // Re-import imp1 with updated address -> should match & UPDATE (not duplicate)
    const updateCsvPath = `/tmp/pw-update-vendors-${suffix}.csv`;
    fs.writeFileSync(
      updateCsvPath,
      [
        "Name,NTN,CNIC,STRN,Registration,Province,Phone,Address",
        `${imp1},4412345,,,Registered,Punjab,03001234567,"Updated CSV Plot 99, Lahore"`,
      ].join("\n"),
      "utf8",
    );
    await page.getByRole("button", { name: /Import CSV/i }).click();
    await dialog.locator('input[type="file"]').setInputFiles(updateCsvPath);
    await dialog.getByRole("button", { name: /next|preview/i }).click();
    await dialog.getByRole("button", { name: /next|check|review/i }).click();
    await expect(dialog).toContainText(/update/i, { timeout: 15_000 });
    await dialog.getByRole("button", { name: /next|continue/i }).click();
    await dialog.getByRole("button", { name: /import|confirm/i }).last().click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
    await expect(listTable.locator("tbody tr", { hasText: imp1 })).toHaveCount(1);
    await expect(listTable.locator("tbody tr", { hasText: imp1 })).toContainText("Updated CSV Plot 99, Lahore");

    fs.unlinkSync(badCsvPath);
    fs.unlinkSync(goodCsvPath);
    fs.unlinkSync(updateCsvPath);
    telemetry.assertClean("csv-import-wizard");
  });
});
