import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, gotoPartiesPage } from "./helpers";

test.describe("04 - PartyListTable, Edit Dialog, Delete, Bulk Selection & XSS Safety", () => {
  test("list table record count, optional columns, tax formatting, and XSS safety", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    // Check seeded XSS payload did NOT execute
    const xssFlag = await page.evaluate(() => (window as unknown as { __pwPartyXss?: number }).__pwPartyXss);
    expect(xssFlag).toBeUndefined();

    const listSection = page.locator("div.flex.flex-col.gap-3").filter({ hasText: /records?/i });
    const countText = await listSection.locator("span").first().innerText();
    const expectedCount = Number.parseInt(countText, 10);
    const renderedRows = await listSection.locator("tbody tr[data-row-id]").count();
    expect(renderedRows).toBe(expectedCount);

    // Enable optional columns (Urdu name, CNIC, STRN)
    await listSection.getByRole("button", { name: /^Columns$/i }).click();
    await page.getByRole("menuitemcheckbox", { name: "Urdu name" }).click();
    await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
    await page.getByRole("menuitemcheckbox", { name: "STRN" }).click();
    await page.keyboard.press("Escape");

    // Verify seeded CNIC + Urdu + STRN client displays formatted tax IDs
    const cnicRow = listSection.locator("tbody tr", { hasText: "PW-EDGE Unreg CNIC Urdu Client" });
    await expect(cnicRow).toBeVisible();
    await expect(cnicRow).toContainText("المعروف ٹریڈرز لاہور");
    await expect(cnicRow).toContainText("35202-1234567-1");
    await expect(cnicRow).toContainText("32-77-8765-432-10");

    // Verify alphanumeric NTN displays intact
    const alphaRow = listSection.locator("tbody tr", { hasText: "PW-EDGE Alpha NTN Client" });
    await expect(alphaRow).toContainText("D123456-7");

    // Verify XSS text rendered literally as text, not HTML
    const xssRow = listSection.locator("tbody tr", { hasText: "PW-EDGE XSS" });
    await expect(xssRow).toContainText("<img src=x onerror=alert(1)>");
    await expect(xssRow.locator("img")).toHaveCount(0);

    // Verify Edit and Delete buttons fit inside viewport at 1440px without being pushed off-screen
    const editBtnBox = await cnicRow.getByRole("button", { name: /Edit/i }).boundingBox();
    expect(editBtnBox).not.toBeNull();
    expect((editBtnBox?.x ?? 0) + (editBtnBox?.width ?? 0)).toBeLessThanOrEqual(1440);

    // Search filter + Clear search
    const searchInput = listSection.getByLabel(/Search clients/i);
    await searchInput.fill("PW-EDGE Alpha NTN");
    await expect(listSection.locator("tbody tr[data-row-id]")).toHaveCount(1);
    await expect(listSection).toContainText(/1 of \d+ records/i);
    await listSection.getByRole("button", { name: "Clear search" }).click();
    await expect(listSection.locator("tbody tr[data-row-id]")).toHaveCount(expectedCount);

    telemetry.assertClean("list-table-xss-and-format");
  });

  test("Edit dialog: prefill, CNIC/STRN full typing, phone live validation, cancel discard, save persist, mobile layout", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const listSection = page.locator("div.flex.flex-col.gap-3").filter({ hasText: /records?/i });
    const targetRow = listSection.locator("tbody tr", { hasText: "PW-EDGE Full Optional Vendor" });
    await expect(targetRow).toBeVisible();

    await targetRow.getByRole("button", { name: /Edit PW-EDGE Full Optional Vendor/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Edit vendor" })).toBeVisible();

    // Check prefilled values
    await expect(dialog.locator("#edit-party-name")).toHaveValue("PW-EDGE Full Optional Vendor");
    await expect(dialog.locator("#edit-party-name-ur")).toHaveValue("پاک اسٹیل سپلائرز");
    await expect(dialog.locator("#edit-party-ntn")).toHaveValue("3334445");
    await expect(dialog.locator("#edit-party-cnic")).toHaveValue("61101-7654321-3");
    await expect(dialog.locator("#edit-party-strn")).toHaveValue("03-01-4200-001-19");

    // Check empty name disables Save changes
    await dialog.locator("#edit-party-name").fill("   ");
    await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();

    // Cancel discards unsaved edits
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    // Reopen -> original name restored
    await targetRow.getByRole("button", { name: /Edit PW-EDGE Full Optional Vendor/i }).click();
    await expect(dialog.locator("#edit-party-name")).toHaveValue("PW-EDGE Full Optional Vendor");

    // Test typing full 13-digit CNIC and 13-digit STRN character-by-character (catches maxLength=13 truncation bug!)
    const cnicInput = dialog.locator("#edit-party-cnic");
    await cnicInput.fill("");
    await cnicInput.pressSequentially("3520298765431");
    await expect(cnicInput).toHaveValue("35202-9876543-1");

    const strnInput = dialog.locator("#edit-party-strn");
    await strnInput.fill("");
    await strnInput.pressSequentially("3277876998877");
    await expect(strnInput).toHaveValue("32-77-8769-988-77");

    // Test live phone error message on short phone
    const phoneInput = dialog.locator("#edit-party-phone");
    await phoneInput.fill("0300123");
    await expect(dialog).toContainText(/too short/i);
    await expect(phoneInput).toHaveAttribute("aria-invalid", "true");

    // Fix phone to valid Pakistan mobile -> formatted as +92 3451234567 and error clears
    await phoneInput.fill("03451234567");
    await expect(phoneInput).not.toHaveAttribute("aria-invalid", "true");

    // Save changes and verify persistence
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Vendor updated")).toBeVisible({ timeout: 15_000 });
    await expect(dialog).toBeHidden();

    // Restore original CNIC/STRN so seeded state stays predictable
    await targetRow.getByRole("button", { name: /Edit PW-EDGE Full Optional Vendor/i }).click();
    await dialog.locator("#edit-party-cnic").fill("6110176543213");
    await dialog.locator("#edit-party-strn").fill("0301420000119");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();

    // Check Edit modal and mobile card list on mobile 390x844 viewport
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileCard = listSection.locator("article", { hasText: "PW-EDGE Full Optional Vendor" });
    await expect(mobileCard).toBeVisible();
    await mobileCard.getByRole("button", { name: /Edit PW-EDGE Full Optional Vendor/i }).click();
    await expect(dialog).toBeVisible();
    await assertNoHorizontalOverflow(page, "edit-dialog-mobile-390");
    await dialog.getByRole("button", { name: "Cancel" }).click();

    telemetry.assertClean("edit-dialog");
  });

  test("single delete, document-locked delete protection, drag-select & bulk delete", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients");

    // First create 3 disposable clients via bulk grid
    const bulkSection = page.locator("section").filter({ hasText: /Add clients in bulk/i });
    const suffix = Date.now().toString().slice(-6);
    const d1 = `PW-PTY-Del1-${suffix}`;
    const d2 = `PW-PTY-Del2-${suffix}`;
    const d3 = `PW-PTY-Del3-${suffix}`;

    await bulkSection.getByLabel("Name * row 1").fill(d1);
    await bulkSection.getByLabel("Name * row 2").fill(d2);
    await bulkSection.getByLabel("Name * row 3").fill(d3);
    await bulkSection.getByRole("button", { name: /Save 3 rows/i }).click();
    await expect(page.getByText(/3 clients saved/i)).toBeVisible({ timeout: 15_000 });

    const listSection = page.locator("div.flex.flex-col.gap-3").filter({ hasText: /records?/i });

    // Single Delete Cancel keeps record
    const row1 = listSection.locator("tbody tr", { hasText: d1 });
    await row1.getByRole("button", { name: new RegExp(`Delete ${d1}`) }).click();
    const confirmDialog = page.getByRole("dialog");
    await expect(confirmDialog).toContainText(`Delete ${d1}?`);
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(row1).toBeVisible();

    // Single Delete Confirm removes d1
    await row1.getByRole("button", { name: new RegExp(`Delete ${d1}`) }).click();
    await confirmDialog.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Record deleted")).toBeVisible({ timeout: 15_000 });
    await expect(row1).toHaveCount(0);

    // Attempt to delete document-locked client -> must fail gracefully and keep record
    const lockedRow = listSection.locator("tbody tr", { hasText: "PW-EDGE Document-Locked Client" });
    await expect(lockedRow).toBeVisible();
    await lockedRow.getByRole("button", { name: /Delete PW-EDGE Document-Locked Client/i }).click();
    await confirmDialog.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText(/used on a document/i)).toBeVisible({ timeout: 15_000 });
    await expect(lockedRow).toBeVisible();

    // Checkbox selection + floating bulk bar + Clear
    const listTable = listSection.locator("table");
    const cb2 = listTable.getByLabel(`Select ${d2}`);
    const cb3 = listTable.getByLabel(`Select ${d3}`);
    await cb2.check();
    await cb3.check();

    const toolbar = page.getByRole("toolbar", { name: "Actions for selected records" });
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toContainText("2 selected");

    await toolbar.getByRole("button", { name: "Clear" }).click();
    await expect(toolbar).toBeHidden();

    // Select d2, d3 AND Document-Locked Client -> Bulk Delete deletes d2 & d3 and keeps Document-Locked Client selected!
    await cb2.check();
    await cb3.check();
    await listTable.getByLabel("Select PW-EDGE Document-Locked Client").check();
    await expect(toolbar).toContainText("3 selected");

    await toolbar.getByRole("button", { name: "Delete" }).click();
    await expect(confirmDialog).toContainText("Delete 3 selected clients?");
    await confirmDialog.getByRole("button", { name: "Delete" }).click();

    await expect(page.getByText("2 deleted")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/1 kept\..*used on a document/i).last()).toBeVisible({ timeout: 15_000 });
    await expect(listSection.locator("tbody tr", { hasText: d2 })).toHaveCount(0);
    await expect(listSection.locator("tbody tr", { hasText: d3 })).toHaveCount(0);
    await expect(lockedRow).toBeVisible();
    // Failed record stays selected in toolbar
    await expect(toolbar).toContainText("1 selected");
    await toolbar.getByRole("button", { name: "Clear" }).click();

    // Real mouse drag-select across 3 consecutive checkbox cells
    const cbCells = listTable.locator("tbody tr[data-row-id] td:first-child");
    await cbCells.nth(0).scrollIntoViewIfNeeded();
    const box0 = await cbCells.nth(0).boundingBox();
    const box2 = await cbCells.nth(2).boundingBox();
    expect(box0 && box2).toBeTruthy();
    await page.mouse.move(box0!.x + box0!.width / 2, box0!.y + box0!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2, { steps: 8 });
    await page.waitForTimeout(100);
    await page.mouse.up();
    await expect(toolbar).toContainText("3 selected");
    await toolbar.getByRole("button", { name: "Clear" }).click();

    telemetry.assertClean("delete-and-bulk-delete");
  });
});
