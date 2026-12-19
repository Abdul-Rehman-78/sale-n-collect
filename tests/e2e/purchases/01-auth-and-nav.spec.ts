import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

const PURCHASE_NAV_LINKS = [
  { href: "/purchases/import", label: "Import" },
  { href: "/docs/purchase_order", label: "Purchase Order" },
  { href: "/docs/goods_receipt", label: "Goods Receipt (GRN)" },
  { href: "/docs/purchase_invoice", label: "Purchase Invoice" },
  { href: "/docs/purchase_return", label: "Purchase Return" },
];

test.describe("Purchases Module — Navigation & Shell", () => {
  test("sidebar Purchases accordion opens and every enabled purchase link navigates cleanly without console/5xx errors", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const purchasesToggle = page.getByRole("button", { name: /^Purchases$/i }).first();
    await expect(purchasesToggle).toBeVisible();
    const expanded = await purchasesToggle.getAttribute("aria-expanded");
    if (expanded !== "true") {
      await purchasesToggle.click();
    }

    for (const item of PURCHASE_NAV_LINKS) {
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

  test("mobile drawer opens Purchases group and navigates cleanly on 390x844", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const openMenuBtn = page.getByRole("button", { name: /open menu/i }).first();
    await expect(openMenuBtn).toBeVisible();
    await openMenuBtn.click();

    const purchasesToggle = page.getByRole("button", { name: /^Purchases$/i }).last();
    await expect(purchasesToggle).toBeVisible();
    if ((await purchasesToggle.getAttribute("aria-expanded")) !== "true") {
      await purchasesToggle.click();
    }

    const piLink = page.locator('a[href="/docs/purchase_invoice"]:visible').last();
    await expect(piLink).toBeVisible();
    await piLink.click();
    await page.waitForURL("**/docs/purchase_invoice", { timeout: 20_000 });
    await assertNoHorizontalOverflow(page, "Mobile /docs/purchase_invoice");

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
