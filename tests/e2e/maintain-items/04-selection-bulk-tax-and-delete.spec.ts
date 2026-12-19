import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoItemsPage } from "./helpers";

test.describe("04 - Selection, Drag-Select, Bulk Tax Update & Bulk Delete", () => {
  test("checkbox selection, page select-all, drag-select, and floating bulk toolbar", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const table = page.getByRole("table", { name: "Product catalog" });
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-EDGE");
    await expect(table.locator("tbody tr")).toHaveCount(6);

    // Select 1 row -> toolbar shows 1 selected + header checkbox indeterminate
    const firstCb = table.getByLabel("Select PW-ITM-EDGE =SUM(A1) Gasket");
    await firstCb.click();
    const toolbar = page.getByRole("toolbar", { name: "Actions for selected items" });
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toContainText("1 selected");

    // Clear selection
    await toolbar.getByRole("button", { name: "Clear" }).click();
    await expect(toolbar).not.toBeVisible();

    // Select all on page via header checkbox
    const selectAllCb = table.getByLabel("Select items on this page");
    await selectAllCb.click();
    await expect(toolbar).toContainText("6 selected");
    await selectAllCb.click();
    await expect(toolbar).not.toBeVisible();

    // Drag-select across rows 1..3
    const row0Cell = table.locator("tbody tr").nth(0).locator("td").nth(0);
    const row2Cell = table.locator("tbody tr").nth(2).locator("td").nth(0);
    const box0 = await row0Cell.boundingBox();
    const box2 = await row2Cell.boundingBox();
    expect(box0 && box2).toBeTruthy();
    await page.mouse.move(box0!.x + box0!.width / 2, box0!.y + box0!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(toolbar).toContainText("3 selected");

    await toolbar.getByRole("button", { name: "Clear" }).click();
    telemetry.assertClean("selection-drag");
  });

  test("bulk tax update for selected items and ?tool=bulk-tax mode", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-EDGE Missing HS Pipe");
    const table = page.getByRole("table", { name: "Product catalog" });
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await table.getByLabel("Select PW-ITM-EDGE Missing HS Pipe").click();

    const toolbar = page.getByRole("toolbar", { name: "Actions for selected items" });
    await toolbar.getByRole("button", { name: "Update tax" }).click();

    const panel = page.locator("[data-items-panel]");
    await expect(panel).toBeVisible();
    await expect(panel.getByText("Bulk tax update")).toBeVisible();
    await expect(panel.getByText("Selected items (1)")).toBeVisible();

    // Validation: taxRate > 100
    await panel.getByLabel("New tax percentage").fill("105");
    await panel.getByRole("button", { name: "Preview update" }).click();
    await expect(panel.getByRole("alert")).toContainText(/between 0 and 100/i);

    // Valid taxRate = 12
    await panel.getByLabel("New tax percentage").fill("12");
    await panel.getByRole("button", { name: "Preview update" }).click();
    await expect(panel.getByText("Ready to apply")).toBeVisible();
    await expect(panel.getByText("12%", { exact: true })).toBeVisible();

    // Test Back button
    await panel.getByRole("button", { name: "Back" }).click();
    await expect(panel.getByLabel("New tax percentage")).toBeVisible();

    // Preview again and Apply
    await panel.getByRole("button", { name: "Preview update" }).click();
    await panel.getByRole("button", { name: "Apply tax update" }).click();
    await expect(page.getByText(/Tax updated on 1 item/i)).toBeVisible({ timeout: 15_000 });
    await expect(panel).not.toBeVisible();

    // Reload and verify taxRate persisted as 12%
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-EDGE Missing HS Pipe");
    await expect(table).toContainText("12%");

    // Check ?tool=bulk-tax with 0 selected disables "Selected items (0)"
    await page.goto("/maintain/items?tool=bulk-tax", { waitUntil: "domcontentloaded" });
    await expect(panel).toBeVisible({ timeout: 20_000 });
    const selectedRadio = panel.locator('input[name="tax-scope"][value="selected"]');
    await expect(selectedRadio).toBeDisabled();
    await panel.getByRole("button", { name: "Cancel" }).click();
    await expect(panel).not.toBeVisible();
    await expect(page.getByRole("tablist", { name: "Items and inventory" })).toBeVisible();

    telemetry.assertClean("bulk-tax");
  });

  test("bulk delete: deletes unused items and preserves document-referenced items", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    // Create a throwaway item via Add item to test pure delete + mixed delete with Doc-Locked Valve
    const runTag = Date.now().toString().slice(-6);
    const tempName = `PW-ITM-DelTemp-${runTag}`;
    await page.getByRole("button", { name: /Add item/i }).click();
    const panel = page.locator("[data-items-panel]");
    await panel.getByLabel("Item name").fill(tempName);
    await panel.getByLabel("HS code").fill("7318.1500");
    await panel.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Item added.")).toBeVisible({ timeout: 15_000 });

    const table = page.getByRole("table", { name: "Product catalog" });
    // Search with shared prefix so selecting both rows does not clear prior selection
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-");
    await table.getByLabel(`Select ${tempName}`).click();
    await table.getByLabel("Select PW-ITM-EDGE Doc-Locked Valve").click();

    const toolbar = page.getByRole("toolbar", { name: "Actions for selected items" });
    await expect(toolbar).toContainText("2 selected");
    await toolbar.getByRole("button", { name: "Delete" }).click();

    // Cancel first -> nothing deleted
    const confirm = page.getByRole("dialog", { name: /Delete 2 selected items/i });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).not.toBeVisible();

    // Confirm Delete -> 1 deleted, 1 kept because it is used on documents
    await toolbar.getByRole("button", { name: "Delete" }).click();
    await confirm.getByRole("button", { name: "Delete" }).click();
    await expect(
      page.getByText(/1 deleted, 1 kept because they are used on documents/i),
    ).toBeVisible({ timeout: 15_000 });

    // Verify tempName is gone and Doc-Locked Valve still exists
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-EDGE Doc-Locked Valve");
    await expect(table).toContainText("PW-ITM-EDGE Doc-Locked Valve");
    await page.getByRole("searchbox", { name: "Search catalog" }).fill(tempName);
    await expect(page.getByRole("heading", { name: "No matching results" })).toBeVisible();

    telemetry.assertClean("bulk-delete");
  });
});
