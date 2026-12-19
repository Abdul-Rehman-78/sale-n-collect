import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoCsvImport, uploadCsvContent } from "./helpers";

test.describe("02 - File Validation, Malformed CSV Guards & Step 02 Preview", () => {
  test("rejects non-CSV extensions, invalid MIME drops, oversized files, and empty 0-byte CSVs cleanly", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoCsvImport(page);

    const formAlert = page.locator('main [role="alert"]');

    // 1. Upload .txt file
    await uploadCsvContent(page, "notes.txt", "SKU,Item details,Rate\n,Test,100\n", "text/plain");
    await expect(formAlert).toContainText(/Please choose a \.csv file/i);
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    // 2. Upload .xlsx file with spreadsheet MIME and .xls with ms-excel MIME
    await uploadCsvContent(
      page,
      "sheet.xlsx",
      "PK\u0003\u0004binary",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    await expect(formAlert).toContainText(/Please choose a \.csv file/i);
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    await uploadCsvContent(page, "legacy.xls", "binary", "application/vnd.ms-excel");
    await expect(formAlert).toContainText(/Please choose a \.csv file/i);
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    // 3. Upload valid file, THEN drop an invalid .json file -> Continue must NOT stay enabled with stale file!
    await uploadCsvContent(page, "valid.csv", "SKU,Item details,Rate\n,Item 1,100\n");
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();

    await uploadCsvContent(page, "bad.json", '{"a":1}', "application/json");
    await expect(formAlert).toContainText(/Please choose a \.csv file/i);
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(page.getByText("No file selected yet")).toBeVisible();

    // 4. Upload oversized file (> 2,000,000 bytes)
    const bigBuf = Buffer.alloc(2_000_100, "a");
    await uploadCsvContent(page, "huge.csv", bigBuf);
    await expect(formAlert).toContainText(/over 2 MB/i);
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    // 5. Upload 0-byte empty .csv file -> must show clear validation error rather than silently leaving Continue disabled
    await uploadCsvContent(page, "empty.csv", "");
    await expect(formAlert).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    telemetry.assertClean("client-file-validation");
  });

  test("rejects disguised XLSX magic bytes, unclosed quotes, >40 columns, and >2000 char cells on Continue", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoCsvImport(page);

    const formAlert = page.locator('main [role="alert"]');

    // 1. Disguised XLSX (PK\x03\x04) renamed to .csv
    await uploadCsvContent(page, "fake.csv", Buffer.from("PK\x03\x04\x14\x00\x06\x00"));
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(formAlert).toContainText(/not a valid CSV/i);

    // 2. Unclosed quotes
    await uploadCsvContent(page, "unclosed.csv", 'SKU,Item details,Rate\nSKU-1,"Broken quote,100\n');
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(formAlert).toContainText(/Could not parse this CSV/i);

    // 3. > 40 columns
    const cols45 = Array.from({ length: 45 }, (_, i) => `C${i + 1}`).join(",");
    await uploadCsvContent(page, "wide.csv", `${cols45}\n`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(formAlert).toContainText(/40 columns/i);

    // 4. Cell > 2000 chars
    const longCell = "x".repeat(2050);
    await uploadCsvContent(page, "longcell.csv", `SKU,Item details,Rate\n,${longCell},100\n`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(formAlert).toContainText(/2,000 characters/i);

    telemetry.assertClean("malformed-csv-guards");
  });

  test("Step 02 Preview truncates display to 50 rows, preserves state on Back, and catches server header/duplicate errors", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoCsvImport(page);

    // Build 65-row CSV
    const rows65 = Array.from(
      { length: 65 },
      (_, i) => `,PW-CSV-E2E-Preview-${String(i + 1).padStart(2, "0")},${(i + 1) * 10}`,
    ).join("\n");
    await uploadCsvContent(page, "rows65.csv", `SKU,Item details,Rate\n${rows65}\n`);
    await page.getByRole("button", { name: "Continue" }).click();

    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Preview");

    const previewRows = page.locator("table tbody tr");
    await expect(previewRows).toHaveCount(50);
    await expect(page.getByText("PW-CSV-E2E-Preview-50")).toBeVisible();
    await expect(page.getByText("PW-CSV-E2E-Preview-51")).toHaveCount(0);

    // Back returns to Step 01 preserving file
    const backBtn = page.getByRole("button", { name: "Back", exact: true });
    const formAlert = page.locator('main [role="alert"]');
    await backBtn.click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Upload");
    await expect(page.getByText("rows65.csv").first()).toBeVisible();

    // Test mismatched headers -> server error on Step 02
    await uploadCsvContent(page, "badheaders.csv", "Code,Title,Price\nA,Widget,100\n");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Preview");
    await expect(page.getByText("1 row in this file.")).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(formAlert).toContainText(/SKU, Item details, Rate/i);
    await expect(track.locator('li[aria-current="step"]')).toContainText("Preview");

    // Test duplicate SKU in file (case-insensitive)
    await backBtn.click();
    await uploadCsvContent(
      page,
      "dup-sku.csv",
      "SKU,Item details,Rate\ndup-01,First,100\nDUP-01,Second,200\n",
    );
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(formAlert).toContainText(/Duplicate SKU in this file/i);

    // Test duplicate blank-SKU name in file (case-insensitive)
    await backBtn.click();
    await uploadCsvContent(
      page,
      "dup-name.csv",
      "SKU,Item details,Rate\n,Same Widget,100\n,  same widget ,200\n",
    );
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(formAlert).toContainText(/Duplicate item name in this file/i);

    // Test header-only CSV (0 data rows) -> Review shows Nothing to import and Next is disabled
    await backBtn.click();
    await uploadCsvContent(page, "headers-only.csv", "SKU,Item details,Rate\n");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Review");
    await expect(page.getByText("Nothing to import.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();

    telemetry.assertClean("step2-preview-and-server-errors");
  });
});
