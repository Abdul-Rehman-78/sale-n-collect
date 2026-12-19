import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow, selectClientFromDropdown } from "./helpers";

test.describe("Sales Module — Quotation, Sale Order & Delivery Challan Flows", () => {
  test("Sales Quotation full lifecycle: validation -> table editor -> save draft -> review -> post -> convert to Sale Order", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_quotation/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    await assertNoHorizontalOverflow(page, "New Sales Quotation");

    // 1. Trigger Review with empty fields -> should show validation error
    const reviewBtn = page.getByRole("button", { name: /review quotation/i }).first();
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toBeVisible({ timeout: 15_000 });

    // 2. Select Client via quotation combobox
    const clientCombobox = page.getByRole("combobox", { name: /client name/i }).first();
    await expect(clientCombobox).toBeVisible();
    await clientCombobox.click();
    await clientCombobox.fill("PW Sales Enterprise");
    const clientOpt = page.getByRole("option", { name: /PW Sales Enterprise/i }).first();
    await expect(clientOpt).toBeVisible({ timeout: 10_000 });
    await clientOpt.click();

    // 3. Fill Contact & WhatsApp phone
    await page.getByLabel(/contact name/i).fill("Bilal Ahmed");
    await page.getByLabel(/contact email/i).fill("bilal@pw-sales-test.example");
    const phoneInput = page.getByLabel(/whatsapp phone/i);
    await phoneInput.fill("03001234567");
    await page.getByLabel(/project reference/i).fill("PRJ-PW-E2E");

    // 4. Quotation Table Editor: add row & enter amounts
    const row1Item = page.getByLabel(/row 1, item/i).first();
    await row1Item.fill("Hydraulic Valve");
    await page.getByLabel(/row 1, description/i).first().fill("Stainless 2-inch");
    await page.getByLabel(/row 1, amount/i).first().fill("12500");

    await page.getByRole("button", { name: /add row/i }).click();
    await page.getByLabel(/row 4, item/i).first().fill("Installation");
    await page.getByLabel(/row 4, amount/i).first().fill("2500");

    // Total should be PKR 15,000
    await expect(page.locator("body")).toContainText("15,000");

    // 5. Save Draft
    await page.getByRole("button", { name: /save draft/i }).first().click();
    await page.waitForURL(/\/docs\/sale_quotation\/(?!new)[^/]+$/, { timeout: 30_000, waitUntil: "commit" });
    await expect(page.locator("body")).toContainText(/draft/i, { timeout: 15_000 });

    // 6. Review & Post
    await page.getByRole("button", { name: /review quotation/i }).first().click();
    await expect(page.getByRole("button", { name: /back to editing/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^post$/i }).first().click();
    await expect(page.locator("body")).toContainText(/posted/i, { timeout: 40_000 });

    // 7. Convert Quotation -> Sale Order
    const convertBtn = page.getByRole("button", { name: /convert to sale order/i }).first();
    await expect(convertBtn).toBeVisible({ timeout: 15_000 });
    await convertBtn.click();
    await page.waitForURL("**/docs/sale_order/**", { timeout: 45_000, waitUntil: "commit" });
    await expect(page.locator("body")).toContainText(/converted from|created from/i, { timeout: 30_000 });

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Sale Order -> Delivery Challan -> Sale Invoice conversion chain & duplicate conversion confirm dialog", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const telemetry = attachTelemetry(page);

    // 1. Create a fresh Sale Order via /docs/sale_order/new
    await page.goto("/docs/sale_order/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await assertNoHorizontalOverflow(page, "New Sale Order");

    // Trigger Review validation first
    await page.getByRole("button", { name: /review sale order/i }).first().click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toBeVisible({ timeout: 15_000 });

    // Select client
    await selectClientFromDropdown(page, "PW Sales Enterprise");
    await page.locator("#sale-doc-po").fill("CUST-PO-E2E-1");

    // Enter line item
    const descInput = page.getByRole("combobox", { name: /^item 1$/i }).first();
    await descInput.fill("PW SO Steel Rod");
    await descInput.press("Tab");

    await page.getByRole("textbox", { name: /^quantity 1$/i }).first().fill("4");
    const rateInput = page.getByRole("textbox", { name: /^rate 1$/i }).first();
    await rateInput.fill("1000");
    await rateInput.press("Tab");

    // 4 * 1000 * 1.18 = 4,720
    const summary = page.locator('[data-invoice-field="grandTotal"]:visible').first();
    await expect(summary).toContainText("4,720");

    // Test Print Preview in Edit Mode
    await page.getByRole("button", { name: /print preview/i }).first().click();
    const previewDialog = page.getByRole("dialog", { name: /print preview/i }).first();
    await expect(previewDialog).toBeVisible({ timeout: 15_000 });
    await expect(previewDialog).toContainText(/PW SO Steel Rod/i, { timeout: 15_000 });
    await previewDialog.getByRole("button", { name: /close/i }).click();
    await expect(previewDialog).toBeHidden();

    // Save Draft -> Review -> Post
    await page.getByRole("button", { name: /save draft/i }).first().click();
    await page.waitForURL(/\/docs\/sale_order\/(?!new)[^/]+$/, { timeout: 30_000, waitUntil: "commit" });
    const soUrl = page.url();

    await page.getByRole("button", { name: /review sale order/i }).first().click();
    await expect(page.getByRole("button", { name: /back to editing/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^post$/i }).first().click();
    await expect(page.locator("body")).toContainText(/posted/i, { timeout: 40_000 });

    // 2. Convert Sale Order -> Delivery Challan
    await page.getByRole("button", { name: /convert to delivery challan/i }).first().click();
    await page.waitForURL("**/docs/delivery_challan/**", { timeout: 45_000, waitUntil: "commit" });

    // Review & Post Delivery Challan
    await page.getByRole("button", { name: /review delivery challan/i }).first().click();
    await expect(page.getByRole("button", { name: /^post$/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^post$/i }).first().click();
    await expect(page.locator("body")).toContainText(/posted/i, { timeout: 40_000 });

    // Verify DocumentChainLinks on Delivery Challan points back to SO
    await expect(page.locator("body")).toContainText(/created from/i, { timeout: 30_000 });

    // 3. Convert Delivery Challan -> Sale Invoice
    await page.getByRole("button", { name: /convert to sale invoice/i }).first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 45_000, waitUntil: "commit" });
    await expect(page.locator("body")).toContainText("4,720");

    // 4. Go back to SO and click Convert again -> verify Duplicate Confirmation dialog
    await page.goto(soUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /convert to delivery challan/i }).first().click();
    const dupDialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).first();
    await expect(dupDialog).toBeVisible({ timeout: 30_000 });
    await expect(dupDialog).toContainText(/already exists/i);
    await dupDialog.getByRole("button", { name: /keep editing|cancel/i }).first().click();

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
