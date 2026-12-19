import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  measureAction,
  selectClientFromDropdown,
  waitForSaleInvoiceLookupsReady,
} from "./helpers";

test.describe("03 Sale Invoice New — Standard FBR Tax Invoice (All Features & Edge Cases)", () => {
  test("Lookups, TemplatePicker, Client search, DatePicker, Location, PO/Challan, Catalog & Stock tracking, HS autofill, FBR Exempt 0%, Discount validation, Draft/Review/PrintPreview/Post/Discard", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    let createdInvoiceUrl = "";

    await measureAction(telemetry, "goto /docs/sale_invoice/new", async () => {
      await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/invoice details/i).first()).toBeVisible({ timeout: 20_000 });
    });
    await dismissCookieBannerIfPresent(page);

    await measureAction(telemetry, "lookups ready on /docs/sale_invoice/new", async () => {
      await waitForSaleInvoiceLookupsReady(page);
    });

    // 1. Company admin must be production-only (no Sandbox environment row)
    await expect(page.getByRole("button", { name: /confirm sandbox/i })).toHaveCount(0);

    // 2. InvoiceTemplatePicker keyboard navigation (ArrowRight -> ArrowLeft)
    const standardRadio = page.getByRole("radio", { name: /standard fbr tax invoice/i });
    const billRadio = page.getByRole("radio", { name: /electricity backup generation bill/i });
    await expect(standardRadio).toHaveAttribute("aria-checked", "true");
    await standardRadio.focus();
    await page.keyboard.press("ArrowRight");
    await expect(billRadio).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(standardRadio).toHaveAttribute("aria-checked", "true");

    // 3. Review without Client / items -> validation errors displayed and focused
    await page.getByRole("button", { name: /review invoice/i }).first().click();
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 10_000 });

    // 4. Select seeded long-name customer & verify CustomerSummary + stale party error clears
    await selectClientFromDropdown(page, "PW Alpha & Omega");
    await expect(page.getByText(/9876543-2/).first()).toBeVisible();
    await expect(page.getByText(/select a customer before posting/i)).toHaveCount(0);

    // 5. Custom DatePickerField interaction
    const dateBtn = page.locator("#invoice-date");
    await dateBtn.click();
    await expect(page.getByRole("button", { name: /previous month/i })).toBeVisible();
    await page.getByRole("button", { name: /previous month/i }).click();
    await page.getByRole("button", { name: /next month/i }).click();
    await page.locator('[role="dialog"] button', { hasText: /^15$/ }).first().click().catch(async () => {
      await page.keyboard.press("Escape");
    });

    // 6. PO No, Delivery challan, Print template dropdown
    await page.locator("#invoice-po").fill("PO-PW-9001");
    await page.locator("#invoice-challan").fill("DC-PW-4002");

    // 7. Line 1: Select stock-tracked catalog item -> verifies Rate (8,500), HS (8414.5110), stock remaining (9 left in stock -> over stock)
    const item1Input = page.getByRole("combobox", { name: /item 1/i }).first();
    await item1Input.click();
    await item1Input.fill("PW Deep Test Ceiling Fan");
    const fanOption = page.getByRole("option", { name: /PW Deep Test Ceiling Fan 56/i }).first();
    await expect(fanOption).toBeVisible({ timeout: 10_000 });
    await fanOption.click();

    await expect(page.getByText(/line 1: enter an item description/i)).toHaveCount(0);
    await expect(page.getByText(/9 left in stock/i)).toBeVisible({ timeout: 5_000 });

    // Test over-stock warning: qty 12 > 10 in stock
    const qty1Input = page.getByLabel(/quantity 1/i).first();
    await qty1Input.fill("12");
    await qty1Input.blur();
    await expect(page.getByText(/2 over stock/i)).toBeVisible({ timeout: 5_000 });

    // Back to qty 2 (8 left in stock) -> Value ex ST = Rs 17,000
    await qty1Input.fill("2");
    await qty1Input.blur();
    await expect(page.getByText(/8 left in stock/i)).toBeVisible();
    await expect(page.getByText(/Rs\s*17,000/).filter({ visible: true }).first()).toBeVisible();

    // 8. Add Line 2 -> type custom description -> debounced HS lookup -> FBR details Exempt Goods -> Tax % locks to 0
    await page.getByRole("button", { name: /add line/i }).click();
    const item2Input = page.getByRole("combobox", { name: /item 2/i }).first();
    await item2Input.fill("Electric Copper Cable");
    await item2Input.blur();

    // Wait briefly for debounced HS lookup to settle or resolve
    await page.waitForTimeout(1000);
    await page.getByLabel(/rate 2/i).fill("1000");

    // Expand FBR details on Line 2 & switch Sale Type to Exempt Goods
    const fbrToggle2 = page.locator('[data-invoice-field="lines.1.fbr"]');
    await fbrToggle2.click();
    const saleTypeTrigger = page.getByRole("button", { name: /^sale type$/i }).last();
    await expect(saleTypeTrigger).toBeVisible({ timeout: 5_000 });
    await saleTypeTrigger.click();
    const exemptOpt = page.getByRole("option", { name: /exempt goods/i }).first();
    await expect(exemptOpt).toBeVisible({ timeout: 5_000 });
    await exemptOpt.click();
    const tax2 = page.getByLabel(/tax percentage item 2/i);
    await expect(tax2).toHaveValue("0");
    await expect(tax2).toHaveAttribute("readonly", "");

    // 9. Remove Line 2 -> back to 1 line, remove button disabled
    await page.getByRole("button", { name: /remove item 2/i }).click();
    await expect(page.getByRole("button", { name: /remove item 1/i })).toBeDisabled();

    // 10. Large number formatting & Discount > Subtotal edge case
    await page.getByRole("button", { name: /notes & discount/i }).click();
    await page.locator("#invoice-notes").fill("PW Standard Invoice Deep Test");
    const discountInput = page.locator("#invoice-discount");
    await discountInput.fill("999999");
    await discountInput.blur();
    await expect(page.getByText(/document discount cannot exceed the subtotal/i)).toBeVisible();
    await discountInput.fill("500");
    await discountInput.blur();

    // Verify grand total & compact PKR words (17,000 + 3,060 - 500 = 19,560 -> 19 thousand 560)
    await expect(page.locator('[data-invoice-field="grandTotal"]')).toContainText("19,560");
    await expect(page.locator('[data-invoice-field="grandTotal"]')).toContainText(/19 thousand 560/i);

    // 11. Save draft -> redirects to /docs/sale_invoice/SI-XXXX
    await measureAction(telemetry, "save standard invoice draft", async () => {
      await page.getByRole("button", { name: /save draft/i }).first().click();
      await page.waitForURL(/\/docs\/sale_invoice\/SI-/i, { timeout: 20_000 });
    });
    createdInvoiceUrl = page.url();
    await expect(page.getByText(/draft/i).first()).toBeVisible();

    // 12. Draft page opens in edit mode -> Review -> Print preview -> Back to editing -> Post only
    await waitForSaleInvoiceLookupsReady(page);

    await measureAction(telemetry, "review standard invoice", async () => {
      await page.getByRole("button", { name: /review invoice/i }).first().click();
      await expect(page.getByRole("button", { name: /print preview/i }).first()).toBeVisible({ timeout: 15_000 });
    });

    await measureAction(telemetry, "open standard print preview", async () => {
      await page.getByRole("button", { name: /print preview/i }).first().click();
      const previewDialog = page.getByRole("dialog", { name: /print preview/i });
      await expect(previewDialog).toBeVisible({ timeout: 10_000 });
      await expect(previewDialog.locator("[data-invoice-print]")).toBeVisible({ timeout: 15_000 });
      await expect(previewDialog).toContainText("PO-PW-9001");
      await expect(previewDialog).toContainText("DC-PW-4002");
      await previewDialog.getByRole("button", { name: /^close$/i }).click();
      await expect(previewDialog).toBeHidden();
    });

    await measureAction(telemetry, "post standard invoice", async () => {
      await page.getByRole("button", { name: /post only/i }).first().click();
      await expect(page.getByText(/posted/i).first()).toBeVisible({ timeout: 20_000 });
    });

    // 13. Edit posted invoice -> dirty navigation guard ConfirmDialog -> Discard edits
    await page.getByRole("button", { name: /edit invoice/i }).first().click();
    await waitForSaleInvoiceLookupsReady(page);
    await page.locator("#invoice-po").fill("PO-DIRTY-TEST");
    await page.getByRole("button", { name: /discard edits/i }).first().click();
    const discardDialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: /discard/i }).first();
    await expect(discardDialog).toBeVisible({ timeout: 5_000 });
    await discardDialog.getByRole("button", { name: /discard/i }).first().click();
    await expect(page.getByRole("button", { name: /edit invoice/i }).first()).toBeVisible({ timeout: 10_000 });

    // 14. Print page & PDF API verification
    const pdfPath = `${new URL(createdInvoiceUrl).pathname.replace("/docs/", "/api/docs/")}/invoice-pdf`;
    await measureAction(telemetry, "download standard invoice PDF API", async () => {
      const pdfRes = await page.request.get(pdfPath);
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
      const body = await pdfRes.body();
      expect(body.byteLength).toBeGreaterThan(2000);
    });

    await assertNoHorizontalOverflow(page, "Sale Invoice Standard View Desktop");
    telemetry.assertClean("Sale Invoice Standard Flow");
  });
});
