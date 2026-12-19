import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow, selectClientFromDropdown } from "./helpers";

test.describe("Sales Module — Sale Invoice, Non-Tax Sale Invoice & Sale Return", () => {
  test("Sale Invoice: production-only enforcement, validation, FBR Exempt Goods 0% lock, catalog auto-add, draft -> review -> post -> edit -> discard", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    await assertNoHorizontalOverflow(page, "New Sale Invoice");

    // 1. Verify production-only enforcement (no Sandbox toggle/scenario UI for company admin)
    await expect(page.getByText(/sandbox test scenario/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /confirm sandbox/i })).toHaveCount(0);

    // 2. Click Review invoice with empty client & zero rate -> InvoiceIssuesAlert + locateIssue
    const reviewBtn = page.getByRole("button", { name: /review invoice/i }).first();
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();
    const alertBox = page.locator('[role="alert"]:not(#__next-route-announcer__)').first();
    await expect(alertBox).toBeVisible({ timeout: 25_000 });

    // Click issue button inside alert -> focuses client field
    await alertBox.getByRole("button").first().click();

    // 3. Select Client
    await selectClientFromDropdown(page, "PW Sales Enterprise");
    await page.locator("#invoice-po").fill("PO-E2E-SI-01");
    await page.locator("#invoice-challan").fill("DC-E2E-SI-01");

    // 4. Enter custom item (auto-saves on blur) + HS code + qty + rate
    const uniqueItem = `PW AutoCatalog Bolt ${Date.now()}`;
    const descInput = page.getByRole("combobox", { name: /^item 1$/i }).first();
    await descInput.fill(uniqueItem);
    await descInput.press("Tab");

    await page.getByRole("textbox", { name: /hs code item 1/i }).first().fill("7318.1590");
    await page.getByRole("textbox", { name: /^quantity 1$/i }).first().fill("2");
    const rateInput = page.getByRole("textbox", { name: /^rate 1$/i }).first();
    await rateInput.fill("1500");
    await rateInput.press("Tab");

    const summary = page.locator('[data-invoice-field="grandTotal"]:visible').first();
    await expect(summary).toContainText("3,540");
    // Compact PKR amount in words should be visible for admin
    await expect(page.locator(".invoice-editor-summary")).toContainText(/thousand/i);

    // 5. Open FBR details expander -> test Exempt Goods sets Tax % to 0 readOnly
    const fbrToggle = page.getByRole("button", { name: /fbr details/i }).first();
    await expect(fbrToggle).toBeVisible({ timeout: 10_000 });
    await fbrToggle.click();

    const saleTypeBtn = page.getByRole("button", { name: /^sale type$/i }).first();
    await expect(saleTypeBtn).toBeVisible();
    await saleTypeBtn.click();
    const exemptOpt = page.getByRole("option", { name: /exempt goods/i }).first();
    await expect(exemptOpt).toBeVisible({ timeout: 10_000 });
    await exemptOpt.click();

    const taxInput = page.getByRole("textbox", { name: /tax percentage item 1/i }).first();
    await expect(taxInput).toHaveValue("0");
    await expect(taxInput).toHaveAttribute("readonly", "");
    await expect(summary).toContainText("3,000");

    // Switch back to Standard Rate
    await saleTypeBtn.click();
    const stdOpt = page.getByRole("option", { name: /goods at standard rate/i }).first();
    await stdOpt.click();
    await expect(taxInput).toHaveValue("18");
    await expect(summary).toContainText("3,540");

    // 6. Add Notes & Discount (discount 40 -> 3,500)
    await page.getByRole("button", { name: /notes & discount/i }).click();
    await page.locator("#invoice-notes").fill("PW Automated Sales E2E Test Invoice");
    const discountInput = page.locator("#invoice-discount");
    await discountInput.fill("40");
    await discountInput.press("Tab");
    await expect(summary).toContainText("3,500");

    // 7. Save draft -> URL updates to /docs/sale_invoice/[ref]
    await page.getByRole("button", { name: /save draft/i }).first().click();
    await page.waitForURL(/\/docs\/sale_invoice\/(?!new)[^/]+$/, { timeout: 30_000, waitUntil: "commit" });
    await expect(page.locator("body")).toContainText(/draft/i, { timeout: 15_000 });

    // 8. Review -> Print preview -> Post only
    await page.getByRole("button", { name: /review invoice/i }).first().click();
    await expect(page.getByRole("button", { name: /back to editing/i }).first()).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: /print preview/i }).first().click();
    const previewDialog = page.getByRole("dialog", { name: /print preview/i }).first();
    await expect(previewDialog).toBeVisible({ timeout: 15_000 });
    await expect(previewDialog).toContainText(/TAX INVOICE/i, { timeout: 15_000 });
    await previewDialog.getByRole("button", { name: /close/i }).click();
    await expect(previewDialog).toBeHidden();

    await page.getByRole("button", { name: /post only/i }).first().click();
    await expect(page.locator("body")).toContainText(/awaiting fbr submission/i, { timeout: 60_000 });

    // 9. Edit posted invoice -> change qty -> Discard edits -> Confirm dialog -> original total restored
    await page.getByRole("button", { name: /edit invoice/i }).first().click();
    await page.getByRole("textbox", { name: /^quantity 1$/i }).first().fill("5");
    await page.getByRole("button", { name: /discard edits/i }).first().click();
    const discardConfirm = page.getByRole("button", { name: /discard changes/i }).last();
    await expect(discardConfirm).toBeVisible();
    await discardConfirm.click();

    await expect(page.locator("body")).toContainText("3,500");
    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Seeded FBR states: Failed SI-PW-003 (PRAL 0052 + FbrHistory + Snapshot) & Fiscalized SI-PW-004 (locked)", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // 1. Open SI-PW-003 (failed FBR)
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-PW-003");
    await page.getByText("SI-PW-003").first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 15_000 });

    await expect(page.locator("body")).toContainText(/FBR submission failed/i);
    await expect(page.locator("body")).toContainText("0052");
    await expect(page.getByRole("button", { name: /retry fbr/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /snapshot/i }).first()).toBeVisible();

    // Expand FbrHistory attempt details
    const attemptSummary = page.locator(".invoice-history-attempt summary").first();
    await expect(attemptSummary).toBeVisible();
    await attemptSummary.click();
    await expect(page.locator(".invoice-history")).toContainText("0052");

    // 2. Open SI-PW-004 (fiscalized FBR -> locked)
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-PW-004");
    await page.getByText("SI-PW-004").first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 15_000 });

    await expect(page.locator("body")).toContainText(/Accepted by FBR/i);
    await expect(page.locator("body")).toContainText("123456-DI-999001");
    await expect(page.locator("body")).toContainText(/Finalized/i);
    await expect(page.getByRole("button", { name: /edit invoice/i })).toHaveCount(0);

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Non-Tax Sale Invoice: tax locked to 0, totals exclude sales tax, save draft -> review -> post", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice_nontax/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await assertNoHorizontalOverflow(page, "New Non-Tax Sale Invoice");

    await selectClientFromDropdown(page, "PW Sales Enterprise");
    await page.getByRole("combobox", { name: /^item 1$/i }).first().fill("PW Non-Tax Goods");
    await page.getByRole("textbox", { name: /hs code item 1/i }).first().fill("7318.1590");
    await page.getByRole("textbox", { name: /^quantity 1$/i }).first().fill("3");
    const rateInput = page.getByRole("textbox", { name: /^rate 1$/i }).first();
    await rateInput.fill("1000");
    await rateInput.press("Tab");

    const taxInput = page.getByRole("textbox", { name: /tax percentage item 1/i }).first();
    await expect(taxInput).toHaveValue("0");
    await expect(taxInput).toHaveAttribute("readonly", "");

    const summary = page.locator('[data-invoice-field="grandTotal"]:visible').first();
    await expect(summary).toContainText("3,000");

    await page.getByRole("button", { name: /review invoice/i }).first().click();
    await expect(page.getByRole("button", { name: /post only/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /post only/i }).first().click();
    await expect(page.locator("body")).toContainText(/posted/i, { timeout: 40_000 });

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Sale Return: SaleReturnSourcePicker auto-fills FBR ref from SI-PW-004, validates 0029 without ref, and posts", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_return/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await assertNoHorizontalOverflow(page, "New Sale Return");

    await selectClientFromDropdown(page, "PW Sales Enterprise");

    // Pick SI-PW-004 from Original invoice picker
    const sourceBtn = page.getByRole("button", { name: /original invoice/i }).first();
    await expect(sourceBtn).toBeVisible();
    await sourceBtn.click();
    const siOpt = page.getByRole("option", { name: /SI-PW-004/i }).first();
    await expect(siOpt).toBeVisible({ timeout: 10_000 });
    await siOpt.click();

    const refInput = page.locator("#invoice-ref-no");
    await expect(refInput).toHaveValue("123456-DI-999001");

    // Fill line item
    await page.getByRole("combobox", { name: /^item 1$/i }).first().fill("PW Return Item");
    await page.getByRole("textbox", { name: /hs code item 1/i }).first().fill("7228.2090");
    await page.getByRole("textbox", { name: /^rate 1$/i }).first().fill("1000");

    // Clear Original FBR invoice no -> Review must reject with 0029 / Debit note requires original FBR invoice number
    await refInput.fill("");
    await page.getByRole("button", { name: /review sale return/i }).first().click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toContainText(
      /original fbr invoice number/i,
      { timeout: 25_000 },
    );

    // Restore FBR ref no -> Review -> Post only
    await refInput.fill("123456-DI-999001");
    await page.getByRole("button", { name: /review sale return/i }).first().click();
    await expect(page.getByRole("button", { name: /post only/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /post only/i }).first().click();
    await expect(page.locator("body")).toContainText(/posted/i, { timeout: 40_000 });

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
