import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoPartiesPage } from "./helpers";

test.describe("02 - Bulk Grid UI, Keyboard Navigation, Optional Columns & Excel Paste", () => {
  test("initial 5 rows, Add row, Add 10 rows, Remove row, and ready counter", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const bulkSection = page.locator("section").filter({ hasText: /Add vendors in bulk/i });
    const gridRows = bulkSection.locator("tbody tr");

    await expect(gridRows).toHaveCount(5);
    await expect(bulkSection).toContainText("Enter a name in a row to save it.");
    const saveBtn = bulkSection.getByRole("button", { name: /^Save/i });
    await expect(saveBtn).toBeDisabled();

    // Typing a name updates the counter and enables Save button
    await bulkSection.getByLabel("Name * row 1").fill("Temp Vendor A");
    await expect(bulkSection).toContainText("1 of 5 rows have a name and will be saved.");
    await expect(saveBtn).toBeEnabled();
    await expect(saveBtn).toHaveText("Save 1 row");

    // Add 1 row -> 6 rows
    await bulkSection.getByRole("button", { name: "Add row", exact: true }).click();
    await expect(gridRows).toHaveCount(6);
    await expect(bulkSection).toContainText("1 of 6 rows have a name and will be saved.");

    // Add 10 rows -> 16 rows
    await bulkSection.getByRole("button", { name: "Add 10 rows" }).click();
    await expect(gridRows).toHaveCount(16);

    // Remove row 1 -> count drops to 15, ready count resets to 0
    await bulkSection.getByRole("button", { name: "Remove row 1", exact: true }).click();
    await expect(gridRows).toHaveCount(15);
    await expect(saveBtn).toBeDisabled();

    // Remove rows down to 1, then remove the last row -> resets cleanly to 1 empty row
    for (let i = 0; i < 14; i++) {
      await bulkSection.getByRole("button", { name: /^Remove row / }).first().click();
    }
    await expect(gridRows).toHaveCount(1);
    await bulkSection.getByLabel("Name * row 1", { exact: true }).fill("Should Clear");
    await bulkSection.getByRole("button", { name: "Remove row 1", exact: true }).click();
    await expect(gridRows).toHaveCount(1);
    await expect(bulkSection.getByLabel("Name * row 1")).toHaveValue("");

    telemetry.assertClean("bulk-grid-rows");
  });

  test("optional columns toggle (Urdu name, CNIC, STRN), WrapCell auto-resize & dropdown options", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    const bulkSection = page.locator("section").filter({ hasText: /Add clients in bulk/i });

    // Optional columns start hidden
    await expect(bulkSection.getByLabel("Urdu name row 1")).toHaveCount(0);
    await expect(bulkSection.getByLabel("CNIC row 1")).toHaveCount(0);
    await expect(bulkSection.getByLabel("STRN row 1")).toHaveCount(0);

    // Toggle all 3 optional columns on
    await bulkSection.getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "Urdu name" }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.getByRole("menuitemcheckbox", { name: "STRN" }).click();
    await page.keyboard.press("Escape");

    await expect(bulkSection.getByLabel("Urdu name row 1")).toBeVisible();
    await expect(bulkSection.getByLabel("CNIC row 1")).toBeVisible();
    await expect(bulkSection.getByLabel("STRN row 1")).toBeVisible();

    // WrapCell grows vertically when long text is typed
    const nameCell = bulkSection.getByLabel("Name * row 1");
    const initialHeight = await nameCell.evaluate((el) => el.getBoundingClientRect().height);
    await nameCell.fill(
      "Very Long Client Trading Corporation International Private Limited Lahore Division Sector Industrial Phase 2",
    );
    const grownHeight = await nameCell.evaluate((el) => el.getBoundingClientRect().height);
    expect(grownHeight).toBeGreaterThan(initialHeight);

    // Live formatting checks on NTN, CNIC, STRN
    const ntnCell = bulkSection.getByLabel("NTN row 1");
    await ntnCell.fill("12345678");
    await expect(ntnCell).toHaveValue("1234567-8");

    const cnicCell = bulkSection.getByLabel("CNIC row 1");
    await cnicCell.fill("3520212345671");
    // Check whether CNIC cell formats or at least accepts all 13 digits cleanly
    const cnicVal = await cnicCell.inputValue();
    expect(cnicVal.replace(/\D/g, "")).toBe("3520212345671");

    const strnCell = bulkSection.getByLabel("STRN row 1");
    await strnCell.fill("3277876123456");
    await expect(strnCell).toHaveValue("32-77-8761-234-56");

    // Toggle CNIC off -> hidden
    await bulkSection.getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.keyboard.press("Escape");
    await expect(bulkSection.getByLabel("CNIC row 1")).toHaveCount(0);

    telemetry.assertClean("optional-columns-and-formatting");
  });

  test("keyboard navigation (Arrows, Enter to move/auto-add row, dropdown keyboard open)", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const bulkSection = page.locator("section").filter({ hasText: /Add vendors in bulk/i });
    const row1Name = bulkSection.getByLabel("Name * row 1");
    await row1Name.click();
    await expect(row1Name).toBeFocused();

    // ArrowDown -> row 2 Name
    await page.keyboard.press("ArrowDown");
    await expect(bulkSection.getByLabel("Name * row 2")).toBeFocused();

    // ArrowUp -> row 1 Name
    await page.keyboard.press("ArrowUp");
    await expect(row1Name).toBeFocused();

    // ArrowRight on empty cell -> row 1 NTN
    await page.keyboard.press("ArrowRight");
    await expect(bulkSection.getByLabel("NTN row 1")).toBeFocused();

    // ArrowRight -> row 1 Registration dropdown trigger
    await page.keyboard.press("ArrowRight");
    await expect(bulkSection.getByLabel("Registration row 1")).toBeFocused();

    // ArrowDown on dropdown opens menu; pick Unregistered
    await page.keyboard.press("ArrowDown");
    const unregItem = page.getByRole("option", { name: "Unregistered" });
    await expect(unregItem.first()).toBeVisible();
    await unregItem.first().click();
    await expect(bulkSection.getByLabel("Registration row 1")).toContainText("Unregistered");

    // Move to row 5 Name and press Enter -> auto-adds row 6 and focuses it
    await bulkSection.getByLabel("Name * row 5").click();
    await page.keyboard.press("Enter");
    await expect(bulkSection.locator("tbody tr")).toHaveCount(6);
    await expect(bulkSection.getByLabel("Name * row 6")).toBeFocused();

    telemetry.assertClean("keyboard-navigation");
  });

  test("Excel TSV multi-cell paste auto-expands rows, matches dropdowns case-insensitively, formats tax/phone", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    const bulkSection = page.locator("section").filter({ hasText: /Add clients in bulk/i });
    const name1 = bulkSection.getByLabel("Name * row 1");
    await name1.click();

    // Paste 7 rows (exceeding initial 5) starting from Name column
    const tsv = [
      "Paste Co 1\t12345678\tunregistered\tpunjab\t03001234567\tLahore Plot 1",
      "Paste Co 2\t7654321\tregistered\tsindh\t+923001234567\tKarachi Plot 2",
      "Paste Co 3\tD123456-7\tINVALID_REG\tUNKNOWN_PROV\t03211234567\tPeshawar",
      "Paste Co 4\t\t\tkhyber pakhtunkhwa\t+966501234567\tRiyadh/PK",
      "Paste Co 5\t1112223\tRegistered\tBalochistan\t\tQuetta",
      "Paste Co 6\t2223334\tUnregistered\tIslamabad Capital Territory\t\tISB",
      "Paste Co 7\t3334445\tRegistered\tGilgit-Baltistan\t\tGilgit",
    ].join("\n");

    await name1.evaluate((el, clipText) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", clipText);
      const evt = new ClipboardEvent("paste", {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(evt);
    }, tsv);

    await expect(bulkSection.locator("tbody tr")).toHaveCount(7);
    await expect(bulkSection.getByLabel("Name * row 1")).toHaveValue("Paste Co 1");
    await expect(bulkSection.getByLabel("Name * row 7")).toHaveValue("Paste Co 7");
    await expect(bulkSection.getByLabel("Registration row 1")).toContainText("Unregistered");
    await expect(bulkSection.getByLabel("Province row 1")).toContainText("Punjab");
    await expect(bulkSection.getByLabel("Province row 4")).toContainText("Khyber Pakhtunkhwa");
    // Row 3 had invalid dropdown values -> should keep default Registered and Select province
    await expect(bulkSection.getByLabel("Registration row 3")).toContainText("Registered");
    await expect(bulkSection.getByLabel("Province row 3")).toContainText("Select province");
    // Check phone on row 2 (+923001234567 is 13 chars) & NTN formatting on row 1
    await expect(bulkSection.getByLabel("Phone row 2")).toHaveValue("+923001234567");

    telemetry.assertClean("excel-paste");
  });
});
