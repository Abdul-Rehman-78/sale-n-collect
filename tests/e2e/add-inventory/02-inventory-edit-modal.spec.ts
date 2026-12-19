import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, measureAction } from "./helpers";

test.describe("Inventory workspace — Edit item modal (ItemEditorPanel)", () => {
  test("01. Edit modal fields, validation, unsaved guard, stock tracking & persistence", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/add-inventory", { waitUntil: "domcontentloaded" });

    const search = page.getByLabel("Search inventory");
    await search.fill("PW-INV-EDIT");

    const row = page.locator("tbody tr", { hasText: "PW-INV-EDIT" });
    await expect(row).toBeVisible();

    // Open Edit modal
    const editBtn = row.getByRole("button", { name: /edit/i });
    const dialog = page.getByRole("dialog", { name: "Edit item" });
    await measureAction(telemetry, "Open Edit modal", async () => {
      await editBtn.click();
      await expect(dialog).toBeVisible();
    });
    await expect(dialog.getByLabel("Item name")).toHaveValue("PW-INV-EDIT Mutable Valve Widget");
    await expect(dialog.getByLabel("Sale rate (PKR)")).toHaveValue("4,500");
    await expect(dialog.getByLabel("Tax %")).toHaveValue("18");
    await expect(dialog.getByLabel("HS code")).toHaveValue("8481.8090");

    // Clean close without prompt
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    // Focus returns to Edit button
    await expect(editBtn).toBeFocused();

    // Re-open, make dirty, verify Discard unsaved changes confirmation
    await editBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Sale rate (PKR)").fill("4800");
    await dialog.getByRole("button", { name: "Cancel" }).click();

    const confirm = page.getByRole("alertdialog").or(page.getByText("Discard unsaved changes?").locator("../.."));
    await expect(page.getByText("Discard unsaved changes?")).toBeVisible();
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Sale rate (PKR)")).toHaveValue("4,800");

    // Validation edge cases: empty name & tax > 100
    await dialog.getByLabel("Item name").fill("   ");
    await dialog.getByLabel("Tax %").fill("120");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog.getByText("Enter an item name.")).toBeVisible();
    await expect(dialog.getByText("Tax percentage must be between 0 and 100.")).toBeVisible();

    // Fix fields, expand More details, duplicate SKU validation
    await dialog.getByLabel("Item name").fill("PW-INV-EDIT Mutable Valve Widget Updated");
    await dialog.getByLabel("Tax %").fill("18");
    await dialog.getByLabel("Sale rate (PKR)").fill("4950");

    await dialog.getByRole("button", { name: /more details/i }).click();
    const more = dialog.locator("#catalog-optional-fields");
    await expect(more).toBeVisible();
    await expect(more.getByLabel("SKU")).toHaveValue("PW-EDT-001");
    await expect(more.getByLabel("Purchase rate (PKR)")).toHaveValue("3,200");
    await expect(more.getByLabel("Reorder level")).toHaveValue("10");

    // Duplicate SKU check against PW-SVC-001
    await more.getByLabel("SKU").fill("PW-SVC-001");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog.getByText(/SKU is already in use|Choose a different SKU/i).first()).toBeVisible();

    // Restore SKU, turn Track available stock ON and set qty = 27.5
    await more.getByLabel("SKU").fill("PW-EDT-001");
    await more.getByLabel("Purchase rate (PKR)").fill("3500");
    await more.getByLabel("Reorder level").fill("12");
    await more.getByRole("checkbox").click();
    await more.getByLabel("Available stock quantity").fill("27.5");

    await measureAction(telemetry, "Save Edit modal changes", async () => {
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(dialog).toBeHidden({ timeout: 15_000 });
    });

    // Verify table reflects updates immediately
    await search.fill("PW-INV-EDIT");
    const updatedRow = page.locator("tbody tr", { hasText: "PW-INV-EDIT" });
    await expect(updatedRow).toContainText("PW-INV-EDIT Mutable Valve Widget Updated");
    await expect(updatedRow).toContainText("4,950");
    await expect(updatedRow).toContainText("3,500");
    await expect(updatedRow).toContainText("27.5");

    // Reload and verify persistence in DB
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByLabel("Search inventory").fill("PW-INV-EDIT");
    const reloadedRow = page.locator("tbody tr", { hasText: "PW-INV-EDIT" });
    await expect(reloadedRow).toContainText("PW-INV-EDIT Mutable Valve Widget Updated");
    await expect(reloadedRow).toContainText("27.5");

    // Switch Product -> Service in Edit modal -> hides Track available stock and clears stock on save
    await reloadedRow.getByRole("button", { name: /edit/i }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: /service/i }).click();
    await dialog.getByRole("button", { name: /more details/i }).click();
    await expect(dialog.getByText("Track available stock")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(reloadedRow).toContainText("Not tracked");

    // Restore back to product so state stays clean
    await reloadedRow.getByRole("button", { name: /edit/i }).click();
    await dialog.getByRole("radio", { name: /product/i }).click();
    await dialog.getByLabel("Item name").fill("PW-INV-EDIT Mutable Valve Widget");
    await dialog.getByLabel("Sale rate (PKR)").fill("4500");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    telemetry.assertClean("edit item modal");
  });

  test("02. Mobile full-screen Edit dialog layout & overflow check", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/add-inventory", { waitUntil: "domcontentloaded" });

    await page.getByLabel("Search inventory").fill("PW-INV-EDIT");
    const card = page.locator("article", { hasText: "PW-INV-EDIT" });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: /edit/i }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(380);
    expect(box!.height).toBeGreaterThanOrEqual(800);

    await assertNoHorizontalOverflow(page, "Edit dialog mobile 390px");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    telemetry.assertClean("edit modal mobile");
  });
});
