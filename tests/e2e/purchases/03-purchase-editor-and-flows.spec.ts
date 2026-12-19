import { expect, test } from "@playwright/test";
import { PURCHASE_DOC_TYPES, attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Purchases Module — Document Editor, Calculations & Lifecycle", () => {
  test("Purchase Order full lifecycle: validation -> save draft -> edit lines/totals -> review -> post -> edit posted -> discard", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_order/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    await assertNoHorizontalOverflow(page, "New Purchase Order");

    // 1. Trigger Review with empty vendor & zero rate -> should show validation issues
    const reviewBtn = page.getByRole("button", { name: /review/i }).first();
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 10_000 });

    // 2. Select vendor from PartySelectField
    const vendorBtn = page.getByRole("button", { name: /^vendor$/i }).first();
    await vendorBtn.click();
    const options = page.getByRole("option");
    await expect(options.first()).toBeVisible({ timeout: 10_000 });
    const optionTexts = await options.allTextContents();
    const mirzaCount = optionTexts.filter((t) => t.trim().startsWith("Mirza Traders")).length;
    expect(mirzaCount, `Duplicate vendor rows in dropdown: ${JSON.stringify(optionTexts)}`).toBeLessThanOrEqual(1);

    await options.first().click();

    // 3. Enter line item: custom item description, qty=2, rate=1500, tax=18%
    const descInput = page.getByRole("combobox", { name: /^item 1$/i }).first();
    await descInput.fill("PW Test Steel Bolt");
    await descInput.press("Tab");

    const qtyInput = page.getByRole("textbox", { name: /^quantity 1$/i }).first();
    await qtyInput.fill("2");

    const rateInput = page.getByRole("textbox", { name: /^rate 1$/i }).first();
    await rateInput.fill("1500");
    await rateInput.press("Tab");

    // Verify totals: 2 * 1500 = 3,000 subtotal, 18% = 540 tax, 3,540 grand total
    const summary = page.locator('[data-invoice-field="grandTotal"]:visible').first();
    await expect(summary).toContainText("3,540");

    // 4. Add a second line
    const addLineBtn = page.getByRole("button", { name: /add line/i }).first();
    await addLineBtn.click();
    const descInput2 = page.getByRole("combobox", { name: /^item 2$/i }).first();
    await descInput2.fill("PW Test Washer");
    const rateInput2 = page.getByRole("textbox", { name: /^rate 2$/i }).first();
    await rateInput2.fill("500");
    await rateInput2.press("Tab");

    // Total should now be (3000 + 500) * 1.18 = 4,130
    await expect(summary).toContainText("4,130");

    // 5. Open Notes & Discount, apply 130 discount -> grand total 4,000
    await page.getByRole("button", { name: /notes & discount/i }).click();
    await page.locator("#purchase-doc-notes").fill("PW Automated E2E Test PO");
    const discountInput = page.locator("#purchase-doc-discount");
    await discountInput.fill("130");
    await discountInput.press("Tab");
    await expect(summary).toContainText("4,000");

    // 6. Save Draft
    await page.getByRole("button", { name: /save draft/i }).first().click();
    await page.waitForURL(/\/docs\/purchase_order\/(?!new)[^/]+$/, { timeout: 30_000, waitUntil: "commit" });
    const createdUrl = page.url();
    await expect(page.locator("body")).toContainText(/draft/i, { timeout: 15_000 });

    // 7. Click Review -> enter Review mode -> Post
    await page.getByRole("button", { name: /review/i }).first().click();
    await expect(page.getByRole("button", { name: /back to editing/i }).first()).toBeVisible({ timeout: 15_000 });
    const postBtn = page.getByRole("button", { name: /^post$/i }).first();
    await postBtn.click();
    await expect(page.locator("body")).toContainText(/posted/i, { timeout: 40_000 });

    // 8. Edit posted document -> make dirty -> Discard edits -> Confirm dialog
    await page.getByRole("button", { name: /edit purchase order/i }).first().click();
    await page.getByRole("textbox", { name: /^quantity 1$/i }).first().fill("5");
    await page.getByRole("button", { name: /discard edits/i }).first().click();
    const discardConfirm = page.getByRole("button", { name: /discard/i }).last();
    await expect(discardConfirm).toBeVisible();
    await discardConfirm.click();

    await expect(page.locator("body")).toContainText("4,000");
    expect(createdUrl).toContain("/docs/purchase_order/");
    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("All 4 enabled purchase document /new editors load cleanly with correct reference row visibility", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    for (const docType of PURCHASE_DOC_TYPES) {
      await page.goto(`/docs/${docType.type}/new`, { waitUntil: "domcontentloaded" });
      await expect(page.locator('[data-invoice-field="partyId"]')).toBeVisible({ timeout: 15_000 });
      if (docType.hasRefRow) {
        await expect(page.locator("#purchase-doc-po"), `${docType.type} should show PO No`).toBeVisible();
        await expect(page.locator("#purchase-doc-challan"), `${docType.type} should show Delivery Challan`).toBeVisible();
      } else {
        await expect(page.locator("#purchase-doc-po"), `${docType.type} should hide PO No`).toHaveCount(0);
      }
      await assertNoHorizontalOverflow(page, `New ${docType.type}`);
    }
    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Posted PO & GRN detail view: Convert PO -> GRN -> Purchase Invoice", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/docs/purchase_order", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("PO-0001");
    const poLink = page.getByText("PO-0001").first();
    await expect(poLink).toBeVisible({ timeout: 10_000 });
    await poLink.click();
    await page.waitForURL("**/docs/purchase_order/**", { timeout: 15_000, waitUntil: "commit" });

    const convertToGrnBtn = page.getByRole("button", { name: /convert to goods receipt/i }).first();
    await expect(convertToGrnBtn).toBeVisible({ timeout: 10_000 });
    await convertToGrnBtn.click();

    // Wait for either direct redirect to GRN or the duplicate-conversion ConfirmDialog
    const dupConfirmBtn = page.getByRole("dialog").getByRole("button", { name: /convert to goods receipt/i }).first();
    const outcome = await Promise.race([
      page.waitForURL("**/docs/goods_receipt/**", { timeout: 45_000, waitUntil: "commit" }).then(() => "navigated" as const),
      dupConfirmBtn.waitFor({ state: "visible", timeout: 40_000 }).then(() => "dup" as const),
    ]);
    if (outcome === "dup") {
      await dupConfirmBtn.click();
      await page.waitForURL("**/docs/goods_receipt/**", { timeout: 45_000, waitUntil: "commit" });
    }
    // Converted GRN opens as draft in edit mode; review & post it, then verify Convert to Purchase Invoice
    await page.getByRole("button", { name: /review goods receipt/i }).first().click();
    await expect(page.getByRole("button", { name: /^post$/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^post$/i }).first().click();
    await expect(page.getByRole("button", { name: /convert to purchase invoice/i }).first()).toBeVisible({
      timeout: 30_000,
    });
  });
});
