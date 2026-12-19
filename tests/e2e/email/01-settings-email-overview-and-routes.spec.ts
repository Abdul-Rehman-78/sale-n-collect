import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  measureAction,
  REAL_TEST_RECIPIENTS,
  waitForLoaderGone,
} from "./helpers";

test.describe("Settings -> Email: Overview, Routes & Test Sends", () => {
  test("Overview renders readiness strip, allowance, sending & receiving routes", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    const { ms } = await measureAction("Load /settings/email", async () => {
      await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
      await expect(page.locator("#email-allowance")).toBeVisible({ timeout: 25_000 });
    });
    expect(ms).toBeLessThan(15_000);

    // Readiness strip items & anchor jump
    const sendingCard = page.locator("#email-sending");
    const receivingCard = page.locator("#email-receiving");
    await expect(sendingCard).toBeVisible();
    await expect(receivingCard).toBeVisible();

    // Allowance card shows lanes & reset info
    await expect(page.locator("#email-allowance")).toContainText(/Email allowance/i);
    await expect(page.locator("#email-allowance")).toContainText(/Manual sends|Shared pool/i);

    // Sending routes: Resend (active), Gmail, Hostinger/SMTP mailboxes, Managed platform route
    await expect(sendingCard).toContainText(/Resend/i);
    await expect(sendingCard).toContainText(/Active/i);
    await expect(sendingCard).toContainText(/Managed platform route/i);
    await expect(sendingCard).toContainText(/Gmail/i);
    await expect(sendingCard).toContainText(/info@jadeedx\.com|moiz@jadeedx\.com/i);

    // Receiving routes: Gmail + IMAP mailboxes
    await expect(receivingCard).toContainText(/Gmail/i);
    await expect(receivingCard).toContainText(/a\.mughal2003@gmail\.com/i);

    await assertNoHorizontalOverflow(page, "Settings Email Overview Desktop");
    telemetry.assertClean("Settings Email Overview");
  });

  test("Test Emails picker: validation, route list, and real test send via active & SMTP routes", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#email-sending")).toBeVisible({ timeout: 25_000 });

    const testBtn = page.getByRole("button", { name: /^Test Emails$/i }).first();
    await expect(testBtn).toBeVisible();
    const { ms: openMs } = await measureAction("Open Test Emails dialog", async () => {
      await testBtn.click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
    });
    expect(openMs).toBeLessThan(5_000);

    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(/Send a test email/i);

    // Wait for routes to finish loading inside the dialog
    const radios = dialog.getByRole("radio");
    await expect(radios.first()).toBeVisible({ timeout: 15_000 });
    const routeCount = await radios.count();
    console.log(`[INFO] Test Emails ready routes count: ${routeCount}`);
    expect(routeCount).toBeGreaterThanOrEqual(2);

    // Edge case: invalid email validation
    const toInput = dialog.getByLabel(/Send to/i);
    await toInput.fill("not-an-email");
    await toInput.blur();
    await expect(dialog).toContainText(/Enter a valid email address/i);
    await expect(dialog.getByRole("button", { name: /^Send test$/i })).toBeDisabled();

    // Edge case: empty email validation
    await toInput.fill("");
    await toInput.blur();
    await expect(dialog).toContainText(/This field is required/i);
    await expect(dialog.getByRole("button", { name: /^Send test$/i })).toBeDisabled();

    // Send real test email via default active route (Resend) -> andromeda2108977@gmail.com
    await toInput.fill(REAL_TEST_RECIPIENTS[0]);
    const sendTestBtn = dialog.getByRole("button", { name: /^Send test$/i });
    await expect(sendTestBtn).toBeEnabled();
    const { ms: resendTestMs } = await measureAction("Send test email via active route (Resend)", async () => {
      await sendTestBtn.click();
      await expect(dialog.locator('[aria-live="polite"]')).toContainText(/Test email sent|could not|failed|error/i, {
        timeout: 25_000,
      });
    });
    console.log(`[PERF] Test email send (Resend): ${resendTestMs}ms`);
    const firstResultText = (await dialog.locator('[aria-live="polite"]').textContent()) ?? "";
    expect(firstResultText, `Resend test send failed: ${firstResultText}`).toMatch(/Test email sent/i);

    // Send real test email via second ready route (SMTP/Gmail) -> mars210897@gmail.com
    const secondRoute = radios.nth(1);
    const secondRouteLabel = (await secondRoute.textContent()) ?? "";
    await secondRoute.click();
    await toInput.fill(REAL_TEST_RECIPIENTS[1]);
    const { ms: secondTestMs } = await measureAction(`Send test email via route (${secondRouteLabel.slice(0, 40)})`, async () => {
      await sendTestBtn.click();
      await expect(dialog.locator('[aria-live="polite"]')).toContainText(
        new RegExp(`${REAL_TEST_RECIPIENTS[1]}|could not|failed|error`, "i"),
        { timeout: 30_000 },
      );
    });
    console.log(`[PERF] Test email send (Route #2): ${secondTestMs}ms`);
    const secondResultText = (await dialog.locator('[aria-live="polite"]').textContent()) ?? "";
    expect(secondResultText, `Second route test send failed: ${secondResultText}`).toMatch(/Test email sent/i);

    await dialog.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(dialog).toBeHidden();
    telemetry.assertClean("Test Emails dialog");
  });

  test("Sending route dialogs & edge cases: Edit SMTP/Resend validation, Pause reason validation, Switch active route & restore", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    const sendingCard = page.locator("#email-sending");
    await expect(sendingCard).toBeVisible({ timeout: 25_000 });

    // 1. Open Edit on Resend send route and check validation + Reply-To + Cancel
    const resendEditBtn = sendingCard.getByRole("button", { name: /^Edit$/i }).first();
    await expect(resendEditBtn).toBeVisible();
    await resendEditBtn.click();
    const setupDialog = page.getByRole("dialog");
    await expect(setupDialog).toBeVisible({ timeout: 10_000 });

    // Test invalid From email validation inside RouteSetupDialog
    const fromEmailInput = setupDialog.getByLabel(/From email/i);
    const origFromEmail = await fromEmailInput.inputValue();
    await fromEmailInput.fill("bad-from-email");
    await setupDialog.getByRole("button", { name: /Save and verify/i }).click();
    await expect(setupDialog).toContainText(/Enter a valid email address/i);
    await fromEmailInput.fill(origFromEmail);
    await setupDialog.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(setupDialog).toBeHidden();

    // 2. Test Add Channel -> Custom SMTP validation edge cases
    const addSmtpBtns = sendingCard.getByRole("button", { name: /^Set up$/i });
    const addCount = await addSmtpBtns.count();
    expect(addCount).toBeGreaterThan(0);
    await addSmtpBtns.last().click();
    const newSmtpDialog = page.getByRole("dialog");
    await expect(newSmtpDialog).toBeVisible();
    // Submit blank form -> required field error
    await newSmtpDialog.getByRole("button", { name: /Save and verify/i }).click();
    await expect(newSmtpDialog).toContainText(/This field is required|check the details/i);
    await newSmtpDialog.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(newSmtpDialog).toBeHidden();

    // 3. Test Pause active route dialog: blank reason validation -> cancel
    const disableActiveSwitch = sendingCard.getByRole("switch", { name: /Disable as active send route/i }).first();
    if (await disableActiveSwitch.isVisible().catch(() => false)) {
      await disableActiveSwitch.click();
      const pauseDialog = page.getByRole("dialog");
      await expect(pauseDialog).toBeVisible({ timeout: 10_000 });
      await pauseDialog.getByRole("button", { name: /Pause route/i }).click();
      await expect(pauseDialog).toContainText(/Enter a reason for pausing/i);
      await pauseDialog.getByRole("button", { name: /^Cancel$/i }).click();
      await expect(pauseDialog).toBeHidden();
    }

    // 4. Test Replace active route confirmation dialog: click another ready switch -> cancel keeps Resend active
    const setActiveSwitches = sendingCard.getByRole("switch", { name: /Set as active send route/i });
    const readySwitchCount = await setActiveSwitches.count();
    for (let i = 0; i < readySwitchCount; i++) {
      const sw = setActiveSwitches.nth(i);
      if (await sw.isEnabled()) {
        await sw.click();
        const confirmDialog = page.getByRole("dialog");
        await expect(confirmDialog).toBeVisible({ timeout: 10_000 });
        await expect(confirmDialog).toContainText(/Replace active send route/i);
        await confirmDialog.getByRole("button", { name: /^Cancel$/i }).click();
        await expect(confirmDialog).toBeHidden();
        break;
      }
    }

    telemetry.assertClean("Route dialogs and switches");
  });

  test("Receiving section: IMAP mailbox dialog (reuse SMTP vs manual, validation) & Resend Receiving dialog", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    const receivingCard = page.locator("#email-receiving");
    await expect(receivingCard).toBeVisible({ timeout: 25_000 });

    // 1. Open Add mailbox (Custom / Hostinger IMAP)
    const addImapBtn = receivingCard.getByRole("button", { name: /^Add mailbox$/i }).last();
    await expect(addImapBtn).toBeVisible();
    await addImapBtn.click();
    const imapDialog = page.getByRole("dialog");
    await expect(imapDialog).toBeVisible({ timeout: 10_000 });

    // If reuse choose screen appears, verify "Enter manually" switches to manual form
    const enterManualBtn = imapDialog.getByRole("button", { name: /Enter manually/i });
    if (await enterManualBtn.isVisible().catch(() => false)) {
      await enterManualBtn.click();
    }

    // Trigger blank validation on IMAP form
    await imapDialog.getByRole("button", { name: /Save and verify/i }).click();
    await expect(imapDialog).toContainText(/required|enter/i);
    await imapDialog.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(imapDialog).toBeHidden();

    // 2. Open Resend Receiving setup dialog if Connect/Manage is visible
    const resendConnectBtn = receivingCard.getByRole("button", { name: /^Connect$|^Manage$/i }).first();
    if (await resendConnectBtn.isVisible().catch(() => false)) {
      await resendConnectBtn.click();
      const resendDialog = page.getByRole("dialog");
      await expect(resendDialog).toBeVisible({ timeout: 10_000 });
      await expect(resendDialog).toContainText(/Resend Receiving setup/i);
      const addrInput = resendDialog.getByLabel(/Inbound address/i);
      if (await addrInput.isVisible().catch(() => false)) {
        await addrInput.fill("invalid-address");
        await resendDialog.getByRole("button", { name: /Request address/i }).click();
        await expect(resendDialog).toContainText(/Enter a valid inbound address/i);
      }
      await resendDialog.getByRole("button", { name: /^Close$/i }).first().click();
      await expect(resendDialog).toBeHidden();
    }

    await waitForLoaderGone(page);
    telemetry.assertClean("Receiving dialogs");
  });
});
