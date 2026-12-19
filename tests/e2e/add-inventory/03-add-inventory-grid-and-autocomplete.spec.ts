import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, measureAction } from "./helpers";

test.describe("Add inventory tab — grid, keyboard nav, stock toggle & autocomplete", () => {
  test("01. Initial grid, Add/Remove rows, keyboard navigation & Stock toggle", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/add-inventory?tab=add", { waitUntil: "domcontentloaded" });

    const desktopGrid = page.locator(".add-inventory-workspace table");
    await expect(desktopGrid).toBeVisible();
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(5);
    await expect(page.getByText("0 items ready · paste from Excel")).toBeVisible();

    const saveBtn = page.getByRole("button", { name: /save to catalog/i });
    await expect(saveBtn).toBeDisabled();

    // Trash icons disabled on empty rows
    const firstTrash = desktopGrid.locator("tbody tr").nth(0).getByRole("button", { name: "Remove row" });
    await expect(firstTrash).toBeDisabled();

    // Type name in row 1 -> ready count becomes 1, Save & Trash become enabled
    const row1Name = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]');
    await row1Name.fill("Test Pump");
    await expect(page.getByText("1 item ready · paste from Excel")).toBeVisible();
    await expect(saveBtn).toBeEnabled();
    await expect(firstTrash).toBeEnabled();

    // Press Enter on row 1 name -> inserts a new row directly below and focuses its name input
    await row1Name.press("Enter");
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(6);
    const row2Name = desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="name"]');
    await expect(row2Name).toBeFocused();

    // + Add row button appends a row at bottom and focuses its name input
    await page.getByRole("button", { name: /add row/i }).click();
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(7);
    const row7Name = desktopGrid.locator("tbody tr").nth(6).locator('[data-add-inv-col="name"]');
    await expect(row7Name).toBeFocused();

    // ArrowUp / ArrowDown vertical movement
    await row7Name.press("ArrowUp");
    const row6Name = desktopGrid.locator("tbody tr").nth(5).locator('[data-add-inv-col="name"]');
    await expect(row6Name).toBeFocused();

    // ArrowLeft / ArrowRight horizontal movement at edges vs inside text
    const row1Rate = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="rate"]');
    await row1Rate.fill("1250");
    // Put caret in middle of "Test Pump" -> ArrowRight moves caret, NOT column
    await row1Name.click();
    await row1Name.evaluate((el) => {
      const input = el as HTMLInputElement;
      input.setSelectionRange(2, 2);
    });
    await row1Name.press("ArrowRight");
    await expect(row1Name).toBeFocused();
    // Move caret to end -> ArrowRight moves to Rate column
    await row1Name.evaluate((el) => {
      const input = el as HTMLInputElement;
      input.setSelectionRange(input.value.length, input.value.length);
    });
    await row1Name.press("ArrowRight");
    await expect(row1Rate).toBeFocused();

    // ArrowRight from Rate -> Stock -> (skips disabled qty!) -> HS
    await row1Rate.press("ArrowRight");
    const row1Stock = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="stock"]');
    await expect(row1Stock).toBeFocused();
    await row1Stock.press("ArrowRight");
    const row1Hs = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="hs"]');
    await expect(row1Hs).toBeFocused();
    await row1Hs.press("ArrowLeft");
    await expect(row1Stock).toBeFocused();

    // Stock checkbox + Enter toggles stock WITHOUT inserting a row
    await row1Stock.focus();
    await row1Stock.press("Enter");
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(7);
    const row1Qty = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="qty"]');
    await expect(row1Qty).toBeVisible();
    await row1Qty.fill("15");

    // Toggle Stock off and back on -> preserves previously typed qty (15)
    await row1Stock.click();
    await expect(row1Qty).toBeHidden();
    await row1Stock.click();
    await expect(row1Qty).toHaveValue("15");

    // Remove row 1 -> row count drops to 6 and count resets to 0 items ready
    await firstTrash.click();
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(6);
    await expect(page.getByText("0 items ready · paste from Excel")).toBeVisible();
    await expect(saveBtn).toBeDisabled();

    // Removing down to 1 row always keeps 1 empty row
    while ((await desktopGrid.locator("tbody tr").count()) > 1) {
      const lastRow = desktopGrid.locator("tbody tr").last();
      await lastRow.locator('[data-add-inv-col="name"]').fill("temp");
      await lastRow.getByRole("button", { name: "Remove row" }).click();
    }
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(1);
    await desktopGrid.locator("tbody tr").first().locator('[data-add-inv-col="name"]').fill("only row");
    await desktopGrid.locator("tbody tr").first().getByRole("button", { name: "Remove row" }).click();
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(1);
    await expect(desktopGrid.locator("tbody tr").first().locator('[data-add-inv-col="name"]')).toHaveValue("");

    telemetry.assertClean("add inventory grid and keyboard");
  });

  test("02. Autocomplete (catalog + HS), debounced auto-HS lookup & manual HS override", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/add-inventory?tab=add", { waitUntil: "domcontentloaded" });

    const desktopGrid = page.locator(".add-inventory-workspace table");
    const row1 = desktopGrid.locator("tbody tr").nth(0);
    const row2 = desktopGrid.locator("tbody tr").nth(1);
    const row3 = desktopGrid.locator("tbody tr").nth(2);

    // 1. Catalog suggestion match (typing "PW-INV-ZERO")
    const name1 = row1.locator('[data-add-inv-col="name"]');
    await name1.click();
    await name1.fill("PW-INV-ZERO");

    const listbox = page.getByRole("listbox", { name: "Item suggestions" });
    await expect(listbox).toBeVisible({ timeout: 10_000 });
    await expect(listbox).toContainText("In your catalog");
    const catOption = listbox.getByRole("option", { name: /PW-INV-ZERO/i }).first();
    await expect(catOption).toBeVisible();

    // Keyboard select via ArrowDown + Enter -> populates fields, shows skip hint, does NOT add row
    await name1.press("ArrowDown");
    await name1.press("Enter");
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(5);
    await expect(row1.locator('[data-add-inv-col="rate"]')).toHaveValue("1,200");
    await expect(row1.locator('[data-add-inv-col="hs"]')).toHaveValue("8482.1000");
    await expect(row1).toContainText(/Already in catalog as PW-ZRO-001/i);

    // 2. HS suggestion pick from dropdown + auto-lookup debounce test
    const name2 = row2.locator('[data-add-inv-col="name"]');
    await name2.click();
    await measureAction(telemetry, "Suggest + HS lookup for Copper wire", async () => {
      await name2.fill("Copper wire");
      await expect(listbox).toBeVisible({ timeout: 10_000 });
      await expect(listbox).toContainText("HS codes");
    });

    const hsOption = listbox.locator('[role="option"]').filter({ hasText: /\d{4}\.\d{4}/ }).first();
    await expect(hsOption).toBeVisible({ timeout: 10_000 });
    await hsOption.click();
    const hs2 = row2.locator('[data-add-inv-col="hs"]');
    await expect(hs2).toHaveValue(/\d{4}\.\d{4}/);

    // 3. Auto-HS lookup (without picking from dropdown) + manual HS protection
    const name3 = row3.locator('[data-add-inv-col="name"]');
    const hs3 = row3.locator('[data-add-inv-col="hs"]');
    await name3.click();
    await name3.fill("Centrifugal water pump");
    await name3.press("Escape"); // dismiss dropdown so we test background auto-HS fill
    await expect(hs3).toHaveValue(/\d{4}\.\d{4}/, { timeout: 10_000 });

    // Clearing name < 3 chars clears auto-filled HS
    await name3.fill("ab");
    await expect(hs3).toHaveValue("");

    // Manual HS entry before debounce settles is NOT overwritten
    await name3.fill("Electric motor");
    await hs3.fill("9999.1111");
    await page.waitForTimeout(800);
    await expect(hs3).toHaveValue("9999.1111");

    telemetry.assertClean("add inventory autocomplete and HS");
  });

  test("03. Mobile (390x844) Add inventory cards & overflow check", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/add-inventory?tab=add", { waitUntil: "domcontentloaded" });

    const mobileSection = page.locator('[data-add-inv-mobile-row]').first();
    await expect(mobileSection).toBeVisible();
    await expect(page.locator(".add-inventory-workspace table")).toBeHidden();

    await mobileSection.getByLabel("Item name").fill("PW-Mobile-Test-Item");
    await mobileSection.getByLabel("Sale rate").fill("750");
    await mobileSection.getByRole("checkbox", { name: "Track stock" }).click();
    await expect(mobileSection.getByLabel("Stock quantity")).toBeVisible();
    await mobileSection.getByLabel("Stock quantity").fill("10");

    await assertNoHorizontalOverflow(page, "Add inventory mobile 390px");
    telemetry.assertClean("add inventory mobile");
  });
});
