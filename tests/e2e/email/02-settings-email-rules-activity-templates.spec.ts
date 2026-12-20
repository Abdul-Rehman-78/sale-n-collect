import { expect, test } from "@playwright/test";
import { attachTelemetry, measureAction } from "./helpers";

test.describe("Settings -> Email: Rules, Automation, Activity & Templates", () => {
  test("Rules tab: Outbound sender identity validation, chips, signature & persistence", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /^Rules$/i }).click();

    const rulesCard = page.locator("#email-inbound-rules");
    await expect(rulesCard).toBeVisible({ timeout: 15_000 });

    // Outbound sub-tab is active by default
    const senderNameInput = rulesCard.getByLabel(/Sender name/i);
    const senderEmailInput = rulesCard.getByLabel(/From email/i);
    const replyToInput = rulesCard.getByLabel(/Reply-To/i);
    const signatureInput = rulesCard.getByLabel(/Signature/i);
    const bankInput = rulesCard.getByLabel(/Bank details/i);

    const origName = await senderNameInput.inputValue();
    const origSignature = await signatureInput.inputValue();
    const origBank = await bankInput.inputValue();

    // Invalid address edge case
    await replyToInput.fill("bad-reply-to");
    await rulesCard.getByRole("button", { name: /Save sender/i }).click();
    await expect(rulesCard).toContainText(/Fix these addresses/i);

    // Valid update + CC chip add/remove
    const origReplyTo = await senderEmailInput.inputValue();
    await replyToInput.fill(origReplyTo || "hi@moizdev.tech");
    const testSig = "Regards,\nAmekit Sales and Collect Accounts Team";
    await signatureInput.fill(testSig);

    const ccInput = rulesCard.locator("#email-sender-cc");
    await ccInput.fill("invalid-chip");
    await ccInput.press("Enter");
    // Saving with an invalid CC chip is rejected cleanly; remove the invalid chip afterwards
    await rulesCard.getByRole("button", { name: /Save sender/i }).click();
    await expect(rulesCard).toContainText(/Fix these addresses: invalid-chip/i);
    await rulesCard.getByRole("button", { name: /Remove.*invalid-chip/i }).first().click();

    await ccInput.fill("andromeda2108977@gmail.com");
    await ccInput.press("Enter");
    await expect(rulesCard).toContainText("andromeda2108977@gmail.com");

    const { ms: saveSenderMs } = await measureAction("Save sender settings", async () => {
      await rulesCard.getByRole("button", { name: /Save sender/i }).click();
      await expect(rulesCard).toContainText(/Sender settings saved/i, { timeout: 15_000 });
    });
    expect(saveSenderMs).toBeLessThan(8_000);

    // Reload and verify persistence
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /^Rules$/i }).click();
    await expect(page.locator("#email-inbound-rules").getByLabel(/Signature/i)).toHaveValue(testSig);
    await expect(page.locator("#email-inbound-rules")).toContainText("andromeda2108977@gmail.com");

    // Clean up CC chip and restore original signature/bank/name
    const ccChipRemove = page
      .locator("#email-inbound-rules")
      .getByRole("button", { name: /Remove.*andromeda2108977@gmail\.com/i })
      .first();
    if (await ccChipRemove.isVisible().catch(() => false)) {
      await ccChipRemove.click();
    }
    await page.locator("#email-inbound-rules").getByLabel(/Sender name/i).fill(origName);
    await page.locator("#email-inbound-rules").getByLabel(/Signature/i).fill(origSignature);
    await page.locator("#email-inbound-rules").getByLabel(/Bank details/i).fill(origBank);
    await page.locator("#email-inbound-rules").getByRole("button", { name: /Save sender/i }).click();
    await expect(page.locator("#email-inbound-rules")).toContainText(/Sender settings saved/i, { timeout: 15_000 });

    telemetry.assertClean("Rules Outbound tab");
  });

  test("Rules tab: Inbound sync lookback, Sync now, keywords & Automation lock state", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /^Rules$/i }).click();

    const rulesCard = page.locator("#email-inbound-rules");
    await expect(rulesCard).toBeVisible({ timeout: 15_000 });
    await rulesCard.getByRole("tab", { name: /^Inbound$/i }).click();

    await expect(rulesCard.locator("#email-sync-heading")).toBeVisible();
    const syncNowBtn = rulesCard.getByRole("button", { name: /Sync now/i });
    await expect(syncNowBtn).toBeVisible();

    const isSyncEnabled = await syncNowBtn.isEnabled();
    console.log(`[INFO] Settings -> Inbound Sync now button enabled: ${isSyncEnabled}`);
    if (isSyncEnabled) {
      await syncNowBtn.click();
      await expect(rulesCard).toContainText(/Imported|already here|skipped|Turn on|Some mailboxes/i, { timeout: 30_000 });
    } else {
      // Check why it is disabled (all receiving routes paused/active=false?)
      const hintText = await rulesCard.textContent();
      console.log(`[INFO] Sync now disabled reason text: ${hintText?.match(/Turn on.*|Save changes.*/)?.[0]}`);
    }

    // Check Automation card
    const autoCard = page.locator("#email-automation");
    await expect(autoCard).toBeVisible();
    const autoSwitch = autoCard.getByRole("switch", { name: /Auto-reply on first inbound email/i });
    await expect(autoSwitch).toBeVisible();
    console.log(`[INFO] Auto-reply switch disabled: ${await autoSwitch.isDisabled()}`);

    // Check Outreach events card
    const outreachCard = page.locator("#email-outreach");
    if (await outreachCard.isVisible().catch(() => false)) {
      await expect(outreachCard).toContainText(/api\/webhooks\/resend-send/i);
    }

    telemetry.assertClean("Rules Inbound & Automation");
  });

  test("Activity tab: filter pills, counts, refresh, and day groups", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });

    const { ms: tabMs } = await measureAction("Open Activity tab", async () => {
      await page.getByRole("tab", { name: /^Activity$/i }).click();
      await expect(page.locator("#email-activity")).toBeVisible({ timeout: 15_000 });
    });
    expect(tabMs).toBeLessThan(8_000);

    const activity = page.locator("#email-activity");
    const refreshBtn = activity.getByRole("button", { name: /^Refresh$/i });
    await expect(refreshBtn).toBeVisible();

    // Check filter pills
    for (const label of [/^All\s*\d*/i, /^Outbound\s*\d*/i, /^Inbound\s*\d*/i, /^Failed\s*\d*/i]) {
      const pill = activity.getByRole("button", { name: label }).first();
      if (await pill.isVisible().catch(() => false)) {
        await pill.click();
        await expect(pill).toHaveAttribute("aria-pressed", "true");
      }
    }
    await activity.getByRole("button", { name: /^All\s*\d*/i }).first().click();

    await refreshBtn.click();
    await expect(refreshBtn).toBeEnabled({ timeout: 20_000 });

    // Load more if present
    const loadMoreBtn = activity.getByRole("button", { name: /Load more/i });
    if (await loadMoreBtn.isVisible().catch(() => false)) {
      await loadMoreBtn.click();
      await expect(activity).toContainText(/Showing \d+ of \d+/i, { timeout: 15_000 });
    }

    telemetry.assertClean("Activity tab");
  });

  test("Templates tab: document type picker, variable insertion, live preview, save & reset", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /^Templates$/i }).click();

    await expect(page.getByText(/Document email templates/i)).toBeVisible({ timeout: 15_000 });

    const subjectInput = page.locator("#doc-email-subject");
    const bodyInput = page.locator("#doc-email-body");
    await expect(subjectInput).toBeVisible();
    await expect(bodyInput).toBeVisible();

    const origSubject = await subjectInput.inputValue();
    const origBody = await bodyInput.inputValue();

    // Empty validation edge case
    await subjectInput.fill("   ");
    await page.getByRole("button", { name: /Save template/i }).click();
    await expect(page.locator("body")).toContainText(/Subject and message body are required/i);

    // Variable insertion + live preview check
    await subjectInput.fill(`${origSubject} [PW]`);
    await bodyInput.fill(origBody);
    const varChip = page.getByRole("button", { name: "{{company_name}}" }).first();
    if (await varChip.isVisible().catch(() => false)) {
      await varChip.click();
      await expect(bodyInput).toHaveValue(/\{\{company_name\}\}/);
    }
    await expect(page.getByText(/Live sample preview/i).locator("..")).toContainText("[PW]");

    // Save template and verify Customized state + Reset
    await page.getByRole("button", { name: /Save template/i }).click();
    await expect(page.locator("body")).toContainText(/template saved|Customized by your company/i, { timeout: 15_000 });

    const resetBtn = page.getByRole("button", { name: /Reset to platform default/i });
    await expect(resetBtn).toBeVisible({ timeout: 10_000 });
    await resetBtn.click();
    await expect(page.locator("body")).toContainText(/Reset .* to platform default|Using platform default/i, {
      timeout: 15_000,
    });

    telemetry.assertClean("Templates tab");
  });
});
