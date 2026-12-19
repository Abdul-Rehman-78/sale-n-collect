import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, measureAction } from "./helpers";

test.describe("Email Modules NFRs: Mobile Responsiveness, Dark Mode, RTL & Performance", () => {
  test("Mobile (390x844) layout audit across /settings/email, /email/inbox, /collections/email & document email modal", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. /settings/email mobile
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#email-sending")).toBeVisible({ timeout: 25_000 });
    await assertNoHorizontalOverflow(page, "Settings Email Mobile");

    // Mobile Test Emails dialog is full-screen below md
    const mobileTestBtn = page.getByRole("button", { name: /^Test Emails$/i }).first();
    await expect(mobileTestBtn).toBeVisible();
    await mobileTestBtn.click();
    const testDialog = page.getByRole("dialog");
    await expect(testDialog).toBeVisible({ timeout: 10_000 });
    await expect(async () => {
      const box = await testDialog.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(385);
    }).toPass({ timeout: 5_000 });
    await assertNoHorizontalOverflow(page, "Test Emails Dialog Mobile");
    await testDialog.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(testDialog).toBeHidden();

    // 2. /email/inbox mobile
    await page.goto("/email/inbox", { waitUntil: "domcontentloaded" });
    await expect(page.locator("section.mailbox")).toBeVisible({ timeout: 25_000 });
    await assertNoHorizontalOverflow(page, "Email Inbox Mobile");
    // Verify mobile header Refresh and Compose buttons fit cleanly inside the 390px viewport
    for (const btnName of [/^Refresh$/i, /^Compose$/i]) {
      const btn = page.getByRole("button", { name: btnName }).first();
      await expect(btn).toBeVisible();
      const bBox = await btn.boundingBox();
      expect(bBox, `${btnName} missing bounding box`).toBeTruthy();
      expect((bBox!.x ?? 0) + (bBox!.width ?? 0)).toBeLessThanOrEqual(392);
    }

    // Mobile compose button & full-screen composer
    await page.getByRole("button", { name: /^Compose$/i }).first().click();
    await expect(page.locator("section.mail-composer")).toBeVisible({ timeout: 10_000 });
    await assertNoHorizontalOverflow(page, "Email Inbox Composer Mobile");
    await page.locator("section.mail-composer").getByRole("button", { name: /Discard draft/i }).click();
    await page.getByRole("dialog", { name: /Discard this draft/i }).getByRole("button", { name: /Discard draft/i }).click();

    // 3. /collections/email mobile
    await page.goto("/collections/email", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Outstanding").first()).toBeVisible({ timeout: 25_000 });
    await assertNoHorizontalOverflow(page, "Collections Email Billing Mobile");

    // 4. Document Email Modal mobile (open visible card link on mobile)
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-EMAIL-PW-01");
    const mobileInvoiceLink = page
      .locator('a[href*="/docs/sale_invoice/"]:visible')
      .filter({ hasText: "SI-EMAIL-PW-01" })
      .first();
    await expect(mobileInvoiceLink).toBeVisible({ timeout: 15_000 });
    await mobileInvoiceLink.click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 20_000 });
    await page.getByRole("button", { name: /^Send$|Send email|Email/i }).first().click();
    const docDialog = page.locator('[role="dialog"]:not([data-global-loader])').first();
    await expect(docDialog).toBeVisible({ timeout: 45_000 });
    await expect(async () => {
      const docBox = await docDialog.boundingBox();
      expect(docBox?.width ?? 0).toBeGreaterThanOrEqual(385);
    }).toPass({ timeout: 5_000 });
    await assertNoHorizontalOverflow(page, "Document Email Dialog Mobile");
    await docDialog.getByRole("button", { name: /^Cancel$/i }).click();

    telemetry.assertClean("Email Mobile Responsive Sweep");
  });

  test("Dark mode & RTL (ur-ar) rendering without errors or overflow", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Enable dark mode via localStorage/html class if supported
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#email-sending")).toBeVisible({ timeout: 25_000 });
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
    });
    await assertNoHorizontalOverflow(page, "Settings Email Dark Mode");

    // Switch to Urdu (ur-ar) via localStorage + reload
    await page.evaluate(() => {
      localStorage.setItem("jadeedx-locale", "ur-ar");
      document.cookie = "jadeedx-locale=ur-ar; path=/";
    });
    await page.goto("/settings/email", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#email-sending")).toBeVisible({ timeout: 25_000 });
    await assertNoHorizontalOverflow(page, "Settings Email RTL ur-ar");

    await page.goto("/email/inbox", { waitUntil: "domcontentloaded" });
    await expect(page.locator("section.mailbox")).toBeVisible({ timeout: 25_000 });
    await assertNoHorizontalOverflow(page, "Email Inbox RTL ur-ar");

    // Collections email billing stays LTR EnglishOnlyContent even under ur-ar
    await page.goto("/collections/email", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".billing-workspace.erp-english-only-pane")).toHaveAttribute("dir", "ltr", { timeout: 25_000 });
    await assertNoHorizontalOverflow(page, "Collections Email Billing under ur-ar");

    // Restore English locale
    await page.evaluate(() => {
      localStorage.setItem("jadeedx-locale", "en");
      document.cookie = "jadeedx-locale=en; path=/";
      document.documentElement.classList.remove("dark");
    });

    telemetry.assertClean("Dark mode & RTL sweep");
  });

  test("Performance benchmark across email routes", async ({ page }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    const routes = ["/settings/email", "/email/inbox", "/collections/email"];
    for (const route of routes) {
      const { ms } = await measureAction(`Nav ${route}`, async () => {
        await page.goto(route, { waitUntil: "networkidle" });
      });
      expect(ms, `${route} took too long (${ms}ms)`).toBeLessThan(20_000);
    }
    telemetry.assertClean("Performance benchmark");
  });
});
