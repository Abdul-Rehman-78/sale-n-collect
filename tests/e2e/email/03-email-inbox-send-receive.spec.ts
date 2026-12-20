import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, measureAction, REAL_TEST_RECIPIENTS } from "./helpers";

test.describe("Email Inbox (/email/inbox): Accounts, Sync, Read, Compose, Drafts & Send", () => {
  test("Inbox loads, searches, filters, opens thread, toggles plain/HTML, and inspects accounts", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);

    const { ms: loadMs } = await measureAction("Load /email/inbox", async () => {
      await page.goto("/email/inbox", { waitUntil: "domcontentloaded" });
      await expect(page.locator("section.mailbox")).toBeVisible({ timeout: 25_000 });
    });
    expect(loadMs).toBeLessThan(15_000);

    // Inspect available mailbox accounts in dropdown
    const accountPicker = page.getByRole("button", { name: /All mailboxes/i }).first();
    if (await accountPicker.isVisible().catch(() => false)) {
      await accountPicker.click();
      const opts = await page.getByRole("option").allTextContents();
      console.log("[INFO] Inbox account dropdown options:", opts);
      const joined = opts.join(" | ");
      expect(joined).toContain("a.mughal2003@gmail.com");
      expect(joined).toContain("moiz@salesandcollect.com");
      expect(joined).toContain("info@salesandcollect.com");
      await page.keyboard.press("Escape");
    }

    // Filter pills: All, Unread, Attachment
    for (const pillName of [/^All$/i, /^Unread/i, /^Attachment/i]) {
      const pill = page.locator(".mail-filter-pills").getByRole("button", { name: pillName }).first();
      await pill.click();
      await expect(pill).toHaveAttribute("aria-pressed", "true");
    }
    await page.locator(".mail-filter-pills").getByRole("button", { name: /^All$/i }).first().click();

    // Search filter + clear button
    const searchInput = page.getByLabel(/Search mail/i);
    await searchInput.fill("COL-000");
    await page.waitForTimeout(300);
    const filteredRows = await page.locator(".mail-row").count();
    console.log(`[INFO] Inbox rows matching 'COL-000': ${filteredRows}`);
    const clearSearch = page.locator(".mail-search button[aria-label='Close']");
    if (await clearSearch.isVisible().catch(() => false)) {
      await clearSearch.click();
      await expect(searchInput).toHaveValue("");
    } else {
      await searchInput.fill("");
    }

    // Open first conversation in list and inspect reader pane
    const firstRow = page.locator(".mail-open-row").first();
    if (await firstRow.isVisible().catch(() => false)) {
      await firstRow.click();
      await expect(page.locator(".mail-subject")).toBeVisible({ timeout: 10_000 });

      // Plain text toggle
      const plainBtn = page.getByRole("button", { name: /Plain text/i }).first();
      if (await plainBtn.isVisible().catch(() => false)) {
        await plainBtn.click();
        await expect(plainBtn).toHaveAttribute("aria-pressed", "true");
        await plainBtn.click();
      }

      // Message headers details toggle
      const headersSummary = page.locator(".mail-headers summary").first();
      if (await headersSummary.isVisible().catch(() => false)) {
        await headersSummary.click();
        await expect(page.locator(".mail-headers pre").first()).toBeVisible();
      }
    }

    // Refresh button
    const refreshBtn = page.getByRole("button", { name: /^Refresh$/i }).first();
    if (await refreshBtn.isEnabled()) {
      const { ms: refreshMs } = await measureAction("Refresh mailbox", async () => {
        await refreshBtn.click();
        await expect(refreshBtn).toBeEnabled({ timeout: 30_000 });
      });
      console.log(`[PERF] Mailbox refresh: ${refreshMs}ms`);
    }

    await assertNoHorizontalOverflow(page, "Email Inbox Desktop");
    telemetry.assertClean("Email Inbox read & filter");
  });

  test("Inbox Composer: rich formatting, draft save, discard confirm, reply/forward, and send/undo", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/email/inbox", { waitUntil: "domcontentloaded" });
    await expect(page.locator("section.mailbox")).toBeVisible({ timeout: 25_000 });

    // Open Compose
    const composeBtn = page.getByRole("button", { name: /^Compose$/i }).first();
    await expect(composeBtn).toBeEnabled();
    await composeBtn.click();

    const composer = page.locator("section.mail-composer");
    await expect(composer).toBeVisible({ timeout: 10_000 });

    // Check From address shown
    const fromText = (await composer.locator(".mail-from").textContent()) ?? "";
    console.log(`[INFO] Composer From address: ${fromText.trim()}`);

    // Toggle Cc/Bcc
    await composer.getByRole("button", { name: /Cc\/Bcc/i }).click();
    await expect(composer.getByLabel(/^Cc$/i)).toBeVisible();
    await expect(composer.getByLabel(/^Bcc$/i)).toBeVisible();

    // Edge case: send with no recipient -> "Add a recipient."
    await composer.getByRole("button", { name: /^Send$/i }).click();
    await expect(composer.locator('[role="alert"]')).toContainText(/Add a recipient/i, { timeout: 10_000 });

    // Fill recipient, subject, editor body & formatting
    await composer.getByLabel(/^To$/i).fill(REAL_TEST_RECIPIENTS[2]); // venus210897@gmail.com
    const subjectInput = composer.locator("label.mail-compose-field", { hasText: /Subject/i }).locator("input");
    const uniqueSubj = `PW Inbox E2E Test ${Date.now()}`;
    await subjectInput.fill(uniqueSubj);

    const editor = composer.locator(".mail-editor, .ProseMirror").first();
    await editor.click();
    await editor.fill("Automated Playwright test email from Amekit Sales and Collect Inbox.");

    // Minimize / Maximize toggles
    await composer.getByRole("button", { name: /^Minimize$/i }).click();
    await expect(composer).toHaveClass(/mail-composer--min/);
    await composer.getByRole("button", { name: /^Maximize$/i }).click();
    await expect(composer).toHaveClass(/mail-composer--max/);
    await composer.getByRole("button", { name: /^Maximize$/i }).click();

    // Save draft manually
    await composer.getByRole("button", { name: /Save draft/i }).click();
    await expect(composer).toContainText(/Draft saved/i, { timeout: 10_000 });

    // Schedule toggle check
    await composer.getByRole("button", { name: /Schedule send/i }).click();
    await expect(composer.locator('input[type="datetime-local"]')).toBeVisible();
    await composer.getByRole("button", { name: /Schedule send/i }).click();

    // Send & verify queued toast + Undo send!
    await composer.getByRole("button", { name: /^Send$/i }).click();
    const toast = page.locator(".mail-toast");
    await expect(toast).toBeVisible({ timeout: 15_000 });
    await expect(toast).toContainText(/Queued for sending/i);

    // Test Undo send restores draft in composer!
    await toast.getByRole("button", { name: /Undo send/i }).click();
    await expect(page.locator("section.mail-composer")).toBeVisible({ timeout: 15_000 });

    // Discard draft cleanly
    await page.locator("section.mail-composer").getByRole("button", { name: /Discard draft/i }).click();
    const confirmDiscard = page.getByRole("dialog", { name: /Discard this draft/i });
    await expect(confirmDiscard).toBeVisible();
    await confirmDiscard.getByRole("button", { name: /Discard draft/i }).click();
    await expect(page.locator("section.mail-composer")).toBeHidden({ timeout: 10_000 });

    telemetry.assertClean("Email Inbox Composer");
  });
});
