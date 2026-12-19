import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

const SALES_NAV_LINKS = [
  { href: "/sales/import", label: "Import" },
  { href: "/docs/sale_quotation", label: "Quotation" },
  { href: "/docs/sale_order", label: "Sale Order" },
  { href: "/docs/delivery_challan", label: "Delivery Challan" },
  { href: "/docs/sale_invoice", label: "Sale Invoice" },
  { href: "/docs/sale_invoice_nontax", label: "Non-Tax Sale Invoice" },
  { href: "/docs/sale_return", label: "Sale Return" },
];

test.describe("Sales Module — Navigation & Shell", () => {
  test("sidebar Sales accordion opens and every sales link navigates cleanly without console/5xx errors", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const salesToggle = page.getByRole("button", { name: /^Sales$/i }).first();
    await expect(salesToggle).toBeVisible();
    const expanded = await salesToggle.getAttribute("aria-expanded");
    if (expanded !== "true") {
      await salesToggle.click();
    }

    for (const item of SALES_NAV_LINKS) {
      const link = page.locator(`a[href="${item.href}"]`).first();
      await expect(link, `Sidebar link ${item.href} should be visible`).toBeVisible();
      await link.click();
      await page.waitForURL(`**${item.href}`, { timeout: 20_000 });
      await page.waitForLoadState("networkidle").catch(() => {});

      await assertNoHorizontalOverflow(page, `Desktop ${item.href}`);
      await expect(page.locator("body")).not.toContainText(/application error|something went wrong|404/i);
    }

    expect(telemetry.pageErrors, `Uncaught page errors: ${telemetry.pageErrors.join("; ")}`).toEqual([]);
    expect(telemetry.serverErrors, `5xx responses: ${JSON.stringify(telemetry.serverErrors)}`).toEqual([]);
    expect(telemetry.consoleErrors, `Console errors: ${telemetry.consoleErrors.join("; ")}`).toEqual([]);
  });

  test("mobile drawer opens Sales group and navigates cleanly on 390x844", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const openMenuBtn = page.getByRole("button", { name: /open menu/i }).first();
    await expect(openMenuBtn).toBeVisible();
    await openMenuBtn.click();

    const salesToggle = page.getByRole("button", { name: /^Sales$/i }).last();
    await expect(salesToggle).toBeVisible();
    if ((await salesToggle.getAttribute("aria-expanded")) !== "true") {
      await salesToggle.click();
    }

    const siLink = page.locator('a[href="/docs/sale_invoice"]:visible').last();
    await expect(siLink).toBeVisible();
    await siLink.click();
    await page.waitForURL("**/docs/sale_invoice", { timeout: 20_000 });
    await assertNoHorizontalOverflow(page, "Mobile /docs/sale_invoice");

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
