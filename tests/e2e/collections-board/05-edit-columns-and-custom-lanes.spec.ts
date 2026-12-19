import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoBoard, measureMs, openCardMenu } from "./helpers";

test.describe("Collection Board — Edit Columns & Custom Lanes", () => {
  test("add/rename/validate/hide/reorder custom column, move card in & out, and test hidden bank column bug", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    // Open Edit columns drawer
    await page.getByRole("button", { name: /edit columns/i }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toContainText("Edit board columns");

    // Check Add column button is reachable / visible
    const addBtn = drawer.getByRole("button", { name: /add column/i });
    await addBtn.scrollIntoViewIfNeeded();
    await expect(addBtn).toBeVisible();

    // Test duplicate name validation
    await addBtn.click();
    const nameInputs = drawer.locator('input[aria-label$="name"]');
    const count = await nameInputs.count();
    const newInput = nameInputs.nth(count - 1);
    await newInput.fill("Paid");
    await expect(drawer.getByRole("alert")).toContainText(/two columns are called/i);
    await expect(drawer.getByRole("button", { name: "Save columns" })).toBeDisabled();

    // Test blank name validation
    await newInput.fill("   ");
    await expect(drawer.getByRole("alert")).toContainText(/needs a name/i);

    // Give valid unique custom column name
    await newInput.fill("PW Escalated");
    await expect(drawer.getByRole("alert")).toHaveCount(0);

    const saveBtn = drawer.getByRole("button", { name: "Save columns" });
    await expect(saveBtn).toBeEnabled();
    const { ms: saveColMs } = await measureMs("Save board columns", async () => {
      await saveBtn.click();
      await expect(drawer).not.toBeVisible({ timeout: 15_000 });
    });
    expect(saveColMs).toBeLessThan(8000);

    // New column appears on board and persists across reload
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("region", { name: "Collection board columns" })).toBeVisible();
    await expect(page.locator("section h2", { hasText: "PW Escalated" })).toBeVisible();

    // Move PW-BOARD-PEND-3 into PW Escalated
    await page.getByLabel(/search collections/i).fill("PW-BOARD-PEND-3");
    const menu = await openCardMenu(page, "PW-BOARD-PEND-3");
    await menu.getByRole("menuitem", { name: "PW Escalated" }).click();
    const escalatedCol = page.locator("section", { hasText: "PW Escalated" });
    await expect(escalatedCol.locator("article", { hasText: "PW-BOARD-PEND-3" })).toBeVisible({ timeout: 15_000 });

    // Move PW-BOARD-PEND-3 back to Pending (clears custom boardStage)
    const menuBack = await openCardMenu(page, "PW-BOARD-PEND-3");
    await menuBack.getByRole("menuitem", { name: "Pending" }).click();
    await expect(page.locator('[data-board-status="pending"] article', { hasText: "PW-BOARD-PEND-3" })).toBeVisible({ timeout: 15_000 });

    // Edge case: Hide "Bank statement credit" column -> verify its 27 bank credit cards do NOT dump into Pending!
    await page.getByLabel(/search collections/i).fill("");
    const pendingCountBefore = await page.locator('[data-board-status="pending"] header span[aria-label*="matching of"]').innerText();
    await page.getByRole("button", { name: /edit columns/i }).click();
    const drawer2 = page.getByRole("dialog");
    const hideBankCreditBtn = drawer2.getByRole("button", { name: "Hide Bank statement credit" });
    if (await hideBankCreditBtn.count()) {
      await hideBankCreditBtn.click();
      await drawer2.getByRole("button", { name: "Save columns" }).click();
      await expect(drawer2).not.toBeVisible({ timeout: 15_000 });
      const pendingCountAfter = await page.locator('[data-board-status="pending"] header span[aria-label*="matching of"]').innerText();
      console.log(`[EDGE CASE] Pending count before hiding Bank statement credit: ${pendingCountBefore}, after: ${pendingCountAfter}`);
      expect(pendingCountAfter, "Hiding Bank statement credit must NOT dump bank credit cards into Pending!").toBe(pendingCountBefore);

      // Unhide Bank statement credit & delete PW Escalated
      await page.getByRole("button", { name: /edit columns/i }).click();
      const drawer3 = page.getByRole("dialog");
      await drawer3.getByRole("button", { name: "Show Bank statement credit" }).click();
      await drawer3.getByRole("button", { name: "Delete PW Escalated" }).click();
      await drawer3.getByRole("button", { name: "Save columns" }).click();
      await expect(drawer3).not.toBeVisible({ timeout: 15_000 });
    } else {
      await drawer2.getByRole("button", { name: "Delete PW Escalated" }).click();
      await drawer2.getByRole("button", { name: "Save columns" }).click();
    }

    telemetry.assertClean("edit columns & custom lanes");
  });
});
