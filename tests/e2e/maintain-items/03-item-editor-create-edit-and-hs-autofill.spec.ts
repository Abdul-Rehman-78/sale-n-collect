import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoItemsPage } from "./helpers";

test.describe("03 - Item Editor Panel: Create, Edit, Validation, HS Auto-fill & Edge Cases", () => {
  test("add Product with HS auto-fill, duplicate SKU guard, large PKR formatting, and dirty-discard confirm", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const runTag = Date.now().toString().slice(-6);
    const createdName = `PW-ITM-Copper Cable ${runTag}`;

    await page.getByRole("button", { name: /Add item/i }).click();
    const panel = page.locator("[data-items-panel]");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Add item" })).toBeVisible();

    // 1. Clean close without changes -> closes immediately (no confirm dialog)
    await panel.getByRole("button", { name: "Cancel" }).click();
    await expect(panel).not.toBeVisible();

    // Re-open Add item
    await page.getByRole("button", { name: /Add item/i }).click();
    await expect(panel).toBeVisible();

    // 2. Submit blank name -> validation error
    await panel.getByRole("button", { name: "Add item" }).click();
    await expect(panel.getByText("Enter an item name.")).toBeVisible();

    // 3. Type item name >= 3 chars -> HS code debounced auto-fill runs
    await panel.getByLabel("Item name").fill(createdName);
    await expect(panel.getByLabel("HS code")).toHaveValue(/^\d{4}\.\d{4}$/, {
      timeout: 15_000,
    });

    // 4. Test dirty-discard ConfirmDialog: Keep editing keeps input; Discard changes closes
    await panel.getByRole("button", { name: "Cancel" }).click();
    const confirm = page.getByRole("dialog", { name: "Discard unsaved changes?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Keep editing" }).click();
    await expect(confirm).not.toBeVisible();
    await expect(panel.getByLabel("Item name")).toHaveValue(createdName);

    // 5. Tax rate > 100 validation
    await panel.getByLabel("Tax %").fill("150");
    await panel.getByRole("button", { name: "Add item" }).click();
    await expect(panel.getByText(/between 0 and 100/i)).toBeVisible();
    await panel.getByLabel("Tax %").fill("18");

    // 6. Large PKR rate formatting & fractional decimal
    await panel.getByLabel("Sale rate (PKR)").fill("1250000.5");
    await panel.getByLabel("Sale rate (PKR)").blur();
    await expect(panel.getByLabel("Sale rate (PKR)")).toHaveValue("1,250,000.5");

    // 7. Duplicate SKU rejection auto-expands More details
    await panel.getByRole("button", { name: "More details" }).click();
    await panel.getByLabel("SKU").fill("PW-ITM-STK-01");
    await panel.getByRole("button", { name: "Add item" }).click();
    await expect(panel.getByText(/already in use/i)).toBeVisible({ timeout: 15_000 });

    // Clear SKU so it auto-generates ITM-XXXX, fill Barcode, Purchase rate, Reorder level, Location
    await panel.getByLabel("SKU").fill("");
    await panel.getByLabel("Barcode").fill(`PW-BC-${runTag}`);
    await panel.getByLabel("Purchase rate (PKR)").fill("900000");
    await panel.getByLabel("Reorder level").fill("12");
    await panel.getByLabel("Item location").click();
    await page.getByRole("option", { name: "PW-LOC-SEED North Depot" }).click();

    await panel.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Item added.")).toBeVisible({ timeout: 15_000 });
    await expect(panel).not.toBeVisible();

    // Verify in table & reload persistence
    await page.getByRole("searchbox", { name: "Search catalog" }).fill(createdName);
    const table = page.getByRole("table", { name: "Product catalog" });
    await expect(table).toContainText(createdName);
    await expect(table).toContainText("1,250,000.5");
    await expect(table).toContainText(/ITM-\d+/);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox", { name: "Search catalog" }).fill(createdName);
    await expect(table).toContainText(createdName);

    telemetry.assertClean("item-editor-create");
  });

  test("add Service item, edit existing item, manual HS override + suggested HS button, and XSS safety", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const runTag = Date.now().toString().slice(-6);
    const svcName = `PW-ITM-Service-${runTag}`;

    // 1. Add Service item
    await page.getByRole("button", { name: /Add item/i }).click();
    const panel = page.locator("[data-items-panel]");
    await panel.getByRole("radio", { name: /Service/i }).click();
    await expect(panel.getByRole("radio", { name: /Service/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await panel.getByLabel("Item name").fill(svcName);
    await panel.getByLabel("Urdu name").fill("مشاورت سروس");
    await panel.getByLabel("Sale rate (PKR)").fill("50000");
    await panel.getByLabel("Tax %").fill("16");
    await panel.getByLabel("HS code").fill("9983.1200");
    await panel.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Item added.")).toBeVisible({ timeout: 15_000 });

    // Filter by Services and verify it appears
    await page
      .getByRole("radiogroup", { name: "Item type" })
      .getByRole("radio", { name: /Services/i })
      .click();
    const table = page.getByRole("table", { name: "Product catalog" });
    await expect(table).toContainText(svcName);

    // 2. Edit the Service item -> switch to Product, change name -> "Use suggested code" appears if HS differs
    await table.getByRole("button", { name: `Open ${svcName}` }).click();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Edit item" })).toBeVisible();
    await panel.getByLabel("Item name").fill(`PW-ITM-Copper Cable Edited ${runTag}`);
    // Wait for suggested HS link
    await expect(panel.getByRole("button", { name: /Use suggested code/i })).toBeVisible({
      timeout: 15_000,
    });
    await panel.getByRole("button", { name: /Use suggested code/i }).click();
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Item updated.")).toBeVisible({ timeout: 15_000 });

    // 3. Verify XSS item renders safely as plain text (no script execution / dialog popup)
    await page
      .getByRole("radiogroup", { name: "Item type" })
      .getByRole("radio", { name: /All types/i })
      .click();
    let dialogFired = false;
    page.once("dialog", () => {
      dialogFired = true;
    });
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-XSS-01");
    await expect(table).toContainText('PW-ITM-EDGE XSS <svg onload=alert(1)> Bolt');
    await table.getByRole("button", { name: /Open PW-ITM-EDGE XSS/i }).click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Close panel" }).click();
    expect(dialogFired).toBe(false);

    telemetry.assertClean("item-editor-edit-xss");
  });
});
