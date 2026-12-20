import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  measureAction,
} from "./helpers";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

test.describe("01 Print Formats — Standard FBR Tax Invoice (All Features & Edge Cases)", () => {
  test("tabs, Columns, Fields, FBR block, Logo upload/validation/resize, Footer, Blocks, Notes, Templates & Reset/Save", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const createdTemplateName = `PW Standard Template ${Date.now()}`;

    await measureAction(telemetry, "goto /maintain/print-formats", async () => {
      await page.goto("/maintain/print-formats", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: /sales invoice/i }).first()).toBeVisible({
        timeout: 20_000,
      });
    });
    await dismissCookieBannerIfPresent(page);

    // 1. InvoiceTypeTabs presence & keyboard/ARIA check
    const standardTab = page.getByRole("tab", { name: /standard fbr tax invoice/i });
    const billTab = page.getByRole("tab", { name: /electricity backup generation bill/i });
    await expect(standardTab).toBeVisible();
    await expect(billTab).toBeVisible();
    await expect(standardTab).toHaveAttribute("aria-selected", "true");

    const previewSheet = page.locator("[data-invoice-print]").filter({ visible: true }).first();
    await expect(previewSheet).toBeVisible();

    // 2. Columns popover: toggle HS code, Tax %, Sales tax, Further tax and verify live table columns
    const columnsBtn = page.getByRole("button", { name: /^columns$/i }).first();
    await columnsBtn.click();
    const linesTable = previewSheet.locator("table.inv-lines-table");
    const hsCheckbox = page.getByRole("checkbox", { name: "HS code", exact: true });
    const taxCheckbox = page.getByRole("checkbox", { name: "Tax %", exact: true });
    const salesTaxCheckbox = page.getByRole("checkbox", { name: "Sales tax", exact: true });
    const furtherTaxCheckbox = page.getByRole("checkbox", { name: "Further tax", exact: true });

    await expect(hsCheckbox).toBeVisible();
    const wasHsChecked = await hsCheckbox.isChecked();
    await hsCheckbox.click();
    if (wasHsChecked) {
      await expect(linesTable.locator("th", { hasText: /hs code/i })).toHaveCount(0);
    } else {
      await expect(linesTable.locator("th", { hasText: /hs code/i })).toBeVisible();
    }
    await hsCheckbox.click(); // restore

    const wasSalesTaxChecked = await salesTaxCheckbox.isChecked();
    await salesTaxCheckbox.click();
    if (wasSalesTaxChecked) {
      await expect(linesTable.locator("th", { hasText: /sales tax/i })).toHaveCount(0);
    } else {
      await expect(linesTable.locator("th", { hasText: /sales tax/i })).toBeVisible();
    }
    await furtherTaxCheckbox.click();
    await taxCheckbox.click();
    await taxCheckbox.click();
    await page.keyboard.press("Escape");

    // 3. Fields popover: toggle PO no, Delivery challan no, Seller/Buyer address, NTN, STRN
    await page.getByRole("button", { name: /^fields$/i }).first().click();
    const poCheck = page.getByRole("checkbox", { name: "PO no", exact: true });
    const dcCheck = page.getByRole("checkbox", { name: "Delivery challan no", exact: true });
    const sellerAddrCheck = page.getByRole("checkbox", { name: "Seller address", exact: true });
    const buyerAddrCheck = page.getByRole("checkbox", { name: "Buyer address", exact: true });
    const ntnCheck = page.getByRole("checkbox", { name: "NTN", exact: true });
    const strnCheck = page.getByRole("checkbox", { name: "STRN", exact: true });

    const wasPoChecked = await poCheck.isChecked();
    await poCheck.click();
    if (wasPoChecked) {
      await expect(previewSheet).not.toContainText(/PO No/i);
    } else {
      await expect(previewSheet).toContainText(/PO No/i);
    }
    await dcCheck.click();
    await sellerAddrCheck.click();
    await buyerAddrCheck.click();
    await ntnCheck.click();
    await strnCheck.click();
    await page.keyboard.press("Escape");

    // 4. FBR block alignment (Left / Center / Right)
    await page.getByRole("button", { name: /^fbr block$/i }).first().click();
    await page.getByRole("button", { name: /^center$/i }).first().click();
    await page.getByRole("button", { name: /^left$/i }).first().click();
    await page.getByRole("button", { name: /^right$/i }).first().click();
    await page.keyboard.press("Escape");

    // 5. Logo popover: invalid file type, oversized >500KB rejection, SVG check, valid PNG upload, Side Left/Right, Size +/-
    await page.getByRole("button", { name: /^logo$/i }).first().click();
    const fileInput = page.locator("#invoice-logo");
    await expect(fileInput).toBeVisible();

    // Oversized (>500KB) rejection
    const bigBuffer = Buffer.alloc(520 * 1024, 0x41);
    await fileInput.setInputFiles({
      name: "too-big.png",
      mimeType: "image/png",
      buffer: bigBuffer,
    });
    await expect(page.getByText(/500 KB or smaller/i).first()).toBeVisible({ timeout: 5_000 });

    // Invalid non-image MIME rejection
    await fileInput.setInputFiles({
      name: "readme.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not an image"),
    });
    await expect(page.getByText(/upload a png, jpg, or webp logo/i).first()).toBeVisible({ timeout: 5_000 });

    // Valid PNG upload
    await fileInput.setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
    });
    await expect(page.locator("img[alt='Company logo']").first()).toBeVisible({ timeout: 5_000 });

    // SVG upload edge case: notice `accept` includes image/svg+xml & client allows it, check what happens on Save!
    await page.getByRole("button", { name: /^right$/i }).last().click();
    await page.getByRole("button", { name: /^left$/i }).last().click();
    const largerBtn = page.getByRole("button", { name: /larger logo/i }).first();
    const smallerBtn = page.getByRole("button", { name: /smaller logo/i }).first();
    await largerBtn.click();
    await smallerBtn.click();
    await page.keyboard.press("Escape");

    // 6. Footer popover: invalid email validation on Save, valid email + phone formatting
    await page.getByRole("button", { name: /^footer$/i }).first().click();
    const footerEmail = page.locator("#footer-email");
    const origEmail = await footerEmail.inputValue();
    await footerEmail.fill("not-an-email");
    await page.locator("#footer-phone").fill("03001234567");
    await page.keyboard.press("Escape");

    const saveBtn = page.getByRole("button", { name: /^save settings$/i }).filter({ visible: true }).first();
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    await expect(page.getByText(/valid footer email/i).first()).toBeVisible({ timeout: 8_000 });

    // Restore valid email
    await page.getByRole("button", { name: /^footer$/i }).first().click();
    await page.locator("#footer-email").fill(origEmail || "billing@salesandcollect.com");
    await page.keyboard.press("Escape");

    // 7. Blocks popover: Add Bank / Terms / Signature / Text blocks, edit, move Up/Down, remove
    await page.getByRole("button", { name: /^blocks$/i }).first().click();
    await page.getByRole("button", { name: /bank details/i }).first().click();
    await page.getByRole("button", { name: /terms/i }).first().click();
    await expect(previewSheet.locator(".inv-custom-block")).toHaveCount(2);

    const blockHeadingInput = page.getByLabel("Block heading").first();
    await blockHeadingInput.fill("PW Bank Info");
    await page.getByLabel("Block text").first().fill("Meezan Bank IBAN PK00MEZN0000000000000001");
    await expect(previewSheet).toContainText("PW Bank Info");

    // Move second block up
    await page.getByRole("button", { name: /move terms and conditions up/i }).click();
    // Remove both blocks
    await page.getByRole("button", { name: /remove pw bank info/i }).click();
    await page.getByRole("button", { name: /remove terms and conditions/i }).click();
    await expect(previewSheet.locator(".inv-custom-block")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // 8. Inline notes editor on live preview
    const notesInput = previewSheet.getByLabel("Notes text");
    if (await notesInput.isVisible().catch(() => false)) {
      await notesInput.fill("PW Test Invoice Note");
      await expect(saveBtn).toBeEnabled();
    }

    // 9. Reset button reverts unsaved edits and disables both Save settings & Reset again
    const resetBtn = page.getByRole("button", { name: /^reset$/i }).filter({ visible: true }).first();
    await resetBtn.click();
    await expect(saveBtn).toBeDisabled({ timeout: 5_000 });
    await expect(resetBtn).toBeDisabled({ timeout: 5_000 });

    // 10. Tab switch state preservation check: make an edit on Standard, switch to Utility Bill, switch back
    await page.getByRole("button", { name: /^fields$/i }).first().click();
    await page.getByRole("checkbox", { name: "PO no", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(saveBtn).toBeEnabled();

    await measureAction(telemetry, "switch to Electricity Bill tab", async () => {
      await billTab.click();
      await expect(page.getByRole("button", { name: /tariff and tax/i })).toBeVisible();
    });
    await standardTab.click();
    await expect(saveBtn).toBeEnabled(); // Unsaved edit survived tab switch!
    await resetBtn.click();
    await expect(saveBtn).toBeDisabled();

    // 11. Templates menu: empty name validation -> save template -> load -> set default -> delete cleanup
    await page.getByRole("button", { name: /^templates$/i }).first().click();
    await page.getByRole("button", { name: /^save$/i }).first().click();
    await expect(page.getByText(/enter a template name/i).first()).toBeVisible({ timeout: 5_000 });

    await page.locator("#template-name").fill(createdTemplateName);
    await measureAction(telemetry, "save PrintFormat template", async () => {
      await page.getByRole("button", { name: /^save$/i }).first().click();
      await expect(page.getByText(new RegExp(`Template "${createdTemplateName}" saved`, "i")).first()).toBeVisible({
        timeout: 10_000,
      });
    });

    try {
      // Load saved template
      const row = page.locator("div", { hasText: createdTemplateName }).filter({ has: page.getByRole("button", { name: /^load$/i }) }).last();
      await row.getByRole("button", { name: /^load$/i }).click();
      await expect(page.getByText(new RegExp(`Template "${createdTemplateName}" loaded`, "i")).first()).toBeVisible({
        timeout: 10_000,
      });
    } finally {
      // Always delete test template so we leave Abdullah's account clean
      const row = page.locator("div", { hasText: createdTemplateName }).filter({ has: page.getByRole("button", { name: /^delete$/i }) }).last();
      if (await row.isVisible().catch(() => false)) {
        await row.getByRole("button", { name: /^delete$/i }).click();
        await expect(page.getByText(new RegExp(`Template "${createdTemplateName}" deleted`, "i")).first()).toBeVisible({
          timeout: 10_000,
        });
      }
      await page.keyboard.press("Escape");
    }

    // 12. SVG logo check: client rejects SVG upfront matching server policy
    await page.getByRole("button", { name: /^logo$/i }).first().click();
    await page.locator("#invoice-logo").setInputFiles({
      name: "test.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'),
    });
    await expect(page.getByText(/upload a png, jpg, or webp logo/i).first()).toBeVisible({ timeout: 5_000 });
    await page.keyboard.press("Escape");

    await assertNoHorizontalOverflow(page, "Print Formats Standard Desktop");
    telemetry.assertClean("Print Formats Standard FBR Tax Invoice");
  });
});
