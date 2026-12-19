import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { attachTelemetry, gotoAccountsPage, measureAction } from "./helpers";

test.describe("04 - CSV Export, CSV Import, Validation & Edge Cases", () => {
  test("export CSV outputs sorted rows with formula guard, unicode, and XSS text preserved", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("chart-of-accounts.csv");

    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const csv = fs.readFileSync(filePath!, "utf-8");
    const lines = csv.trim().split(/\r?\n/);

    expect(lines[0]).toBe("code,name,type");
    expect(csv).toContain("3700,'=PW-COA-Formula(1+1),equity");
    expect(csv).toContain("4700,PW-COA-Unicode نقد آمدنی Sales,income");
    expect(csv).toContain("2700,PW-COA-XSS <script>alert(1)</script>,liability");

    // Verify numeric code sort order
    const codes = lines.slice(1).map((l) => Number(l.split(",")[0]));
    const sorted = [...codes].sort((a, b) => a - b);
    expect(codes).toEqual(sorted);

    telemetry.assertClean("04-export");
  });

  test("import CSV handles valid rows, partial skips, all-invalid rows, bad headers, and malformed files", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    const fileInput = page.locator('input[type="file"][accept=".csv,text/csv"]');

    // 1. Missing required columns
    await fileInput.setInputFiles({
      name: "bad-headers.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("id,title,category\n1950,Test,asset\n"),
    });
    await expect(page.getByText(/The CSV needs these columns: code, name, type/i)).toBeVisible();

    // 2. Unclosed quote malformed CSV
    await fileInput.setInputFiles({
      name: "malformed.csv",
      mimeType: "text/csv",
      buffer: Buffer.from('code,name,type\n1950,"Unclosed,asset\n'),
    });
    await expect(page.getByText(/Could not parse this CSV/i)).toBeVisible();

    // 3. Blocked XLSX magic bytes
    await fileInput.setInputFiles({
      name: "fake.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("PK\u0003\u0004not-a-csv"),
    });
    await expect(page.getByText(/File is not a valid CSV/i)).toBeVisible();

    // 4. All invalid rows (0 imported, 3 skipped) -> must show error toast (not green success)
    await fileInput.setInputFiles({
      name: "all-invalid.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        [
          "code,name,type",
          "1951,,asset",
          "1952,PW-CSV-BadType,bogus",
          "2950,PW-CSV-WrongRange,asset",
        ].join("\n"),
      ),
    });
    const allSkippedToast = page
      .locator("[data-sonner-toast]")
      .filter({ hasText: /Imported 0 accounts, skipped 3/i });
    await expect(allSkippedToast).toBeVisible();
    await expect(allSkippedToast).toHaveAttribute("data-type", "error");

    // 5. Mixed valid + duplicate + invalid CSV
    const tag = Date.now().toString().slice(-3);
    const mixedCsv = [
      "code,name,type",
      `1961,PW-CSV-Asset-${tag},asset`,
      `2961,PW-CSV-Liability-${tag},liability`,
      `1961,PW-CSV-DupInFile-${tag},asset`,
      `1000,PW-CSV-DupExisting-${tag},asset`,
      `99,PW-CSV-TwoDigit-${tag},asset`,
    ].join("\n");

    await measureAction(telemetry, "importAccounts mixed 5 rows", async () => {
      await fileInput.setInputFiles({
        name: "mixed.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(mixedCsv),
      });
      await expect(page.getByText(/Imported 2 accounts, skipped 3/i)).toBeVisible({
        timeout: 15_000,
      });
    });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(`PW-CSV-Asset-${tag}`)).toBeVisible();
    await expect(page.getByText(`PW-CSV-Liability-${tag}`)).toBeVisible();

    telemetry.assertClean("04-import");
  });

  test("form validation edge cases & suggestAccountCode boundary overflow check", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    const panel = page.locator("aside", { hasText: /New account|Edit account/i }).first();
    const nameInput = panel.getByLabel("Account name");
    const codeInput = panel.getByLabel("Account code");
    const saveBtn = panel.getByRole("button", { name: /Save account/i });

    // 1. Whitespace-only name
    await nameInput.fill("   ");
    await saveBtn.click();
    await expect(panel.getByRole("alert")).toContainText("Give the account a name.");

    // 2. Too-short code (2 digits)
    await nameInput.fill("PW-COA-ShortCode");
    await codeInput.fill("12");
    await saveBtn.click();
    await expect(panel.getByRole("alert")).toContainText("Enter a numeric code of 3 to 6 digits.");

    // 3. Out-of-range code (2500 for Asset)
    await codeInput.fill("2500");
    await saveBtn.click();
    await expect(panel.getByRole("alert")).toContainText("Assets codes run 1000–1999.");

    // 4. Duplicate code (1000)
    await codeInput.fill("1000");
    await saveBtn.click();
    await expect(panel.getByRole("alert")).toContainText("Code 1000 is already in use.");

    // 5. Boundary overflow test: create top-level Asset at 1950 and check Next free suggestion!
    await nameInput.fill("PW-COA-Boundary-1950");
    await codeInput.fill("1950");
    await saveBtn.click();
    await expect(panel.getByRole("status")).toContainText("Added 1950");

    const nextSuggested = await codeInput.inputValue();
    console.log(`[BUG CHECK] Next free code for Asset after 1950 exists: "${nextSuggested}"`);
    // If nextSuggested is outside 1000-1999 (e.g. 2010), saving with default suggested code fails!
    expect(Number(nextSuggested)).toBeGreaterThanOrEqual(1000);
    expect(Number(nextSuggested)).toBeLessThanOrEqual(1999);

    telemetry.assertClean("04-validation");
  });
});
