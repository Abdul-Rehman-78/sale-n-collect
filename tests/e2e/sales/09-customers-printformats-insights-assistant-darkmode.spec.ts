import { expect, test } from "@playwright/test";
import {
  assertClean,
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
} from "./helpers";

test.describe("Sales Module - 09 Clients, Print Formats, Dashboard, Insights, Assistant & Dark/i18n", () => {
  test("1. Maintain Clients (/maintain/customers redirect to /maintain/clients), CSV toolbar & responsive overflow", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/maintain/customers");
    await page.waitForURL(/\/maintain\/clients/, { timeout: 15_000 });
    await dismissCookieBannerIfPresent(page);

    await expect(page.getByText(/PW Sales Enterprise/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/PW Meridian Retail Traders/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /import csv/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /export csv/i })).toBeVisible();

    await assertNoHorizontalOverflow(page, "Maintain Clients desktop");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await expect(page.getByText(/PW Sales Enterprise/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "Maintain Clients 390px mobile");

    assertClean(telemetry, "Maintain Clients & overflow");
  });

  test("2. Maintain Print Formats live SALES INVOICE preview, Fields/FBR controls & mobile layout", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/maintain/print-formats");
    await dismissCookieBannerIfPresent(page);

    await expect(page.getByRole("heading", { name: /sales invoice/i }).filter({ visible: true }).first()).toBeVisible({
      timeout: 15_000,
    });

    // Open Fields menu & check toggles
    const fieldsBtn = page.getByRole("button", { name: /^fields$/i }).first();
    await expect(fieldsBtn).toBeVisible();
    await fieldsBtn.click();
    await expect(page.getByText("PO no", { exact: true })).toBeVisible();
    await expect(page.getByText("Delivery challan no", { exact: true })).toBeVisible();
    await expect(page.getByText("STRN", { exact: true })).toBeVisible();

    // Open FBR block menu & test alignment controls (without persisting unwanted template)
    const fbrBtn = page.getByRole("button", { name: /^fbr block$/i }).first();
    await fbrBtn.click();
    await expect(page.getByRole("button", { name: /^center$/i }).first()).toBeVisible();
    await page.getByRole("button", { name: /^center$/i }).first().click();
    await page.getByRole("button", { name: /^left$/i }).first().click();

    await assertNoHorizontalOverflow(page, "Print Formats desktop");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { name: /sales invoice/i }).filter({ visible: true }).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "Print Formats 390px mobile");

    assertClean(telemetry, "Print Formats & mobile preview");
  });

  test("3. Home Dashboard Sales overview / period toggle / FBR banner & Insights Sales & FBR scope + Ask your data", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // Home dashboard
    await page.goto("/");
    await dismissCookieBannerIfPresent(page);
    await expect(
      page.getByText(/sales overview/i).filter({ visible: true }).first(),
    ).toBeVisible({ timeout: 15_000 });

    // Daily / Weekly / Monthly header period toggle
    const dailyBtn = page.getByRole("button", { name: /^daily$/i }).first();
    const weeklyBtn = page.getByRole("button", { name: /^weekly$/i }).first();
    const monthlyBtn = page.getByRole("button", { name: /^monthly$/i }).first();
    await expect(monthlyBtn).toBeVisible();
    await dailyBtn.click();
    await weeklyBtn.click();
    await monthlyBtn.click();

    // Pending FBR banner & View invoices link
    const viewInvLink = page.getByRole("link", { name: /view invoices/i }).filter({ visible: true }).first();
    await expect(viewInvLink).toBeVisible();
    await expect(viewInvLink).toHaveAttribute("href", /\/docs\/sale_invoice/);
    await assertNoHorizontalOverflow(page, "Home dashboard desktop");

    // Insights (/ai)
    await page.goto("/ai");
    const scopeGroup = page.getByRole("group", { name: "Scope" });
    await expect(scopeGroup).toBeVisible({ timeout: 15_000 });
    const salesScopeBtn = scopeGroup.getByRole("button", { name: /^sales$/i });
    await expect(salesScopeBtn).toBeVisible();
    await expect(salesScopeBtn).toHaveAttribute("aria-pressed", "true");

    // Seeded failed PRAL 0052 (SI-PW-003) should appear in FBR queue / alerts
    await expect(page.getByText(/0052/).first()).toBeVisible({ timeout: 15_000 });

    // Ask your data sheet opens cleanly
    const askBtn = page.getByRole("button", { name: /ask your data/i }).first();
    await expect(askBtn).toBeVisible();
    await askBtn.click();
    await expect(page.getByRole("dialog").or(page.locator("[data-slot='sheet-content']")).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press("Escape");

    await assertNoHorizontalOverflow(page, "Insights Sales & FBR desktop");
    assertClean(telemetry, "Home Dashboard & Insights Sales");
  });

  test("4. ERP AI Assistant widget open, expand/restore, close on /docs/sale_invoice", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice");
    await dismissCookieBannerIfPresent(page);

    const launcher = page.locator(".erp-sidebar-aside button[data-assistant-launcher]");
    await expect(launcher).toBeVisible({ timeout: 15_000 });
    await launcher.click();

    const panel = page.locator(".jadeedx-assistant-panel");
    await expect(panel).toBeVisible({ timeout: 10_000 });

    const expandBtn = panel.getByRole("button", { name: /expand assistant/i });
    if (await expandBtn.isVisible().catch(() => false)) {
      await expandBtn.click();
      const restoreBtn = panel.getByRole("button", { name: /restore assistant size/i });
      await expect(restoreBtn).toBeVisible({ timeout: 5000 });
      await restoreBtn.click();
    }

    await panel.getByRole("button", { name: /close assistant/i }).click();
    await expect(panel).toBeHidden({ timeout: 10_000 });

    assertClean(telemetry, "AI Assistant widget");
  });

  test("5. Dark mode toggle & Roman Urdu (ur) persistence + data-ltr numeric inputs on /docs/sale_invoice/new", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    try {
      await page.goto("/docs/sale_invoice");
      await dismissCookieBannerIfPresent(page);

      // Switch to dark mode
      const darkBtn = page.getByRole("button", { name: /switch to dark mode/i }).first();
      await expect(darkBtn).toBeVisible({ timeout: 15_000 });
      await darkBtn.click();
      await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 10_000 });

      await page.reload();
      await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 10_000 });

      // Restore light mode
      const lightBtn = page.getByRole("button", { name: /switch to light mode/i }).first();
      await expect(lightBtn).toBeVisible({ timeout: 10_000 });
      await lightBtn.click();
      await expect(page.locator("html")).not.toHaveClass(/dark/, { timeout: 10_000 });

      // Switch to Roman Urdu via /settings/language ErpDropdown
      await page.goto("/settings/language");
      const langTrigger = page.getByRole("button", { name: /^language$/i }).first();
      await expect(langTrigger).toBeVisible({ timeout: 15_000 });
      await langTrigger.click();
      const romanOption = page.getByRole("option", { name: /roman urdu/i }).first();
      await expect(romanOption).toBeVisible({ timeout: 10_000 });
      await romanOption.click();

      // Trigger updates to "Zaban" in Roman Urdu
      await expect(page.getByRole("button", { name: /^zaban$/i }).first()).toBeVisible({
        timeout: 20_000,
      });

      // Navigate to /docs/sale_invoice/new and check numeric LTR protection on discount
      await page.goto("/docs/sale_invoice/new");
      const notesBtn = page.getByRole("button", { name: /notes & discount|notes aur discount/i }).first();
      await expect(notesBtn).toBeVisible({ timeout: 15_000 });
      await notesBtn.click();
      await expect(page.locator("#invoice-discount")).toHaveAttribute("data-ltr", "true");

      await assertNoHorizontalOverflow(page, "Roman Urdu Sale Invoice editor");
    } finally {
      // Restore English & Light mode unconditionally
      await page.goto("/settings/language").catch(() => {});
      const zabanBtn = page.getByRole("button", { name: /zaban|language|زبان/i }).first();
      if (await zabanBtn.isVisible().catch(() => false)) {
        await zabanBtn.click();
        const engItem = page.getByRole("option", { name: /english/i }).first();
        if (await engItem.waitFor({ state: "visible", timeout: 5000 }).then(() => true).catch(() => false)) {
          await engItem.click();
          await expect(page.getByRole("button", { name: /^language$/i }).first()).toBeVisible({
            timeout: 15_000,
          }).catch(() => {});
        }
      }
      const lightRestore = page.getByRole("button", { name: /switch to light mode/i }).first();
      if (await lightRestore.isVisible().catch(() => false)) {
        await lightRestore.click();
        await page.waitForTimeout(300);
      }
    }

    assertClean(telemetry, "Dark mode & Roman Urdu persistence");
  });
});
