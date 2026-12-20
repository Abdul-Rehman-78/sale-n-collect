import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  measureAction,
} from "./helpers";

test.describe("02 Print Formats — Electricity Backup Generation Bill (All Features & Edge Cases)", () => {
  test("Tariff & tax, Due date/surcharge, Bank accounts, Contacts, Payment note/disclaimer, live preview, validations, Save & Reset", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    await page.goto("/maintain/print-formats", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    const billTab = page.getByRole("tab", { name: /electricity backup generation bill/i });
    await expect(billTab).toBeVisible({ timeout: 15_000 });
    await billTab.click();
    await expect(billTab).toHaveAttribute("aria-selected", "true");

    const panel = page.locator('[role="tabpanel"]:not([hidden])');
    const tariffBtn = panel.getByRole("button", { name: /tariff and tax/i });
    const dueBtn = panel.getByRole("button", { name: /due date and late payment/i });
    const banksBtn = panel.getByRole("button", { name: /bank accounts/i });
    const contactsBtn = panel.getByRole("button", { name: /customer service numbers/i });
    const paymentBtn = panel.getByRole("button", { name: /payment note and disclaimer/i });
    const saveBtn = panel.getByRole("button", { name: /save settings/i });
    const resetBtn = panel.getByRole("button", { name: /^reset$/i });
    const previewIframe = panel.locator('iframe[title*="Electricity Backup Generation Bill" i], iframe').first();

    await expect(tariffBtn).toBeVisible();
    await expect(previewIframe).toBeVisible();
    await expect(saveBtn).toBeDisabled();

    // Helper to read rendered srcDoc text inside the live preview iframe
    async function getIframeBodyText(): Promise<string> {
      const frame = page.frameLocator('[role="tabpanel"]:not([hidden]) iframe').first();
      return (await frame.locator("body").innerText()).trim();
    }

    // Verify initial live preview renders expected sections
    const initialText = await getIframeBodyText();
    expect(initialText).toContain("BACKUP GENERATION BILL");
    expect(initialText).toContain("Customer Copy");
    expect(initialText).toContain("Bank Copy");
    expect(initialText).toContain("Office Copy");

    try {
      // 1. Tariff and tax menu: live update + invalid edge cases
      await tariffBtn.click();
      const descInput = page.locator("#bill-description");
      const hsInput = page.locator("#bill-hs");
      const uomInput = page.locator("#bill-uom");
      const rateInput = page.locator("#bill-rate");
      const taxInput = page.locator("#bill-tax");

      // Invalid rate = 0 -> stale preview banner + save validation alert
      await rateInput.fill("0");
      await expect(panel.getByText(/showing saved settings until the form is valid/i)).toBeVisible({ timeout: 5_000 });
      await page.keyboard.press("Escape");
      await saveBtn.click();
      await expect(panel.getByRole("alert")).toContainText(/tariff rate per unit must be greater than zero/i);

      // Invalid HS code & tax rate > 100
      await tariffBtn.click();
      await hsInput.fill("ABC");
      await taxInput.fill("150");
      await descInput.fill("");
      await page.keyboard.press("Escape");
      await saveBtn.click();
      await expect(panel.getByRole("alert")).toContainText(/electricity description is required/i);
      await expect(panel.getByRole("alert")).toContainText(/hs code must be digits and dots only/i);
      await expect(panel.getByRole("alert")).toContainText(/sales tax rate must be between 0 and 100/i);

      // Valid tariff update -> live preview recalculates immediately!
      await tariffBtn.click();
      await descInput.fill("Backup Electricity Supply");
      await hsInput.fill("2716.0000");
      await uomInput.fill("kWh");
      await rateInput.fill("62.5");
      await taxInput.fill("18");
      await page.keyboard.press("Escape");

      const updatedTariffText = await getIframeBodyText();
      expect(updatedTariffText).toContain("Backup Electricity Supply");
      expect(updatedTariffText).toContain("62.5");

      // 2. Due date and late payment: non-integer due days & out-of-range surcharge edge cases
      await dueBtn.click();
      await page.locator("#bill-due-days").fill("65");
      await page.locator("#bill-surcharge").fill("105");
      await page.keyboard.press("Escape");
      await saveBtn.click();
      await expect(panel.getByRole("alert")).toContainText(/due days must be a whole number from 0 to 60/i);
      await expect(panel.getByRole("alert")).toContainText(/late payment surcharge must be between 0 and 100/i);

      await dueBtn.click();
      await page.locator("#bill-due-days").fill("15");
      await page.locator("#bill-surcharge").fill("10");
      await page.keyboard.press("Escape");

      // 3. Bank accounts: invalid IBAN rejected -> valid IBAN accepted -> add bank & remove bank
      await banksBtn.click();
      await page.locator("#bill-account-title").fill("Amekit Sales and Collect Utility Billing");
      await page.locator("#bank-iban-0").fill("INVALID-IBAN");
      await page.keyboard.press("Escape");
      await saveBtn.click();
      await expect(panel.getByRole("alert")).toContainText(/pakistani iban/i);

      await banksBtn.click();
      await page.locator("#bank-iban-0").fill("PK37SONE0030320007850547");
      await page.keyboard.press("Escape");
      const updatedBankText = await getIframeBodyText();
      expect(updatedBankText).toContain("Amekit Sales and Collect Utility Billing");

      // 4. Customer service numbers: invalid email rejected, valid phone/email reflected in preview
      await contactsBtn.click();
      await page.getByRole("button", { name: /add email/i }).click();
      const emailInputs = page.locator('input[inputmode="email"]');
      await emailInputs.last().fill("bad-email");
      await page.keyboard.press("Escape");
      await saveBtn.click();
      await expect(panel.getByRole("alert")).toContainText(/valid complaint email/i);

      await contactsBtn.click();
      await emailInputs.last().fill("pw-support@salesandcollect.com");
      await page.keyboard.press("Escape");
      expect(await getIframeBodyText()).toContain("pw-support@salesandcollect.com");

      // 5. Payment note and disclaimer: edit and verify preview updates
      await paymentBtn.click();
      await page.locator("#bill-note").fill("PW Note: Send screenshot via WhatsApp.");
      await page.locator("#bill-disclaimer").fill("PW Disclaimer: Backup generation tariff applies.");
      await page.keyboard.press("Escape");
      const paymentText = await getIframeBodyText();
      expect(paymentText).toContain("PW Note: Send screenshot via WhatsApp.");
      expect(paymentText).toContain("PW Disclaimer: Backup generation tariff applies.");

      // 6. Save settings -> persists across reload -> Reset restores defaults
      await measureAction(telemetry, "save utility bill settings", async () => {
        await saveBtn.click();
        await expect(page.getByText(/bill settings saved/i).first()).toBeVisible({ timeout: 10_000 });
      });

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByRole("tab", { name: /electricity backup generation bill/i }).click();
      const persistedText = await getIframeBodyText();
      expect(persistedText).toContain("Backup Electricity Supply");
      expect(persistedText).toContain("Amekit Sales and Collect Utility Billing");

      // Reset button should now be enabled because company has override
      await expect(resetBtn).toBeEnabled();
      await measureAction(telemetry, "reset utility bill settings", async () => {
        await resetBtn.click();
        await expect(page.getByText(/bill settings reset to the defaults/i).first()).toBeVisible({ timeout: 10_000 });
      });
      await expect(resetBtn).toBeDisabled({ timeout: 10_000 });
    } finally {
      // Ensure reset if still dirty/overridden
      if (await resetBtn.isEnabled().catch(() => false)) {
        await resetBtn.click().catch(() => {});
        await page.waitForTimeout(1000);
      }
    }

    // 7. Mobile (390x844) & Tablet (768x1024) responsiveness check
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, "Print Formats Utility Bill 768px");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, "Print Formats Utility Bill 390px");

    telemetry.assertClean("Print Formats Electricity Backup Generation Bill");
  });
});
