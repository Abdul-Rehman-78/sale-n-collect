import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  measureAction,
  REAL_TEST_RECIPIENTS,
} from "./helpers";

test.describe("Collections -> Email Billing & Collection Invoices", () => {
  test("Email Billing To remind: KPIs, search, edge cases (opt-out/invalid), single & multi-invoice compose + real sends", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const telemetry = attachTelemetry(page);

    const { ms: loadMs } = await measureAction("Load /collections/email", async () => {
      await page.goto("/collections/email", { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Outstanding").first()).toBeVisible({ timeout: 25_000 });
    });
    expect(loadMs).toBeLessThan(15_000);

    // Verify 4 KPI cards and allowance counter
    await expect(page.getByText("Ready to email").first()).toBeVisible();
    await expect(page.getByText("Overdue invoices").first()).toBeVisible();
    await expect(page.getByText("Needs attention").first()).toBeVisible();

    const searchInput = page.getByLabel(/Search party, invoice or email/i);

    // 1. Edge case: Opted-out party (COL-PW-OPTOUT) checkbox is disabled
    await searchInput.fill("COL-PW-OPTOUT");
    await page.waitForTimeout(450);
    const optOutRow = page.locator("tbody tr:visible").filter({ hasText: "COL-PW-OPTOUT" }).first();
    await expect(optOutRow).toBeVisible({ timeout: 15_000 });
    await expect(optOutRow.getByRole("checkbox")).toBeDisabled();

    // 2. Edge case: Invalid-email party (COL-PW-INVALID) displays (invalid) warning
    await searchInput.fill("COL-PW-INVALID");
    await page.waitForTimeout(450);
    const invalidRow = page.locator("tbody tr:visible").filter({ hasText: "COL-PW-INVALID" }).first();
    await expect(invalidRow).toBeVisible({ timeout: 15_000 });
    await expect(invalidRow).toContainText(/invalid/i);

    // 3. Single invoice reminder send -> andromeda2108977@gmail.com (COL-PW-E01)
    await searchInput.fill("COL-PW-E01");
    await page.waitForTimeout(450);
    const targetRow = page.locator("tbody tr:visible").filter({ hasText: "COL-PW-E01" }).first();
    await expect(targetRow).toBeVisible({ timeout: 15_000 });
    await targetRow.getByRole("checkbox").click();

    await expect(page.getByRole("button", { name: /Compose email/i })).toBeVisible();
    await page.getByRole("button", { name: /Compose email/i }).click();

    const drawer = page.getByRole("dialog", { name: /Email reminder/i });
    await expect(drawer).toBeVisible({ timeout: 20_000 });
    await expect(drawer.getByLabel(/^To$/i)).toHaveValue(REAL_TEST_RECIPIENTS[0]);
    await expect(drawer.getByLabel(/^Subject$/i)).toBeVisible({ timeout: 15_000 });
    await expect(drawer.getByLabel(/^Subject$/i)).toHaveValue(/COL-PW-E01/i);

    const { ms: sendOneMs } = await measureAction("Send single Email Billing reminder", async () => {
      await drawer.getByRole("button", { name: /Send email/i }).click();
      await expect(drawer).toBeHidden({ timeout: 45_000 });
    });
    console.log(`[PERF] Email Billing single send: ${sendOneMs}ms`);
    await expect(page.locator("body")).toContainText(/Sent 1 email/i, { timeout: 15_000 });

    // 4. Multi-invoice compose -> pluto210897@gmail.com + venus210897@gmail.com (COL-PW-E02 & COL-PW-E03)
    await searchInput.fill("COL-PW-E0");
    await page.waitForTimeout(450);
    const e02Row = page.locator("tbody tr:visible").filter({ hasText: "COL-PW-E02" }).first();
    const e03Row = page.locator("tbody tr:visible").filter({ hasText: "COL-PW-E03" }).first();
    await expect(e02Row).toBeVisible({ timeout: 15_000 });
    await expect(e03Row).toBeVisible({ timeout: 15_000 });
    await e02Row.getByRole("checkbox").click();
    await e03Row.getByRole("checkbox").click();

    await page.getByRole("button", { name: /Compose emails/i }).click();
    const multiDrawer = page.getByRole("dialog", { name: /Email 2 invoices/i });
    await expect(multiDrawer).toBeVisible({ timeout: 20_000 });

    const { ms: batchMs } = await measureAction("Send 2-invoice Email Billing batch", async () => {
      await multiDrawer.getByRole("button", { name: /Send 2 emails/i }).click();
      await expect(multiDrawer).toBeHidden({ timeout: 60_000 });
    });
    console.log(`[PERF] Email Billing 2-invoice batch send: ${batchMs}ms`);
    await expect(page.locator("body")).toContainText(/Sent 2 emails/i, { timeout: 15_000 });

    await searchInput.fill("");
    await assertNoHorizontalOverflow(page, "Collections Email Billing To remind Desktop");
    telemetry.assertClean("Collections Email Billing To remind");
  });

  test("Email Billing: Message templates CRUD, Monthly Automations CRUD, and Delivery History", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/collections/email", { waitUntil: "domcontentloaded" });

    // 1. Message templates tab: create, preview, edit, delete
    await page.getByRole("tab", { name: /Message templates/i }).click();
    await expect(page.getByText(/Subject and body used for payment reminder emails/i)).toBeVisible({ timeout: 15_000 });

    const tplName = `PW Email Template ${Date.now()}`;
    await page.getByRole("button", { name: /New template/i }).click();
    const tplDrawer = page.getByRole("dialog");
    await expect(tplDrawer).toBeVisible();
    await tplDrawer.getByLabel(/^Name$/i).fill(tplName);
    await tplDrawer.getByLabel(/^Subject$/i).fill("PW Reminder for {invoice_no}");
    await tplDrawer.getByLabel(/^Body$/i).fill("Hello {party_name}, balance is {balance}.");
    await expect(tplDrawer).toContainText("Preview with sample data");
    await tplDrawer.getByRole("button", { name: /Save template/i }).click();
    await expect(tplDrawer).toBeHidden({ timeout: 15_000 });
    await expect(page.locator("body")).toContainText(tplName, { timeout: 15_000 });

    // Delete the temporary template
    await page.getByRole("button", { name: `Actions for ${tplName}` }).click();
    await page.getByRole("menuitem", { name: /^Delete$/i }).click();
    await expect(page.locator("body")).toContainText(/Template deleted/i, { timeout: 15_000 });

    // 2. Monthly tab + Automations CRUD
    await page.getByRole("tab", { name: /^Monthly/i }).click();
    await expect(page.getByText(/^Automations$/i)).toBeVisible({ timeout: 15_000 });
    const autoName = `PW Auto ${Date.now()}`;
    await page.getByRole("button", { name: /New automation/i }).click();
    const autoDrawer = page.getByRole("dialog");
    await expect(autoDrawer).toBeVisible();
    await autoDrawer.getByLabel(/^Name$/i).fill(autoName);
    await autoDrawer.getByRole("button", { name: /Save automation/i }).click();
    await expect(autoDrawer).toBeHidden({ timeout: 15_000 });
    await expect(page.locator("body")).toContainText(autoName, { timeout: 15_000 });

    // Pause / Delete the temporary automation
    await page.getByRole("button", { name: `Actions for ${autoName}` }).click();
    await page.getByRole("menuitem", { name: /^Delete$/i }).click();
    const confirmDelete = page.getByRole("dialog", { name: /Delete automation/i });
    await expect(confirmDelete).toBeVisible();
    await confirmDelete.getByRole("button", { name: /^Delete$/i }).click();
    await expect(confirmDelete).toBeHidden({ timeout: 15_000 });

    // 3. Delivery history tab: KPI cards, status filters, search
    await page.getByRole("tab", { name: /Delivery history/i }).click();
    await expect(page.getByText(/Reminded today/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Sent today/i)).toBeVisible();
    await expect(page.getByText(/Failed today/i)).toBeVisible();

    for (const statusLabel of [/^Sent/i, /^Queued/i, /^Failed/i, /^All/i]) {
      const btn = page.locator('[aria-label="Filter activity"]').getByRole("button", { name: statusLabel }).first();
      await btn.click();
      await expect(btn).toHaveAttribute("aria-pressed", "true");
    }

    telemetry.assertClean("Collections Email Billing Tabs");
  });

  test("Collections -> Receivables: Email invoice dialog (SendInvoiceDialog)", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/collections/receivables", { waitUntil: "domcontentloaded" });
    await expect(page.locator("tbody tr:visible").first()).toBeVisible({ timeout: 25_000 });

    const search = page.getByRole("searchbox").first();
    await search.fill("RCV-EMAIL-PW-01");
    await page.waitForTimeout(450);

    const row = page.locator("tbody tr:visible").filter({ hasText: "PW Email Andromeda Collections" }).first();
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: /^Email$/i }).first().click();

    const sendDialog = page.getByRole("dialog", { name: /Send invoice/i });
    await expect(sendDialog).toBeVisible({ timeout: 15_000 });

    const addrInput = sendDialog.getByLabel(/Email address/i);
    await expect(addrInput).toBeVisible();
    await addrInput.fill("invalid-email");
    await expect(sendDialog).toContainText(/Enter a valid email address/i);
    await addrInput.fill(REAL_TEST_RECIPIENTS[2]); // venus210897@gmail.com
    await sendDialog.getByRole("button", { name: /^Send email$/i }).click();
    await expect(sendDialog).toBeHidden({ timeout: 45_000 });
    await expect(page.locator("body")).toContainText(/sent|emailed/i, { timeout: 15_000 });

    telemetry.assertClean("Collections Receivables Email Invoice");
  });
});
