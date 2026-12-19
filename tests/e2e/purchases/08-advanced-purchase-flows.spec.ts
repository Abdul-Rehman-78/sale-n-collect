import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, dismissCookieBannerIfPresent } from "./helpers";

async function waitForEditorLookupsReady(page: Page) {
  await expect(page.locator("#party")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#party")).not.toHaveAttribute("aria-busy", "true", { timeout: 20_000 });
}

async function selectVendor(page: Page, namePattern: RegExp) {
  await waitForEditorLookupsReady(page);
  await page.locator("#party").click();
  const item = page.getByRole("option", { name: namePattern }).or(page.getByRole("menuitem", { name: namePattern })).first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  await item.click();
}

async function selectLineCatalogItem(page: Page, lineNumber: number, search: string, optionPattern: RegExp) {
  const combo = page.getByRole("combobox", { name: new RegExp(`^Item ${lineNumber}$`, "i") });
  await expect(combo).toBeVisible({ timeout: 10_000 });
  await combo.click();
  await combo.fill(search);
  const opt = page.getByRole("option", { name: optionPattern }).first();
  await expect(opt).toBeVisible({ timeout: 10_000 });
  await opt.click();
}

test.describe("Advanced Purchase Flows & Edge Cases (08)", () => {
  test("PI non-fiscal line omits FBR details and preserves typed 0 rate + 0% tax after reload", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await waitForEditorLookupsReady(page);

    // Purchase documents intentionally omit FBR per-line expander (`fbrData={null}`).
    await expect(page.getByRole("button", { name: /fbr details/i })).toHaveCount(0);

    await selectVendor(page, /PW Atlas Industrial Suppliers/i);
    await selectLineCatalogItem(page, 1, "PW Zero Tax", /PW Zero Tax Exempt Material/i);

    const qty1 = page.getByRole("textbox", { name: /^Quantity 1$/i });
    const rate1 = page.getByRole("textbox", { name: /^Rate 1$/i });
    const tax1 = page.getByRole("textbox", { name: /^Tax percentage item 1$/i });

    await qty1.fill("5");
    await rate1.fill("0");
    await tax1.fill("0");
    await tax1.blur();

    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText("0");

    const saveDraft = page.getByRole("button", { name: /^Save draft$/i }).first();
    await expect(saveDraft).toBeEnabled({ timeout: 10_000 });
    await saveDraft.click();

    await page.waitForURL(/\/docs\/purchase_invoice\/(?!new)[^/]+$/, { timeout: 30_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    await expect(page.getByRole("textbox", { name: /^Tax percentage item 1$/i })).toHaveValue("0", { timeout: 15_000 });
    const reloadedRate1 = page.getByRole("textbox", { name: /^Rate 1$/i });
    await expect(reloadedRate1).toHaveAttribute("placeholder", "0");
    await expect(reloadedRate1).toHaveValue("");
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText("0");
    telemetry.assertClean("PI zero rate and zero tax persistence");
  });

  test("Purchase rate auto-fills (not saleRate) and second line same item keeps line 1 rate isolated", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_order/new", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await waitForEditorLookupsReady(page);

    await selectVendor(page, /PW Atlas Industrial Suppliers/i);
    await selectLineCatalogItem(page, 1, "PW Stock Tracked", /PW Stock Tracked Bearing/i);

    const rate1 = page.getByRole("textbox", { name: /^Rate 1$/i });
    const qty1 = page.getByRole("textbox", { name: /^Quantity 1$/i });
    await expect(rate1).toHaveValue("1,200");

    await qty1.fill("2");
    await rate1.fill("9999");
    await rate1.blur();
    await expect(rate1).toHaveValue("9,999");

    await page.getByRole("button", { name: /^Add line$/i }).click();
    await selectLineCatalogItem(page, 2, "PW Stock Tracked", /PW Stock Tracked Bearing/i);

    const rate2 = page.getByRole("textbox", { name: /^Rate 2$/i });
    await expect(rate2).toHaveValue("1,200");
    await expect(rate1).toHaveValue("9,999");

    telemetry.assertClean("Second line same item isolation");
  });

  test("Chain links navigate PO -> GRN -> PI and live conversion preserves header discount", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);

    // 1. Seeded 3-hop chain navigation & discount verification
    await page.goto("/docs/purchase_order", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    const chainPoLink = page.getByRole("link", { name: /PO-PW-CHAIN-1/i }).first();
    await expect(chainPoLink).toBeVisible({ timeout: 20_000 });
    await chainPoLink.click();
    await page.waitForURL(/\/docs\/purchase_order\/[^/]+$/, { timeout: 20_000 });

    const toGrnLink = page.getByRole("link", { name: /Converted to.*GRN-PW-CHAIN-1/i });
    await expect(toGrnLink).toBeVisible({ timeout: 15_000 });
    await toGrnLink.click();
    await page.waitForURL(/\/docs\/goods_receipt\/[^/]+$/, { timeout: 20_000 });

    await expect(page.getByRole("link", { name: /Created from.*PO-PW-CHAIN-1/i })).toBeVisible({ timeout: 15_000 });
    const toPiLink = page.getByRole("link", { name: /Converted to.*PI-PW-CHAIN-1/i });
    await expect(toPiLink).toBeVisible({ timeout: 15_000 });
    await toPiLink.click();
    await page.waitForURL(/\/docs\/purchase_invoice\/[^/]+$/, { timeout: 20_000 });
    await expect(page.getByRole("link", { name: /Created from.*GRN-PW-CHAIN-1/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/11,300/).first()).toBeVisible();

    // 2. Live PO with header discount 200 -> Post -> Convert to GRN -> discount 200 preserved
    await page.goto("/docs/purchase_order/new", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await waitForEditorLookupsReady(page);
    await selectVendor(page, /PW Atlas Industrial Suppliers/i);

    const combo1 = page.getByRole("combobox", { name: /^Item 1$/i });
    await combo1.fill("QA Discount Preserve Pipe");
    await page.getByRole("textbox", { name: /^Quantity 1$/i }).fill("1");
    await page.getByRole("textbox", { name: /^Rate 1$/i }).fill("1000");
    await page.getByRole("textbox", { name: /^Tax percentage item 1$/i }).fill("18");

    const notesBtn = page.getByRole("button", { name: /notes & discount/i });
    await notesBtn.click();
    await page.locator("#purchase-doc-notes").fill("Preserve discount across PO to GRN");
    await page.locator("#purchase-doc-discount").fill("200");
    await page.locator("#purchase-doc-discount").blur();

    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText("980");

    const reviewBtn = page.getByRole("button", { name: /^Review purchase order$/i }).first();
    await expect(reviewBtn).toBeEnabled({ timeout: 10_000 });
    await reviewBtn.click();

    const postBtn = page.getByRole("button", { name: /^Post$/i }).first();
    await expect(postBtn).toBeVisible({ timeout: 15_000 });
    await postBtn.click();

    const convertGrnBtn = page.getByRole("button", { name: /Convert to Goods Receipt/i }).first();
    await expect(convertGrnBtn).toBeVisible({ timeout: 25_000 });
    await convertGrnBtn.click();

    await page.waitForURL(/\/docs\/goods_receipt\/(?!new)[^/]+$/, { timeout: 30_000 });
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText("980", { timeout: 15_000 });
    const grnNotesBtn = page.getByRole("button", { name: /notes & discount/i });
    if ((await grnNotesBtn.getAttribute("aria-expanded")) !== "true") {
      await grnNotesBtn.click();
    }
    await expect(page.locator("#purchase-doc-discount")).toHaveValue("200", { timeout: 10_000 });

    await page.getByRole("button", { name: /^Review goods receipt$/i }).first().click();
    await expect(page.getByRole("button", { name: /^Post$/i }).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^Post$/i }).first().click();
    await expect(page.getByRole("link", { name: /Created from Purchase Order/i })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/980/).first()).toBeVisible();
    await expect(page.getByText(/200/).first()).toBeVisible();

    telemetry.assertClean("Document chain links and conversion discount preservation");
  });

  test("Purchase import review creates linked draft purchase invoice", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/purchases/import", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    const row = page.locator("tr", { hasText: "pw-vendor-bill-confirm.png" }).first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row.getByRole("link", { name: /review/i }).click();
    await page.waitForURL(/\/purchases\/import\/[^/]+$/, { timeout: 20_000 });

    const useSuggestedVendor = page.getByRole("button", { name: /Use PW Atlas Industrial Suppliers/i });
    await expect(useSuggestedVendor).toBeVisible({ timeout: 15_000 });
    await useSuggestedVendor.click();

    const createDraftBtn = page.getByRole("button", { name: /^Create draft$/i });
    await expect(createDraftBtn).toBeEnabled({ timeout: 15_000 });
    await createDraftBtn.click();

    await page.waitForURL(/\/docs\/purchase_invoice\/(?!new)[^/]+$/, { timeout: 30_000 });
    await expect(page.getByRole("combobox", { name: /^Item 1$/i })).toHaveValue("PW Stock Tracked Bearing", { timeout: 15_000 });
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText("14,160");
    telemetry.assertClean("Purchase import confirm draft");
  });

  test("List row Delete removes draft PO and posted GRN, and CSV dialogs open cleanly", async ({ page }) => {
    const telemetry = attachTelemetry(page);

    // Delete draft PO
    await page.goto("/docs/purchase_order", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    const draftActions = page.getByRole("button", { name: "Actions for PO-PW-DEL-DRAFT" });
    await expect(draftActions).toBeVisible({ timeout: 20_000 });
    await draftActions.click();
    await page.getByRole("menuitem", { name: /^Delete$/i }).click();
    const draftConfirmBtn = page.getByRole("dialog").getByRole("button", { name: /^Delete$/i });
    await expect(draftConfirmBtn).toBeVisible({ timeout: 10_000 });
    await draftConfirmBtn.click();
    await expect(page.getByRole("link", { name: /PO-PW-DEL-DRAFT/i })).toHaveCount(0, { timeout: 25_000 });

    // Delete posted GRN (verifies reversal warning dialog)
    await page.goto("/docs/goods_receipt", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    const postedActions = page.getByRole("button", { name: "Actions for GRN-PW-DEL-POSTED" });
    await expect(postedActions).toBeVisible({ timeout: 20_000 });
    await postedActions.click();
    await page.getByRole("menuitem", { name: /^Delete$/i }).click();
    await expect(page.getByText(/stock and ledger entries/i)).toBeVisible({ timeout: 10_000 });
    const postedConfirmBtn = page.getByRole("dialog").getByRole("button", { name: /^Delete$/i });
    await expect(postedConfirmBtn).toBeVisible({ timeout: 10_000 });
    await postedConfirmBtn.click();
    await expect(page.getByRole("link", { name: /GRN-PW-DEL-POSTED/i })).toHaveCount(0, { timeout: 25_000 });

    // CSV Import & Export dialogs on Purchase Invoice list
    await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await assertNoHorizontalOverflow(page, "purchase_invoice list before CSV");

    const importCsvBtn = page.getByRole("button", { name: /^Import CSV$/i });
    await expect(importCsvBtn).toBeVisible({ timeout: 15_000 });
    await importCsvBtn.click();
    await expect(page.getByRole("button", { name: /Download template/i })).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /Download template/i })).toHaveCount(0, { timeout: 5_000 });

    const exportBtn = page.getByRole("button", { name: /^Export/i }).first();
    await expect(exportBtn).toBeVisible({ timeout: 10_000 });
    await exportBtn.click();
    await expect(page.getByRole("button", { name: /Select all/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /^Export CSV$/i })).toBeVisible();
    await page.keyboard.press("Escape");

    telemetry.assertClean("List delete and CSV dialogs");
  });
});
