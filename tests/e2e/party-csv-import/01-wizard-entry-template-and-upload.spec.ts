import { expect, test } from "@playwright/test";
import fs from "node:fs";
import {
  attachTelemetry,
  CSV_HEADER,
  csvBuffer,
  gotoPartiesPage,
  openImportWizard,
  uploadCsvBuffer,
} from "./helpers";

test.describe("01 - Wizard Entry, Template Download/Roundtrip, Upload & Error Recovery", () => {
  for (const kind of ["clients", "vendors"] as const) {
    test(`(${kind}) opens at Step 1, verifies copy, downloads template, and validates template rows are importable`, async ({
      page,
    }) => {
      const telemetry = attachTelemetry(page);
      await gotoPartiesPage(page, kind, telemetry);

      const dialog = await openImportWizard(page, kind, telemetry);
      await expect(dialog.getByRole("heading", { name: "Import CSV" })).toBeVisible();
      await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /1\./);

      // Next is disabled until a file is chosen
      const nextBtn = dialog.getByRole("button", { name: /^Next$/i });
      await expect(nextBtn).toBeDisabled();

      // Template hint should be relevant to parties (not mention "matching catalog parties or items")
      await expect(dialog).not.toContainText(/matching catalog parties or items/i);

      // Download template and inspect filename & contents
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        dialog.getByRole("button", { name: /Download template/i }).click(),
      ]);
      const expectedFilename =
        kind === "clients" ? "customers-import-template.csv" : "vendors-import-template.csv";
      expect(download.suggestedFilename()).toBe(expectedFilename);
      const dlPath = await download.path();
      expect(dlPath).toBeTruthy();
      const templateCsv = fs.readFileSync(dlPath!, "utf8");
      const templateLines = templateCsv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
      expect(templateLines[0]?.replace(/"/g, "")).toBe(CSV_HEADER);
      expect(templateLines.length).toBe(4);

      // Uploading the downloaded template as-is should NOT skip any sample row due to invalid sample STRN/Province
      await uploadCsvBuffer(dialog, expectedFilename, templateCsv);
      await expect(nextBtn).toBeEnabled();
      await nextBtn.click();
      await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /2\./);
      await dialog.getByRole("button", { name: /^Next$/i }).click();
      await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /3\./, {
        timeout: 20_000,
      });

      // Expect 3 ready rows (0 skipped!) from the built-in template
      await expect(dialog).toContainText(/3 to create/i);
      await expect(dialog).not.toContainText(/to skip/i);

      // Cancel closes and resets wizard
      await dialog.getByRole("button", { name: /Back/i }).click();
      await dialog.getByRole("button", { name: /Back/i }).click();
      await dialog.getByRole("button", { name: /Cancel/i }).click();
      await expect(dialog).toBeHidden();

      // Re-open -> clean Step 1
      const reopened = await openImportWizard(page, kind);
      await expect(reopened.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /1\./);
      await expect(reopened.getByRole("button", { name: /^Next$/i })).toBeDisabled();
      await reopened.getByRole("button", { name: /Cancel/i }).click();

      telemetry.assertClean(`01-template-${kind}`);
    });
  }

  test("upload validation: drag-drop, invalid types, empty, >2MB, binary magic, and clearing stale Step 2 errors", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients", telemetry);
    const dialog = await openImportWizard(page, "clients", telemetry);
    const nextBtn = dialog.getByRole("button", { name: /^Next$/i });

    // 1. Invalid file extension (.txt)
    await uploadCsvBuffer(dialog, "notes.txt", "Name,NTN\nFoo,1234567", "text/plain");
    await expect(dialog.getByRole("alert")).toContainText(/\.csv/i);
    await expect(nextBtn).toBeDisabled();

    // 2. Empty file (0 bytes)
    await uploadCsvBuffer(dialog, "empty.csv", "");
    await expect(dialog.getByRole("alert")).toContainText(/Could not read|empty/i);
    await expect(nextBtn).toBeDisabled();

    // 3. Whitespace-only CSV
    await uploadCsvBuffer(dialog, "spaces.csv", "   \n  \r\n ");
    await expect(dialog.getByRole("alert")).toContainText(/Could not read|empty/i);
    await expect(nextBtn).toBeDisabled();

    // 4. Oversized (> 2,000,000 bytes)
    const bigBuf = Buffer.alloc(2_000_100, "a");
    await uploadCsvBuffer(dialog, "huge.csv", bigBuf);
    await expect(dialog.getByRole("alert")).toContainText(/2 MB/i);
    await expect(nextBtn).toBeDisabled();

    // 5. ZIP/XLSX magic disguised as .csv
    await uploadCsvBuffer(dialog, "fake-xlsx.csv", Buffer.from("PK\u0003\u0004fake-zip-content"));
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
      await expect(dialog.getByRole("alert")).toContainText(/valid CSV|read/i);
    }

    // 6. Drag-and-drop simulation with a valid CSV
    const csvPayload = `${CSV_HEADER}\nPW-CSVIMP-Drop,1234567,,,Registered,Punjab,03001234567,Lahore`;
    const dataTransfer = await page.evaluateHandle((text) => {
      const dt = new DataTransfer();
      const file = new File([text], "dragged.csv", { type: "text/csv" });
      dt.items.add(file);
      return dt;
    }, csvPayload);
    const dropzone = dialog.getByRole("button", { name: /Upload CSV file/i });
    await dropzone.dispatchEvent("dragenter", { dataTransfer });
    await dropzone.dispatchEvent("dragover", { dataTransfer });
    await dropzone.dispatchEvent("drop", { dataTransfer });
    await expect(dialog).toContainText("dragged.csv");
    await expect(nextBtn).toBeEnabled();

    // 7. Selecting an invalid file AFTER a valid file clears selection and disables Next
    await uploadCsvBuffer(dialog, "bad.xlsx", "binary", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    await expect(dialog).not.toContainText("dragged.csv");
    await expect(nextBtn).toBeDisabled();

    // 8. Stale previewError check: bad headers -> Step 2 server error -> Back -> valid CSV -> Step 2 must NOT show stale error
    await uploadCsvBuffer(dialog, "bad-headers.csv", "Wrong,Headers\nA,B");
    await nextBtn.click();
    await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /2\./);
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.getByRole("alert")).toContainText(/header/i, { timeout: 15_000 });

    await dialog.getByRole("button", { name: /Back/i }).click();
    await uploadCsvBuffer(
      dialog,
      "valid-after-bad.csv",
      csvBuffer([CSV_HEADER, "PW-CSVIMP-Recovered,4412999,,,Registered,Punjab,03001234567,Lahore"]),
    );
    await nextBtn.click();
    await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /2\./);
    await expect(dialog.getByRole("alert")).toHaveCount(0);

    telemetry.assertClean("01-upload-edge-cases");
  });
});
