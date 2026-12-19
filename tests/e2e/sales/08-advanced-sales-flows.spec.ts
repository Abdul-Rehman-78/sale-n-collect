import { expect, test } from "@playwright/test";
import {
  assertClean,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  selectClientFromDropdown,
} from "./helpers";

test.describe("Sales Module - 08 Advanced Sales Flows & Edge Cases", () => {
  test.setTimeout(120_000);

  test("1. Non-fiscal Sale Order omits FBR UI and preserves 0 rate and 0% tax across save & reload", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_order/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await dismissCookieBannerIfPresent(page);
    const retryBtn = page.getByRole("button", { name: /^retry$/i }).first();
    if (await retryBtn.isVisible().catch(() => false)) {
      await retryBtn.click();
    }
    await expect(page.getByRole("button", { name: /^save draft$/i }).first()).toBeEnabled({ timeout: 25_000 });

    await selectClientFromDropdown(page, "PW Sales Enterprise");

    // Non-fiscal sales docs should NOT render FBR details buttons or default FBR sale type pills
    await expect(page.getByRole("button", { name: /fbr details/i })).toHaveCount(0);
    await expect(page.getByText(/goods at standard rate/i)).toHaveCount(0);

    // Select zero-tax zero-rate catalog item
    const item1 = page.getByRole("combobox", { name: /^item 1$/i });
    await item1.click();
    await item1.fill("PW Zero Tax Exempt Material");
    const opt = page.getByRole("option", { name: /pw zero tax exempt material/i }).first();
    await expect(opt).toBeVisible({ timeout: 10_000 });
    await opt.click();

    const rate1 = page.getByRole("textbox", { name: /^rate 1$/i });
    const tax1 = page.getByRole("textbox", { name: /tax percentage item 1/i });
    await rate1.fill("0");
    await rate1.blur();
    await tax1.fill("0");
    await tax1.blur();

    await expect(tax1).toHaveValue("0");

    const saveDraftBtn = page.getByRole("button", { name: /^save draft$/i }).first();
    await expect(saveDraftBtn).toBeEnabled({ timeout: 15_000 });
    await saveDraftBtn.click();

    await page.waitForURL(/\/docs\/sale_order\/(?!new(?:$|\?))[^/?#]+/i, { timeout: 30_000 });
    const savedUrl = page.url();

    await page.reload();
    await expect(page).toHaveURL(savedUrl);

    // Confirm 0% tax and 0 rate survived reload
    await expect(page.getByRole("textbox", { name: /tax percentage item 1/i })).toHaveValue("0");
    await expect(page.getByRole("textbox", { name: /^rate 1$/i })).toHaveValue("");
    await expect(page.getByRole("textbox", { name: /^rate 1$/i })).toHaveAttribute("placeholder", "0");
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText(
      /(?:PKR|Rs)\s*0/i,
    );

    assertClean(telemetry, "Non-fiscal Sale Order 0 rate/tax");
  });

  test("2. Catalog saleRate (1,500) auto-fill vs purchaseRate (1,200) and line-by-line rate isolation", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice/new");
    await dismissCookieBannerIfPresent(page);

    await selectClientFromDropdown(page, "PW Sales Enterprise");

    const item1 = page.getByRole("combobox", { name: /^item 1$/i });
    await item1.click();
    await item1.fill("PW Stock Tracked Bearing");
    const bearOpt1 = page.getByRole("option", { name: /pw stock tracked bearing/i }).first();
    await expect(bearOpt1).toBeVisible({ timeout: 10_000 });
    await bearOpt1.click();

    // Must fill saleRate (1,500), NOT purchaseRate (1,200)
    const rate1 = page.getByRole("textbox", { name: /^rate 1$/i });
    await expect(rate1).toHaveValue("1,500");
    await expect(page.getByRole("textbox", { name: /tax percentage item 1/i })).toHaveValue("18");
    await expect(page.getByText(/49 left in stock/i)).toBeVisible();

    // Add second line with the same item and customize Line 2 rate
    await page.getByRole("button", { name: /^add line$/i }).click();
    const item2 = page.getByRole("combobox", { name: /^item 2$/i });
    await item2.click();
    await item2.fill("PW Stock Tracked Bearing");
    const bearOpt2 = page.getByRole("option", { name: /pw stock tracked bearing/i }).first();
    await expect(bearOpt2).toBeVisible({ timeout: 10_000 });
    await bearOpt2.click();

    const rate2 = page.getByRole("textbox", { name: /^rate 2$/i });
    await expect(rate2).toHaveValue("1,500");
    await rate2.fill("2000");
    await rate2.blur();
    await expect(rate2).toHaveValue("2,000");

    // Line 1 rate must remain untouched
    await expect(rate1).toHaveValue("1,500");

    // Change qty on Line 2 to 5 -> 50 - 1 - 5 = 44 left in stock
    const qty2 = page.getByRole("textbox", { name: /^quantity 2$/i });
    await qty2.fill("5");
    await qty2.blur();
    await expect(page.getByText(/44 left in stock/i).first()).toBeVisible();

    assertClean(telemetry, "Catalog saleRate & line isolation");
  });

  test("3. Debounced HS autofill, manual HS preservation, and FBR line discount + further tax math", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice/new");
    await dismissCookieBannerIfPresent(page);

    await selectClientFromDropdown(page, "PW Sales Enterprise");

    const item1 = page.getByRole("combobox", { name: /^item 1$/i });
    await item1.fill("Portland cement");
    await item1.press("Escape");
    await item1.blur();

    // Debounced FBR HS lookup (~350ms+) should populate an HS code for Portland cement
    const hs1 = page.getByRole("textbox", { name: /hs code item 1/i });
    await expect(hs1).toHaveValue(/^\d{4}\.\d{4}$/, { timeout: 15_000 });

    const rate1 = page.getByRole("textbox", { name: /^rate 1$/i });
    await rate1.fill("1000");
    await rate1.blur();

    const tax1 = page.getByRole("textbox", { name: /tax percentage item 1/i });
    await tax1.fill("18");
    await tax1.blur();

    // Expand FBR details on Line 1 and enter Line discount = 100, Further tax = 40
    await page.getByRole("button", { name: /fbr details/i }).first().click();
    const lineDiscount = page.getByLabel(/line discount/i).first();
    const furtherTax = page.getByLabel(/further tax/i).first();
    await lineDiscount.fill("100");
    await lineDiscount.blur();
    await furtherTax.fill("40");
    await furtherTax.blur();

    // Math: (1 * 1,000 - 100) = 900 excl ST; 18% of 900 = 162 sales tax; + 40 further tax = 1,102
    const grandTotalEl = page.locator('[data-invoice-field="grandTotal"]:visible').first();
    await expect(grandTotalEl).toContainText(/(?:PKR|Rs)\s*1,102/i);
    await expect(page.getByText(/(?:PKR|Rs)\s*900/i).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(/(?:PKR|Rs)\s*162/i).filter({ visible: true }).first()).toBeVisible();

    // Save draft and verify math survives reload
    const saveDraftBtn = page.getByRole("button", { name: /^save draft$/i }).first();
    await expect(saveDraftBtn).toBeEnabled({ timeout: 15_000 });
    await saveDraftBtn.click();
    await page.waitForURL(/\/docs\/sale_invoice\/(?!new(?:$|\?))[^/?#]+/i, { timeout: 30_000 });

    await page.reload();
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText(
      /(?:PKR|Rs)\s*1,102/i,
    );

    // Override HS manually with 7318.1590 -> Save draft -> reload -> manual HS must NOT be overwritten
    await hs1.fill("7318.1590");
    await hs1.blur();
    const saveDraftAfterEdit = page.getByRole("button", { name: /^save draft$/i }).first();
    await expect(saveDraftAfterEdit).toBeEnabled({ timeout: 15_000 });
    await saveDraftAfterEdit.click();
    await expect(page.getByText(/draft saved/i).first()).toBeVisible({ timeout: 25_000 });

    await page.reload();
    await expect(page.getByRole("textbox", { name: /hs code item 1/i })).toHaveValue("7318.1590", {
      timeout: 15_000,
    });

    assertClean(telemetry, "HS autofill, manual HS, FBR line math");
  });

  test("4. 3-hop Sales Chain Links (SO-PW-CHAIN-1 -> DC-PW-CHAIN-1 -> SI-PW-CHAIN-1) & live SO->DC discount", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice/SI-PW-CHAIN-1", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    // Verify Delivery Challan chain link & jump to DC-PW-CHAIN-1
    const dcLink = page.getByRole("link", { name: /DC-PW-CHAIN-1/i }).first();
    await expect(dcLink).toBeVisible({ timeout: 30_000 });
    await dcLink.click();
    await page.waitForURL(/\/docs\/delivery_challan\/(?!new(?:$|\?))[^/?#]+/i, { timeout: 30_000 });

    // Verify back link to SO-PW-CHAIN-1 and forward link to SI-PW-CHAIN-1
    await expect(page.getByRole("link", { name: /SI-PW-CHAIN-1/i }).first()).toBeVisible({
      timeout: 30_000,
    });
    const soLink = page.getByRole("link", { name: /SO-PW-CHAIN-1/i }).first();
    await expect(soLink).toBeVisible({ timeout: 30_000 });
    await soLink.click();
    await page.waitForURL(/\/docs\/sale_order\/(?!new(?:$|\?))[^/?#]+/i, { timeout: 30_000 });
    await expect(page.getByRole("link", { name: /DC-PW-CHAIN-1/i }).first()).toBeVisible({
      timeout: 30_000,
    });

    // Live SO with header discount = 200 -> Review -> Post -> Convert to Delivery Challan -> check discount carried over
    await page.goto("/docs/sale_order/new", { waitUntil: "domcontentloaded" });
    await selectClientFromDropdown(page, "PW Sales Enterprise");
    const item1 = page.getByRole("combobox", { name: /^item 1$/i });
    await item1.fill("Chain Discount Item");
    await item1.press("Escape");
    await page.getByRole("textbox", { name: /^quantity 1$/i }).fill("1");
    await page.getByRole("textbox", { name: /^rate 1$/i }).fill("1000");
    await page.getByRole("textbox", { name: /tax percentage item 1/i }).fill("18");

    await page.getByRole("button", { name: /notes & discount/i }).click();
    await page.locator("#sale-doc-discount").fill("200");
    await page.locator("#sale-doc-discount").blur();

    // 1000 + 180 - 200 = 980
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText(
      /(?:PKR|Rs)\s*980/i,
    );

    const reviewBtn = page.getByRole("button", { name: /review sale order/i }).first();
    await expect(reviewBtn).toBeEnabled({ timeout: 15_000 });
    await reviewBtn.click();

    const postBtn = page.getByRole("button", { name: /^post$/i }).first();
    await expect(postBtn).toBeVisible({ timeout: 15_000 });
    await expect(postBtn).toBeEnabled({ timeout: 15_000 });
    await postBtn.click();

    const convertBtn = page.getByRole("button", { name: /convert to delivery challan/i }).first();
    await expect(convertBtn).toBeVisible({ timeout: 40_000 });
    await convertBtn.click();
    await page.waitForURL("**/docs/delivery_challan/**", { timeout: 45_000, waitUntil: "commit" });

    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText(
      /(?:PKR|Rs)\s*980/i,
      { timeout: 25_000 },
    );

    const dcNotesBtn = page.getByRole("button", { name: /notes & discount/i }).first();
    if ((await dcNotesBtn.getAttribute("aria-expanded")) !== "true") {
      await dcNotesBtn.click();
    }
    await expect(page.locator("#sale-doc-discount")).toHaveValue("200", { timeout: 10_000 });

    assertClean(telemetry, "3-hop Sales chain & live SO->DC discount");
  });

  test("5. Sales Import confirm creates draft invoice (17,700) & CSV Spreadsheet Import creates multi-line draft", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/sales/import");
    await dismissCookieBannerIfPresent(page);

    // Part A: Confirm seeded Sales Import record pw-sale-inv-confirm.png
    const confirmRow = page.locator("tr", { hasText: "pw-sale-inv-confirm.png" }).first();
    await expect(confirmRow).toBeVisible({ timeout: 20_000 });
    await confirmRow.getByRole("link", { name: /review/i }).click();
    await page.waitForURL(/\/sales\/import\/[^/]+$/i, { timeout: 20_000 });

    const useCustBtn = page.getByRole("button", { name: /use pw sales enterprise/i }).first();
    await expect(useCustBtn).toBeVisible({ timeout: 15_000 });
    await useCustBtn.click();

    const createDraftBtn = page.getByRole("button", { name: /create draft/i }).first();
    await expect(createDraftBtn).toBeEnabled({ timeout: 15_000 });
    await createDraftBtn.click();
    await page.waitForURL(/\/docs\/sale_invoice\/(?!new(?:$|\?))[^/?#]+/i, {
      timeout: 45_000,
      waitUntil: "commit",
    });
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText(
      /(?:PKR|Rs)\s*17,700/i,
      { timeout: 20_000 },
    );

    // Part B: CSV Spreadsheet Import on /sales/import
    await page.goto("/sales/import");
    const headers = [
      "Customer name",
      "Customer NTN",
      "Invoice date",
      "Item name",
      "SKU",
      "HS code",
      "Unit",
      "Qty",
      "Rate",
      "Tax %",
      "Item name 2",
      "SKU 2",
      "HS code 2",
      "Unit 2",
      "Qty 2",
      "Rate 2",
      "Tax % 2",
      "PO number",
      "Delivery challan",
      "Notes",
      "Discount",
    ];
    const row1 = [
      "PW Meridian Retail Traders",
      "8912345-6",
      "2026-04-20",
      "CSV Alpha Sensor",
      "SKU-CSV-A1",
      "9026.1000",
      "pcs",
      "2",
      "500",
      "18",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "PO-CSV-99",
      "DC-CSV-99",
      "CSV imported",
      "0",
    ];
    const row2 = [
      "PW Meridian Retail Traders",
      "8912345-6",
      "2026-04-20",
      "CSV Beta Valve",
      "SKU-CSV-B2",
      "8481.8090",
      "pcs",
      "1",
      "1000",
      "18",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ];
    const csvContent = `${headers.join(",")}\n${row1.join(",")}\n${row2.join(",")}\n`;

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "sales-batch.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvContent, "utf-8"),
    });

    const importBtn = page.getByRole("button", { name: /^import$/i }).first();
    await expect(importBtn).toBeEnabled({ timeout: 10_000 });
    await importBtn.click();

    const importedInvLink = page
      .locator("tr", { hasText: /CSV Alpha Sensor/i })
      .locator('a[href*="/docs/sale_invoice/"]')
      .first();
    await expect(importedInvLink).toBeVisible({ timeout: 35_000 });
    await importedInvLink.click();
    await page.waitForURL(/\/docs\/sale_invoice\/(?!new(?:$|\?))[^/?#]+/i, {
      timeout: 35_000,
      waitUntil: "commit",
    });

    await expect(page.getByRole("combobox", { name: /^item 1$/i })).toHaveValue(/CSV Alpha Sensor/i, {
      timeout: 20_000,
    });
    await expect(page.getByRole("combobox", { name: /^item 2$/i })).toHaveValue(/CSV Beta Valve/i);
    // (2*500 + 1*1000) = 2000 + 360 (18%) = 2,360
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText(
      /(?:PKR|Rs)\s*2,360/i,
    );

    assertClean(telemetry, "Sales Import confirm & CSV Spreadsheet Import");
  });

  test("6. Document list row Delete (draft & posted DC with warning) and Fiscalized SI Delete protection", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // 6a. Delete draft Sale Order (SO-PW-DEL-DRAFT)
    await page.goto("/docs/sale_order");
    await dismissCookieBannerIfPresent(page);
    await page.getByRole("button", { name: /actions for SO-PW-DEL-DRAFT/i }).click();
    await page.getByRole("menuitem", { name: /^delete$/i }).click();
    const soDialog = page.getByRole("dialog");
    await expect(soDialog).toContainText(/SO-PW-DEL-DRAFT/i);
    await soDialog.getByRole("button", { name: /^delete$/i }).click();
    await expect(page.getByRole("link", { name: "SO-PW-DEL-DRAFT" })).toHaveCount(0, {
      timeout: 15_000,
    });

    // 6b. Delete posted Delivery Challan (DC-PW-DEL-POSTED) and verify stock/ledger reversal warning
    await page.goto("/docs/delivery_challan");
    await page.getByRole("button", { name: /actions for DC-PW-DEL-POSTED/i }).click();
    await page.getByRole("menuitem", { name: /^delete$/i }).click();
    const dcDialog = page.getByRole("dialog");
    await expect(dcDialog).toContainText(/stock and ledger entries/i);
    await dcDialog.getByRole("button", { name: /^delete$/i }).click();
    await expect(page.getByRole("link", { name: "DC-PW-DEL-POSTED" })).toHaveCount(0, {
      timeout: 15_000,
    });

    // 6c. Delete draft Sale Invoice (SI-PW-DEL-DRAFT)
    await page.goto("/docs/sale_invoice");
    await page.getByRole("button", { name: /actions for SI-PW-DEL-DRAFT/i }).click();
    await page.getByRole("menuitem", { name: /^delete$/i }).click();
    const siDialog = page.getByRole("dialog");
    await expect(siDialog).toContainText(/SI-PW-DEL-DRAFT/i);
    await siDialog.getByRole("button", { name: /^delete$/i }).click();
    await expect(page.getByRole("link", { name: "SI-PW-DEL-DRAFT" })).toHaveCount(0, {
      timeout: 15_000,
    });

    // 6d. Fiscalized Sale Invoice (SI-PW-004) must NOT expose Delete option
    const searchInput = page.getByPlaceholder(/search/i).first();
    await searchInput.fill("SI-PW-004");
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /actions for SI-PW-004/i }).click();
    await expect(page.getByRole("menuitem", { name: /^delete$/i })).toHaveCount(0);
    await page.keyboard.press("Escape");

    assertClean(telemetry, "Sales list delete & fiscalized protection");
  });
});
