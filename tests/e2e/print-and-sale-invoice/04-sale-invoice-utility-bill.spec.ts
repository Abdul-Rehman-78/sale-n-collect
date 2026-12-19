import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  measureAction,
  selectClientFromDropdown,
  waitForSaleInvoiceLookupsReady,
} from "./helpers";

test.describe("04 Sale Invoice New — Electricity Backup Generation Bill (All Features, Calculations & Edge Cases)", () => {
  test("Auto-fill from previous bill, Fresh customer, Meter reading edge cases, Negative adjustment, Edit overrides, Save draft & Reopen, Review, Print Preview, Post & PDF", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await waitForSaleInvoiceLookupsReady(page);

    // 1. Switch to Electricity Backup Generation Bill
    const billRadio = page.getByRole("radio", { name: /electricity backup generation bill/i });
    await expect(billRadio).toBeVisible();
    await measureAction(telemetry, "switch to Electricity Backup Generation Bill mode", async () => {
      await billRadio.click();
      await expect(billRadio).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("heading", { name: /bill details/i })).toBeVisible();
      await expect(page.getByRole("heading", { name: /meter readings/i })).toBeVisible();
      await expect(page.getByRole("heading", { name: /bill summary/i })).toBeVisible();
      // Standard Line items section must NOT be rendered in bill mode
      await expect(page.getByRole("heading", { name: /line items/i })).toHaveCount(0);
    });

    // 2. Select seeded customer WITH previous bill & tariffCategory ("PW Utility Resident Irfan")
    let prevReadingNum = 38731;
    await measureAction(telemetry, "select utility customer & load meter snapshot", async () => {
      await selectClientFromDropdown(page, "PW Utility Resident Irfan");
      // Previous reading (latest bill's currentReading), meter number (202013004008), meter type (Single Phase),
      // and tariff category (Residential) should auto-fill into "Filled from company and party details"!
      const autoCard = page.locator(".invoice-template-fields__autofilled");
      await expect(autoCard).toContainText("202013004008", { timeout: 10_000 });
      await expect(autoCard).toContainText("Residential", { timeout: 10_000 });
      const prevRowText = await autoCard
        .locator(".invoice-template-fields__autofilled-row", { hasText: /previous reading:/i })
        .innerText();
      const match = prevRowText.match(/(\d+)/);
      expect(match).not.toBeNull();
      prevReadingNum = Number(match![1]);
      expect(prevReadingNum).toBeGreaterThanOrEqual(38731);
    });

    // 3. Switch to fresh customer WITHOUT previous bill -> meter fields become visible and empty
    await selectClientFromDropdown(page, "PW Utility Fresh Consumer");
    await expect(page.locator("#tpl-meter-number")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("#tpl-meter-number")).toHaveValue("");
    await expect(page.locator("#tpl-meter-previousReading")).toBeVisible();
    await expect(page.locator("#tpl-buyer-tariffCategory")).toBeVisible();

    // Switch back to PW Utility Resident Irfan for carry-forward + calculation tests
    await selectClientFromDropdown(page, "PW Utility Resident Irfan");
    await expect(page.locator(".invoice-template-fields__autofilled")).toContainText(String(prevReadingNum), {
      timeout: 10_000,
    });

    // 4. Edge case: Current reading < Previous reading -> inline alert & blocks Review
    await page.locator("#tpl-meter-currentReading").fill(String(prevReadingNum - 731));
    await expect(page.getByRole("alert").filter({ hasText: /cannot be less than the previous reading/i })).toBeVisible();

    // Edge case: Current reading === Previous reading (0 consumed units) -> blocks Review
    await page.locator("#tpl-meter-currentReading").fill(String(prevReadingNum));
    await expect(page.getByRole("alert").filter({ hasText: /cannot be less than/i })).toHaveCount(0);

    // Fill Billing period (MonthPickerField) & Reading date (DatePickerField)
    await page.locator("#tpl-doc-billingPeriod").click();
    await page.getByRole("button", { name: /^oct$/i }).first().click();
    await page.locator("#tpl-doc-readingDate").click();
    await page.locator('[role="dialog"] button', { hasText: /^28$/ }).first().click();

    await page.getByRole("button", { name: /review invoice/i }).first().click();
    await expect(page.getByRole("alert").filter({ hasText: /consumed units must be more than zero/i }).first()).toBeVisible({
      timeout: 10_000,
    });

    // 5. Valid reading: prevReadingNum -> prevReadingNum + 1000 = 1,000 kWh
    // Energy charges = 1000 * 57.97 = 57,970
    // GST 18% = 10,434.6 -> rounded in Bill summary to 10,435
    // Income tax = 1000
    // Current bill = roundRupees(57970 + 10434.6 + 1000) = 69,405
    // Arrears = 2,500
    // Adjustment = -500
    const nextReadingNum = prevReadingNum + 1000;
    await page.locator("#tpl-meter-currentReading").fill(String(nextReadingNum));
    await page.locator("#tpl-totals-arrears").fill("2500");
    await page.locator("#tpl-totals-arrears").blur();
    await page.locator("#tpl-totals-incomeTax").fill("1000");
    await page.locator("#tpl-totals-incomeTax").blur();

    // Test negative adjustment capability!
    const adjInput = page.locator("#tpl-totals-adjustment");
    await adjInput.fill("-500");
    await adjInput.blur();
    await expect(adjInput).toHaveValue("-500");

    // Verify Bill summary numbers with negative adjustment (-500 -> 71,405)
    const expectedTotal = "71,405";
    const summary = page.locator(".invoice-bill-summary");
    await expect(summary).toContainText("57,970");
    await expect(summary).toContainText("10,435");
    await expect(summary).toContainText("69,405");
    await expect(summary).toContainText("2,500");
    await expect(summary).toContainText("-500");
    await expect(summary).toContainText(expectedTotal);

    // Notes section in utility bill mode must NOT expose Document discount
    await page.getByRole("button", { name: /^notes$/i }).click();
    await expect(page.locator("#invoice-notes")).toBeVisible();
    await expect(page.locator("#invoice-discount")).toHaveCount(0);

    // 6. Auto-filled card: Sales tax is derived and must not show a misleading Edit button; Due date opens on Edit
    const autoFilledCard = page.locator(".invoice-template-fields__autofilled");
    const salesTaxRow = autoFilledCard.locator(".invoice-template-fields__autofilled-row", { hasText: /^Sales tax:/i });
    await expect(salesTaxRow).toBeVisible();
    await expect(salesTaxRow.getByRole("button", { name: /edit/i })).toHaveCount(0);

    const editDueDateBtn = autoFilledCard
      .locator(".invoice-template-fields__autofilled-row", { hasText: /due date:/i })
      .getByRole("button", { name: /edit/i });
    await editDueDateBtn.click();
    await expect(page.locator("#tpl-doc-dueDate")).toBeVisible();

    // 7. Save draft -> verify reopening saved draft STILL shows Electricity Backup Generation Bill mode!
    await measureAction(telemetry, "save utility bill draft", async () => {
      await page.getByRole("button", { name: /save draft/i }).first().click();
      await page.waitForURL(/\/docs\/sale_invoice\/SI-/i, { timeout: 20_000 });
    });
    const billUrl = page.url();

    // Reopened draft MUST still be Electricity Backup Generation Bill with meter readings & bill summary!
    await waitForSaleInvoiceLookupsReady(page);
    await expect(page.getByRole("heading", { name: /bill summary/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("heading", { name: /meter readings/i })).toBeVisible();
    await expect(page.locator("#tpl-meter-currentReading")).toHaveValue(String(nextReadingNum));

    // 8. Review -> Print preview (renders 3-copy Backup Generation Bill HTML in iframe) -> Post only
    await measureAction(telemetry, "review utility bill", async () => {
      await page.getByRole("button", { name: /review invoice/i }).first().click();
      await expect(page.getByRole("button", { name: /print preview/i }).first()).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".invoice-bill-summary")).toContainText(expectedTotal);
    });

    await measureAction(telemetry, "open utility bill print preview", async () => {
      await page.getByRole("button", { name: /print preview/i }).first().click();
      const previewDialog = page.getByRole("dialog", { name: /print preview/i });
      await expect(previewDialog).toBeVisible({ timeout: 10_000 });
      const iframe = previewDialog.locator("iframe");
      await expect(iframe).toBeVisible({ timeout: 15_000 });
      const frame = previewDialog.frameLocator("iframe");
      await expect(frame.locator("body")).toContainText("PW Utility Resident Irfan", { timeout: 10_000 });
      await expect(frame.locator("body")).toContainText("57,970");
      await expect(frame.locator("body")).toContainText(expectedTotal);
      await previewDialog.getByRole("button", { name: /^close$/i }).click();
    });

    await measureAction(telemetry, "post utility bill", async () => {
      await page.getByRole("button", { name: /post only/i }).first().click();
      await expect(page.getByText(/posted/i).first()).toBeVisible({ timeout: 20_000 });
    });

    // 9. Verify view mode shows bill-relevant totals and meter info, and check Print / HTML / PDF routes
    await expect(page.locator(".invoice-bill-summary")).toContainText(expectedTotal);
    await expect(page.getByText(/202013004008/).first()).toBeVisible();
    const docPath = new URL(billUrl).pathname;
    const htmlRes = await page.request.get(docPath.replace("/docs/", "/api/docs/") + "/invoice-html");
    expect(htmlRes.status()).toBe(200);
    const htmlBody = await htmlRes.text();
    expect(htmlBody).toContain("BACKUP GENERATION BILL");
    expect(htmlBody).toContain("PW Utility Resident Irfan");
    expect(htmlBody).toContain(expectedTotal);

    await measureAction(telemetry, "download utility bill PDF API", async () => {
      const pdfRes = await page.request.get(docPath.replace("/docs/", "/api/docs/") + "/invoice-pdf");
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
      const pdfBuf = await pdfRes.body();
      expect(pdfBuf.byteLength).toBeGreaterThan(2000);
    });

    await page.goto(`${docPath}/print`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("iframe").first()).toBeVisible({ timeout: 15_000 });

    await assertNoHorizontalOverflow(page, "Utility Bill Print Frame");
    telemetry.assertClean("Sale Invoice Electricity Backup Generation Bill");
  });
});
