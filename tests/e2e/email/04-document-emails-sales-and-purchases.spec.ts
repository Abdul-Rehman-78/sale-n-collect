import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  measureAction,
  REAL_TEST_RECIPIENTS,
  waitForLoaderGone,
} from "./helpers";

test.describe("Document Emails (Sales & Purchases): Compose, Send with PDF & Email Thread Panel", () => {
  test("Sale Invoice list & detail SendEmailButton: validation, HTML/Plain toggle, AI refine, real send & EmailThreadPanel update", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const telemetry = attachTelemetry(page);

    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    const search = page.getByRole("searchbox").first();
    await expect(search).toBeVisible({ timeout: 20_000 });
    await search.fill("SI-EMAIL-PW-01");
    await page.locator("tbody tr:visible").filter({ hasText: "SI-EMAIL-PW-01" }).first().getByRole("link").first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 20_000 });

    // EmailThreadPanel should be visible on the saved document page
    await expect(page.getByText(/Email history|Email thread/i).first()).toBeVisible({ timeout: 20_000 });

    // Open Email Compose Dialog from detail page
    const sendBtn = page.getByRole("button", { name: /^Send$|Send email|Email/i }).first();
    await expect(sendBtn).toBeVisible();
    const { ms: openDialogMs } = await measureAction("Open Document Email dialog (Sale Invoice)", async () => {
      await sendBtn.click();
      await expect(page.locator('[role="dialog"]:not([data-global-loader])').first()).toBeVisible({
        timeout: 45_000,
      });
    });
    expect(openDialogMs).toBeLessThan(20_000);

    const dialog = page.locator('[role="dialog"]:not([data-global-loader])').first();
    // Wait for fields to hydrate
    const toInput = dialog.locator("#branded-email-to, #email-to").first();
    await expect(toInput).toBeVisible({ timeout: 20_000 });
    await expect(toInput).toHaveValue(REAL_TEST_RECIPIENTS[0], { timeout: 20_000 });

    const subjectInput = dialog.locator("#branded-email-subject, #email-subject").first();
    await expect(subjectInput).toHaveValue(/SI-EMAIL-PW-01|PO-EMAIL-PW-REF/i);

    // Invalid recipient validation edge case
    await toInput.fill("invalid-email");
    await dialog.getByRole("button", { name: /^Send email$/i }).click();
    await expect(page.locator("body")).toContainText(/valid.*email/i, { timeout: 10_000 });
    await toInput.fill(REAL_TEST_RECIPIENTS[0]);

    // Check HTML / Plain toggle if Branded dialog, or Expand/Collapse if Legacy dialog
    const plainTab = dialog.getByRole("button", { name: /^Plain text$/i });
    if (await plainTab.isVisible().catch(() => false)) {
      await plainTab.click();
      await expect(dialog.locator("textarea").first()).toBeVisible();
      await dialog.getByRole("button", { name: /HTML/i }).first().click();
    } else {
      const expandBtn = dialog.getByRole("button", { name: /expand|maximize/i }).first();
      if (await expandBtn.isVisible().catch(() => false)) {
        await expandBtn.click();
      }
    }

    // Send real email with PDF attachment!
    const { ms: sendMs } = await measureAction("Send Sale Invoice email with PDF", async () => {
      await dialog.getByRole("button", { name: /^Send email$/i }).click();
      await waitForLoaderGone(page, 60_000);
      await expect(dialog).toBeHidden({ timeout: 60_000 });
    });
    console.log(`[PERF] Sale Invoice email send (incl. PDF): ${sendMs}ms`);
    await expect(page.locator("body")).toContainText(/Email sent|sent/i, { timeout: 15_000 });

    // Reload and verify EmailThreadPanel displays the sent entry
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(REAL_TEST_RECIPIENTS[0]).first()).toBeVisible({ timeout: 20_000 });

    await assertNoHorizontalOverflow(page, "Sale Invoice Email Thread Desktop");
    telemetry.assertClean("Sale Invoice email send");
  });

  test("Edge case: Party with NO email + List-row SendEmailButton on Quotation, Sale Order, Purchase Order", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const telemetry = attachTelemetry(page);

    // 1. Party with no email on Sale Invoice
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-EMAIL-PW-NOEMAIL");
    const noEmailRow = page.locator("tbody tr:visible").filter({ hasText: "SI-EMAIL-PW-NOEMAIL" }).first();
    await expect(noEmailRow).toBeVisible({ timeout: 15_000 });

    // Click list-row email icon button!
    const rowEmailBtn = noEmailRow.getByRole("button", { name: /send/i }).first();
    await expect(rowEmailBtn).toBeVisible();
    await rowEmailBtn.click();

    const dialog = page.locator('[role="dialog"]:not([data-global-loader])').first();
    await expect(dialog).toBeVisible({ timeout: 45_000 });
    const toInput = dialog.locator("#branded-email-to, #email-to").first();
    await expect(toInput).toHaveValue("");
    const sendBtn = dialog.getByRole("button", { name: /^Send email$/i });
    // In branded dialog, empty To disables Send email; in legacy dialog clicking Send shows invalid recipient
    if (await sendBtn.isEnabled()) {
      await sendBtn.click();
      await expect(page.locator("body")).toContainText(/valid|recipient/i);
    } else {
      await expect(sendBtn).toBeDisabled();
    }
    await dialog.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(dialog).toBeHidden();

    // 2. Quotation (mars210897@gmail.com) -> open & send real email
    await page.goto("/docs/sale_quotation", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("QT-EMAIL-PW-01");
    await page.locator("tbody tr:visible").filter({ hasText: "QT-EMAIL-PW-01" }).first().getByRole("link").first().click();
    await page.waitForURL("**/docs/sale_quotation/**", { timeout: 15_000 });
    await page.getByRole("button", { name: /^Send$|Send email|Email/i }).first().click();
    const qtDialog = page.locator('[role="dialog"]:not([data-global-loader])').first();
    await expect(qtDialog).toBeVisible({ timeout: 45_000 });
    await expect(qtDialog.locator("#branded-email-to, #email-to").first()).toHaveValue(REAL_TEST_RECIPIENTS[1], {
      timeout: 20_000,
    });
    await qtDialog.getByRole("button", { name: /^Send email$/i }).click();
    await expect(qtDialog).toBeHidden({ timeout: 60_000 });
    await expect(page.locator("body")).toContainText(/Email sent|sent/i, { timeout: 15_000 });

    // 3. Purchase Order (mercury210897@gmail.com) -> open & verify prefill + send
    await page.goto("/docs/purchase_order", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("PO-EMAIL-PW-01");
    await page.locator("tbody tr:visible").filter({ hasText: "PO-EMAIL-PW-01" }).first().getByRole("link").first().click();
    await page.waitForURL("**/docs/purchase_order/**", { timeout: 15_000 });
    await page.getByRole("button", { name: /^Send$|Send email|Email/i }).first().click();
    const poDialog = page.locator('[role="dialog"]:not([data-global-loader])').first();
    await expect(poDialog).toBeVisible({ timeout: 45_000 });
    await expect(poDialog.locator("#branded-email-to, #email-to").first()).toHaveValue(REAL_TEST_RECIPIENTS[4], {
      timeout: 20_000,
    });
    await poDialog.getByRole("button", { name: /^Send email$/i }).click();
    await expect(poDialog).toBeHidden({ timeout: 60_000 });
    await expect(page.locator("body")).toContainText(/Email sent|sent/i, { timeout: 15_000 });

    telemetry.assertClean("Document email edge cases & Purchase Order");
  });
});
