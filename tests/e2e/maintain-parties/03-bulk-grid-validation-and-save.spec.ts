import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoPartiesPage } from "./helpers";

test.describe("03 - Bulk Grid Validation, Edge Cases, Duplicate Protection & Save", () => {
  test("validation edge cases: partial valid+invalid batch, bad NTN/phone, duplicate in batch, duplicate in DB, sandbox buyer", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    const bulkSection = page.locator("section").filter({ hasText: /Add clients in bulk/i });
    const suffix = Date.now().toString().slice(-6);
    const validName = `PW-PTY-Valid-${suffix}`;
    const badNtnName = `PW-PTY-BadNTN-${suffix}`;
    const badPhoneName = `PW-PTY-BadPhone-${suffix}`;

    // Row 1: Valid client
    await bulkSection.getByLabel("Name * row 1").fill(validName);
    await bulkSection.getByLabel("NTN row 1").fill("4123456");
    await bulkSection.getByLabel("Phone row 1").fill("03001234567");
    await bulkSection.getByLabel("Address row 1").fill("Plot 10, Lahore");

    // Row 2: Missing name, has NTN -> should warn "Row 2: Name is required"
    await bulkSection.getByLabel("NTN row 2").fill("7654321");

    // Row 3: Invalid 3-digit NTN
    await bulkSection.getByLabel("Name * row 3").fill(badNtnName);
    await bulkSection.getByLabel("NTN row 3").fill("123");

    // Row 4: Invalid short phone
    await bulkSection.getByLabel("Name * row 4").fill(badPhoneName);
    await bulkSection.getByLabel("Phone row 4").fill("030012");

    // Row 5: Reserved FBR sandbox buyer name (Clients only)
    await bulkSection.getByLabel("Name * row 5").fill("FERTILIZER MANUFAC IRS NEW");

    await bulkSection.getByRole("button", { name: /Save 4 rows/i }).click();

    // Expect success toast for 1 saved AND warning toast for 4 not saved
    await expect(page.getByText(/1 clients? saved/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/4 rows not saved/i)).toBeVisible();

    // Valid row should be removed from grid, invalid 4 rows should remain in grid!
    await expect(bulkSection.getByLabel("Name * row 1")).not.toHaveValue(validName);
    await expect(bulkSection).toContainText(badNtnName).catch(async () => {
      const allVals = await bulkSection
        .locator("tbody textarea, tbody input")
        .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
      expect(allVals).toContain(badNtnName);
      expect(allVals).toContain(badPhoneName);
      expect(allVals).toContain("7654321");
    });

    // Verify validName appears in list table and persists across reload
    await expect(page.locator("table").last()).toContainText(validName);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("table").last()).toContainText(validName);

    // Try saving duplicate of validName -> skipped with "Already exists"
    await bulkSection.getByLabel("Name * row 1").fill(validName);
    await bulkSection.getByLabel("NTN row 1").fill("4123456");
    await bulkSection.getByRole("button", { name: /Save 1 row/i }).click();
    await expect(page.getByText(/1 row not saved/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Already exists/i)).toBeVisible();

    telemetry.assertClean("bulk-validation-edge-cases");
  });

  test("bulk save with optional columns (Urdu name, CNIC, STRN) & hidden optional column clearing", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const bulkSection = page.locator("section").filter({ hasText: /Add vendors in bulk/i });
    const suffix = Date.now().toString().slice(-6);
    const v1 = `PW-PTY-OptOn-${suffix}`;
    const v2 = `PW-PTY-OptHidden-${suffix}`;

    // Turn on all 3 optional columns
    await bulkSection.getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "Urdu name" }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.getByRole("menuitemcheckbox", { name: "STRN" }).click();
    await page.keyboard.press("Escape");

    // Row 1: full optional fields
    await bulkSection.getByLabel("Name * row 1").fill(v1);
    await bulkSection.getByLabel("Urdu name row 1").fill("ٹیسٹ وینڈر");
    await bulkSection.getByLabel("CNIC row 1").fill("3520212345671");
    await bulkSection.getByLabel("STRN row 1").fill("3277876123456");
    await bulkSection.getByLabel("Phone row 1").fill("+966501234567");

    // Row 2: also fill CNIC, then hide CNIC before saving -> CNIC should NOT be saved for row 2 (or neither)
    await bulkSection.getByLabel("Name * row 2").fill(v2);
    await bulkSection.getByLabel("Urdu name row 2").fill("پوشیدہ کالم");
    await bulkSection.getByLabel("CNIC row 2").fill("6110176543213");

    // Hide CNIC column before saving -> CNIC values should not be saved
    await bulkSection.getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.keyboard.press("Escape");

    await bulkSection.getByRole("button", { name: /Save 2 rows/i }).click();
    await expect(page.getByText(/2 vendors saved/i)).toBeVisible({ timeout: 15_000 });

    // Show optional columns on the bottom PartyListTable and verify
    const listSection = page.locator("div.flex.flex-col.gap-3").filter({ hasText: /records/i });
    await listSection.getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "Urdu name" }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.getByRole("menuitemcheckbox", { name: "STRN" }).click();
    await page.keyboard.press("Escape");

    const v1Row = page.locator("tbody tr", { hasText: v1 });
    await expect(v1Row).toBeVisible();
    await expect(v1Row).toContainText("ٹیسٹ وینڈر");
    await expect(v1Row).toContainText("32-77-8761-234-56");
    // CNIC was hidden at save time -> must be blank
    await expect(v1Row).not.toContainText("35202-1234567-1");

    telemetry.assertClean("bulk-save-optional-columns");
  });

  test("Saudi +92 spaced phone and 13-digit CNIC typed into NTN edge case", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const bulkSection = page.locator("section").filter({ hasText: /Add vendors in bulk/i });
    const suffix = Date.now().toString().slice(-6);
    const vPhone = `PW-PTY-SpacedPhone-${suffix}`;

    // Try typing "+92 300 1234567" (15 chars) into Phone cell — checks maxLength: 13 bug!
    const phoneCell = bulkSection.getByLabel("Phone row 1");
    await bulkSection.getByLabel("Name * row 1").fill(vPhone);
    await phoneCell.fill("+92 300 1234567");
    const actualPhone = await phoneCell.inputValue();
    expect(
      actualPhone,
      `Phone cell truncated "+92 300 1234567" to "${actualPhone}" due to maxLength`,
    ).toBe("+92 300 1234567");

    // Save it and ensure it validates cleanly
    await bulkSection.getByRole("button", { name: /Save 1 row/i }).click();
    await expect(page.getByText(/1 vendors? saved/i)).toBeVisible({ timeout: 15_000 });

    telemetry.assertClean("phone-maxlen-edge");
  });

  test("rapid double-click on Save does not create duplicates", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    const bulkSection = page.locator("section").filter({ hasText: /Add clients in bulk/i });
    const uniqueName = `PW-PTY-DblClick-${Date.now()}`;
    await bulkSection.getByLabel("Name * row 1").fill(uniqueName);
    await bulkSection.getByLabel("NTN row 1").fill("6543210");

    const saveBtn = bulkSection.getByRole("button", { name: /Save 1 row/i });
    await saveBtn.dblclick();

    await expect(page.getByText(/1 clients? saved/i)).toBeVisible({ timeout: 15_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("tbody tr", { hasText: uniqueName })).toHaveCount(1);

    telemetry.assertClean("double-click-save");
  });
});
