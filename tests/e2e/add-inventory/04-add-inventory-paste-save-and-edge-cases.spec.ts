import { expect, test } from "@playwright/test";
import { attachTelemetry, measureAction } from "./helpers";

async function pasteIntoLocator(
  locator: import("@playwright/test").Locator,
  text: string,
) {
  await locator.focus();
  await locator.evaluate((el, clipText) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", clipText);
    const evt = new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    });
    el.dispatchEvent(evt);
  }, text);
}

test.describe("Add inventory — multi-cell Excel paste, save flows & edge cases", () => {
  test("01. Multi-cell paste (Name, Rate, HS) + 200 row ceiling", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/add-inventory?tab=add", { waitUntil: "load" });

    const desktopGrid = page.locator(".add-inventory-workspace table");
    const r1Name = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]');
    const r1Rate = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="rate"]');
    await expect(r1Name).toBeVisible();
    await r1Name.click();

    // Paste 6 rows (expands past initial 5 rows) with tabs for Rate and Stock
    const pastePayload = [
      "PW-Paste-A\t2,500.50\t8",
      "PW-Paste-B\t\t3",
      "PW-Paste-C\tabc",
      "PW-Paste-D\t1e3\t0",
      "PW-Paste-E\t990\t12",
      "PW-Paste-F\t450",
    ].join("\n");

    await pasteIntoLocator(r1Name, pastePayload);

    await expect(desktopGrid.locator("tbody tr")).toHaveCount(6);
    await expect(page.getByText("6 items ready · paste from Excel")).toBeVisible();

    // Row 0: 2,500.5 & stock 8
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="rate"]')).toHaveValue("2,500.5");
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="qty"]')).toHaveValue("8");

    // Row 1: empty rate cell -> 0 (blankWhenZero), stock 3
    await expect(desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="rate"]')).toHaveValue("");
    await expect(desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="qty"]')).toHaveValue("3");

    // Row 2 & 3: invalid numbers ("abc", "1e3") safely parse to 0
    await expect(desktopGrid.locator("tbody tr").nth(2).locator('[data-add-inv-col="rate"]')).toHaveValue("");
    await expect(desktopGrid.locator("tbody tr").nth(3).locator('[data-add-inv-col="rate"]')).toHaveValue("");

    // Row 5: omitted stock cell keeps existing stock off
    await expect(desktopGrid.locator("tbody tr").nth(5).locator('[data-add-inv-col="rate"]')).toHaveValue("450");
    await expect(desktopGrid.locator("tbody tr").nth(5).locator('[data-add-inv-col="qty"]')).toHaveCount(0);

    // Rate-column paste updates rate & stock without wiping names
    await pasteIntoLocator(r1Rate, "3100\t10\n4200\t0");
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]')).toHaveValue("PW-Paste-A");
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="rate"]')).toHaveValue("3,100");
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="qty"]')).toHaveValue("10");
    await expect(desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="rate"]')).toHaveValue("4,200");
    await expect(desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="qty"]')).toHaveCount(0);

    // HS-column paste marks manual HS
    const r1Hs = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="hs"]');
    await pasteIntoLocator(r1Hs, "8414.5110\n8504.4090");
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="hs"]')).toHaveValue("8414.5110");
    await expect(desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="hs"]')).toHaveValue("8504.4090");

    // 200-row ceiling check via paste
    const lines210 = Array.from({ length: 210 }, (_, i) => `Ceiling-${i + 1}`).join("\n");
    await pasteIntoLocator(r1Name, lines210);
    await expect(desktopGrid.locator("tbody tr")).toHaveCount(200);
    await expect(page.getByRole("button", { name: /add row/i })).toBeDisabled();

    telemetry.assertClean("add inventory paste and ceiling");
  });

  test("02. Partial batch save, validation errors, retry failed row, and cross-tab sync", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const uniqueName1 = `PW-E2E-ADD-${runTag}-Alpha`;
    const uniqueName2 = `PW-E2E-ADD-${runTag}-Beta`;

    await page.goto("/add-inventory?tab=add", { waitUntil: "domcontentloaded" });
    const desktopGrid = page.locator(".add-inventory-workspace table");

    // Row 0: Valid new item with manual HS & stock
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]').fill(uniqueName1);
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="rate"]').fill("1500");
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="stock"]').click();
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="qty"]').fill("20");
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="hs"]').fill("8481.8090");

    // Row 1: Duplicate of Row 0 in same batch -> should be skipped
    await desktopGrid.locator("tbody tr").nth(1).locator('[data-add-inv-col="name"]').fill(uniqueName1);

    // Row 2: Existing catalog item -> should be skipped
    await desktopGrid.locator("tbody tr").nth(2).locator('[data-add-inv-col="name"]').fill("PW-INV-EDIT Mutable Valve Widget");

    // Row 3: Rate entered, blank name -> should fail with "Enter an item name."
    await desktopGrid.locator("tbody tr").nth(3).locator('[data-add-inv-col="rate"]').fill("900");

    // Row 4: Name + Stock checked, Stock qty 0 -> should fail with "Enter a stock quantity."
    await desktopGrid.locator("tbody tr").nth(4).locator('[data-add-inv-col="name"]').fill(uniqueName2);
    await desktopGrid.locator("tbody tr").nth(4).locator('[data-add-inv-col="stock"]').click();

    await measureAction(telemetry, "Bulk save mixed 5-row batch", async () => {
      await page.getByRole("button", { name: /save to catalog/i }).click();
      await expect(desktopGrid.locator("tbody tr").nth(0)).toContainText(/Saved as ITM-/i, { timeout: 25_000 });
    });

    // Verify outcomes
    await expect(desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]')).toBeDisabled();
    await expect(desktopGrid.locator("tbody tr").nth(1)).toContainText(/already exists/i);
    await expect(desktopGrid.locator("tbody tr").nth(2)).toContainText(/already exists/i);
    await expect(desktopGrid.locator("tbody tr").nth(3)).toContainText(/Enter an item name/i);
    await expect(desktopGrid.locator("tbody tr").nth(4)).toContainText(/Enter a stock quantity/i);

    // Fix Row 4 stock qty and clear Row 3 rate, then save again
    await desktopGrid.locator("tbody tr").nth(3).getByRole("button", { name: "Remove row" }).click();
    // Note: row indices shifted because row 3 was removed, so row 4 is now index 3
    const fixedRow = desktopGrid.locator("tbody tr", { has: page.locator(`input[value="${uniqueName2}"]`) });
    await fixedRow.locator('[data-add-inv-col="qty"]').fill("5");
    await page.getByRole("button", { name: /save to catalog/i }).click();
    await expect(fixedRow).toContainText(/Saved as ITM-/i, { timeout: 20_000 });

    // CRITICAL FLOW CHECK: Switch to Inventory tab WITHOUT clicking Refresh -> newly saved items must be visible!
    await page.getByRole("tab", { name: "Inventory", exact: true }).click();
    await page.getByLabel("Search inventory").fill(`PW-E2E-ADD-${runTag}`);
    const desktopTable = page.getByRole("table", { name: "Inventory items" });
    await expect(desktopTable.locator("tbody tr")).toHaveCount(2, { timeout: 5_000 });
    await expect(desktopTable.getByText(uniqueName1)).toBeVisible({ timeout: 5_000 });
    await expect(desktopTable.getByText(uniqueName2)).toBeVisible({ timeout: 5_000 });

    telemetry.assertClean("partial batch save and cross-tab sync");
  });

  test("03. Cross-tab sync on /add-inventory/add entry route", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    const uniqueName = `PW-E2E-ADD-${Date.now().toString().slice(-6)}-EntryRoute`;

    await page.goto("/add-inventory/add", { waitUntil: "load" });
    const desktopGrid = page.locator(".add-inventory-workspace table");
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]').fill(uniqueName);
    await desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="hs"]').fill("8481.8090");

    await page.getByRole("button", { name: /save to catalog/i }).click();
    await expect(desktopGrid.locator("tbody tr").nth(0)).toContainText(/Saved as ITM-/i, { timeout: 20_000 });

    await page.getByRole("tab", { name: "Inventory", exact: true }).click();
    await page.getByLabel("Search inventory").fill(uniqueName);
    const desktopTable = page.getByRole("table", { name: "Inventory items" });
    await expect(desktopTable.locator("tbody tr")).toHaveCount(1, { timeout: 5_000 });
    await expect(desktopTable.getByText(uniqueName)).toBeVisible({ timeout: 5_000 });

    telemetry.assertClean("entry route cross-tab sync");
  });
});
