import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, dismissCookieBannerIfPresent } from "./helpers";

test.describe("Vendors, Financial Insights, AI Assistant, Dark Mode & i18n (09)", () => {
  test("Maintain Vendors page renders desktop table, CSV controls, and fits mobile viewport", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/maintain/vendors", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    await expect(page.getByText("PW Atlas Industrial Suppliers").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Mirza Traders").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Import CSV" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "maintain/vendors desktop");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await expect(page.getByText("PW Atlas Industrial Suppliers").first()).toBeVisible({ timeout: 20_000 });
    await assertNoHorizontalOverflow(page, "maintain/vendors mobile 390px");
    await page.setViewportSize({ width: 1280, height: 800 });

    telemetry.assertClean("Maintain vendors desktop & mobile");
  });

  test("Financial Insights Purchases scope renders KPIs, charts, and vendor analytics", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/ai", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    const scopeGroup = page.getByRole("group", { name: "Scope" });
    await expect(scopeGroup).toBeVisible({ timeout: 20_000 });
    const purchasesBtn = scopeGroup.getByRole("button", { name: "Purchases" });
    await purchasesBtn.click();
    await expect(purchasesBtn).toHaveAttribute("aria-pressed", "true", { timeout: 10_000 });

    await expect(page.getByText("Open POs").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Payable").first()).toBeVisible();
    await expect(page.getByText("Overdue").first()).toBeVisible();
    await expect(page.getByText(/Supplier share/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "ai purchases desktop");

    telemetry.assertClean("Financial insights purchases tab");
  });

  test("ERP AI Assistant opens on purchase pages, expands/restores, and closes cleanly", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    const launcher = page.locator(".erp-sidebar-aside button[data-assistant-launcher]").first();
    await expect(launcher).toBeVisible({ timeout: 15_000 });
    await launcher.click();

    const panel = page.locator(".jadeedx-assistant-panel").first();
    await expect(panel).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('textarea[aria-label="Ask Amekit Sales and Collect Assistant"]')).toBeVisible();

    const newConvoBtn = panel.getByRole("button", { name: /New conversation/i });
    if (await newConvoBtn.isEnabled().catch(() => false)) {
      await newConvoBtn.click();
    }
    await expect(panel.locator(".jadeedx-welcome-questions button").first()).toBeVisible({ timeout: 5_000 });

    await panel.getByRole("button", { name: "Expand assistant" }).click();
    await expect(panel).toHaveClass(/is-maximized/);
    await panel.getByRole("button", { name: "Restore assistant size" }).click();
    await expect(panel).not.toHaveClass(/is-maximized/);

    await panel.getByRole("button", { name: "Close assistant" }).click();
    await expect(panel).toHaveCount(0, { timeout: 5_000 });

    telemetry.assertClean("ERP AI assistant widget on purchases");
  });

  test("Dark mode and Roman Urdu i18n apply cleanly to Purchase Document Editor and restore English/Light", async ({ page }) => {
    const telemetry = attachTelemetry(page);

    // 1. Dark mode toggle on Purchase Invoice New
    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    const toDark = page.getByRole("button", { name: /Switch to dark mode/i }).first();
    await expect(toDark).toBeVisible({ timeout: 15_000 });
    await toDark.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/, { timeout: 5_000 });
    await assertNoHorizontalOverflow(page, "purchase_invoice/new dark mode");

    const toLight = page.getByRole("button", { name: /Switch to light mode/i }).first();
    await expect(toLight).toBeVisible({ timeout: 5_000 });
    await toLight.click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/, { timeout: 5_000 });

    // 2. Roman Urdu locale persistence on Purchase Invoice Editor, then restore English
    await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);

    const langTrigger = page.getByRole("button", { name: "Language" }).first();
    await expect(langTrigger).toBeVisible({ timeout: 15_000 });
    await langTrigger.click();
    await page.getByRole("menuitem", { name: "Roman Urdu" }).click();
    await expect(page.getByRole("button", { name: "Zaban" }).first()).toBeVisible({ timeout: 15_000 });

    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    const urNotesBtn = page.getByRole("button", { name: /Notes aur discount/i });
    await expect(urNotesBtn).toBeVisible({ timeout: 20_000 });
    await urNotesBtn.click();
    await expect(page.getByText("Document discount (PKR)")).toBeVisible();
    await expect(page.locator("#purchase-doc-discount")).toHaveAttribute("data-ltr", "true");

    // Restore English cleanly
    await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
    const zabanTrigger = page.getByRole("button", { name: "Zaban" }).first();
    await expect(zabanTrigger).toBeVisible({ timeout: 15_000 });
    await zabanTrigger.click();
    await page.getByRole("menuitem", { name: "English" }).click();
    await expect(page.getByRole("button", { name: "Language" }).first()).toBeVisible({ timeout: 15_000 });

    telemetry.assertClean("Dark mode and Roman Urdu i18n on purchases");
  });
});
