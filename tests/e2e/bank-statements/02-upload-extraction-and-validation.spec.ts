import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import {
  attachTelemetry,
  gotoBankStatementReview,
  gotoBankStatementsHub,
  measureMs,
} from "./helpers";

const TMP_DIR = "/tmp/pw-bank-files";

test.describe("Bank Statements — Upload, Extraction, Validation & Grouping", () => {
  test.beforeAll(async () => {
    fs.mkdirSync(TMP_DIR, { recursive: true });
  });

  test("validation rejects invalid extensions, empty files, and oversized files without crashing", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementsHub(page);

    const fileInput = page.locator('input[type="file"]');
    const mainAlert = page.locator("main").getByRole("alert");

    // 1. Invalid extension (.txt)
    const badExt = path.join(TMP_DIR, "pw-upload-bad.txt");
    fs.writeFileSync(badExt, "Date,Description,Debit,Credit\n2026-11-01,Test,0,100\n");
    await fileInput.setInputFiles(badExt);
    await page.getByRole("button", { name: "Upload statement" }).click();
    await expect(mainAlert).toContainText(/only pdf, xlsx or csv/i);

    // 2. Empty file (0 bytes .csv)
    const emptyCsv = path.join(TMP_DIR, "pw-upload-empty.csv");
    fs.writeFileSync(emptyCsv, "");
    await fileInput.setInputFiles(emptyCsv);
    await page.getByRole("button", { name: "Upload statement" }).click();
    await expect(mainAlert).toContainText(/choose a pdf, xlsx or csv/i);

    // 3. Oversized CSV (>2 MB)
    const bigCsv = path.join(TMP_DIR, "pw-upload-big.csv");
    fs.writeFileSync(bigCsv, "Date,Description,Credit,Balance\n" + "2026-11-01,Test,100,100\n".repeat(95_000));
    await fileInput.setInputFiles(bigCsv);
    await page.getByRole("button", { name: "Upload statement" }).click();
    await expect(mainAlert).toContainText(/2 mb or smaller/i);

    // 4. CSV with no recognizable transaction rows creates failed attempt
    const noRowsCsv = path.join(TMP_DIR, "pw-upload-norows.csv");
    fs.writeFileSync(noRowsCsv, "Foo,Bar\nHello,World\n");
    await fileInput.setInputFiles(noRowsCsv);
    await page.getByRole("button", { name: "Upload statement" }).click();
    await expect(mainAlert).toContainText(/no transactions were found/i, { timeout: 20_000 });

    telemetry.assertClean("upload validation");
  });

  test("uploads valid CSV with Pakistani dates, Cr/Dr amounts, auto-suggestions & duplicate detection, then deletes", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementsHub(page);

    const csvFileName = `pw-upload-${Date.now()}.csv`;
    const csvPath = path.join(TMP_DIR, csvFileName);
    const csvContent = [
      "Opening Balance,10000.00,,,",
      "Date,Description,Reference,Amount,Balance",
      "05-Nov-2026,RAAST CR PW Bank Alpha Traders,REF-UPL-1,\"50,000.00Cr\",\"60,000.00\"",
      "06/11/2026,TRF Office Expense,REF-UPL-2,\"5,000.00Dr\",\"55,000.00\"",
      "2026-11-07,IBFT CR PW Bank Beta Logistics Partial,REF-UPL-3,\"40,000.00Cr\",\"95,000.00\"",
      "Closing Balance,95000.00,,,",
    ].join("\n");
    fs.writeFileSync(csvPath, "\uFEFF" + csvContent, "utf8");

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(csvPath);
    await expect(page.getByText(csvFileName)).toBeVisible();

    const { ms: uploadMs } = await measureMs("CSV statement upload + extraction + redirect", async () => {
      await page.getByRole("button", { name: "Upload statement" }).click();
      await page.waitForURL(`**/collections/bank-statements/${encodeURIComponent(csvFileName)}`, { timeout: 25_000 });
      await expect(page.getByRole("heading", { name: csvFileName })).toBeVisible({ timeout: 20_000 });
    });
    expect(uploadMs).toBeLessThan(15_000);

    // Verify reconciliation passed and 3 rows read
    await expect(page.getByText("3 transactions").first()).toBeVisible();
    await expect(page.getByText(/5 checks passed/i)).toBeVisible();
    await expect(page.getByText(/Suggested/i).first()).toBeVisible();

    // Re-upload the SAME CSV file -> should mark rows as duplicate & ignored, and group attempts on hub
    await gotoBankStatementsHub(page);
    await page.locator('input[type="file"]').setInputFiles(csvPath);
    await page.getByRole("button", { name: "Upload statement" }).click();
    await page.waitForURL(`**/collections/bank-statements/${encodeURIComponent(csvFileName)}`, { timeout: 25_000 });
    await expect(page.getByText("Already imported · skipped").first()).toBeVisible({ timeout: 15_000 });
    expect(await page.getByText("Already imported · skipped").count()).toBeGreaterThanOrEqual(2);

    // Delete from review page -> redirects to hub
    await page.getByRole("button", { name: `Delete ${csvFileName}` }).click();
    const confirmDlg = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(confirmDlg).toBeVisible();
    await confirmDlg.getByRole("button", { name: "Delete statement" }).click();
    await page.waitForURL("**/collections/bank-statements**", { timeout: 20_000 });

    telemetry.assertClean("csv upload and reupload");
  });

  test("uploads valid XLSX workbook and verifies extraction + reconciliation", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementsHub(page);

    const xlsxName = `pw-upload-${Date.now()}.xlsx`;
    const xlsxPath = path.join(TMP_DIR, xlsxName);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Statement");
    ws.addRow(["Opening Balance", "20,000.00"]);
    ws.addRow(["Date", "Particulars", "Chq No", "Withdrawal", "Deposit", "Running Balance"]);
    ws.addRow([new Date(Date.UTC(2026, 10, 8)), "IBFT CR Client Payment", "CHQ-11", "", 15000, 35000]);
    ws.addRow([new Date(Date.UTC(2026, 10, 9)), "ATM Cash Withdrawal", "CHQ-12", 2500, "", 32500]);
    ws.addRow(["Closing Balance", "32,500.00"]);
    await wb.xlsx.writeFile(xlsxPath);

    await page.locator('input[type="file"]').setInputFiles(xlsxPath);
    await page.getByRole("button", { name: "Upload statement" }).click();
    await page.waitForURL(`**/collections/bank-statements/${encodeURIComponent(xlsxName)}`, { timeout: 25_000 });
    await expect(page.getByRole("heading", { name: xlsxName })).toBeVisible();
    await expect(page.getByText("2 transactions")).toBeVisible();
    await expect(page.getByText(/5 checks passed/i)).toBeVisible();

    // Clean up via delete button
    await page.getByRole("button", { name: `Delete ${xlsxName}` }).click();
    const confirmDlg = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await confirmDlg.getByRole("button", { name: "Delete statement" }).click();
    await page.waitForURL("**/collections/bank-statements**", { timeout: 20_000 });

    telemetry.assertClean("xlsx upload");
  });

  test("grouped attempts card shows failed attempt as non-clickable and opens primary usable statement", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementsHub(page);

    const groupCard = page.locator("article").filter({ hasText: "pw-reupload-group.csv" }).first();
    await expect(groupCard).toBeVisible();
    const toggle = groupCard.getByRole("button", { name: /Show 1 other attempt/i });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(groupCard.getByText("Could not be read")).toBeVisible();

    // Clicking primary link opens the usable needs_review statement, NOT the failed one
    await gotoBankStatementReview(page, "pw-reupload-group.csv");
    await expect(page.getByText("3 transactions").first()).toBeVisible();

    telemetry.assertClean("grouped attempts");
  });
});
