import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, detUuid, gotoItemsPage } from "./helpers";

test.describe("01 - Navigation, Tabs, Deep Links & Responsive Layout", () => {
  test("loads /maintain/items with tab strip counts and switches tabs via click, keyboard, URL, and history", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const tablist = page.getByRole("tablist", { name: "Items and inventory" });
    const catalogTab = tablist.getByRole("tab", { name: /Catalog/i });
    const pendingTab = tablist.getByRole("tab", { name: /Pending/i });
    const locationsTab = tablist.getByRole("tab", { name: /Locations/i });

    await expect(catalogTab).toHaveAttribute("aria-selected", "true");
    await expect(pendingTab).toContainText("3");
    await expect(locationsTab).toContainText(/\d+/);
    await expect(page.getByRole("button", { name: /Add item/i })).toBeVisible();

    // Switch to Pending tab via click -> URL updates
    await pendingTab.click();
    await expect(pendingTab).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/tab=pending/);
    await expect(page.getByText(/Invoice auto-add/i)).toBeVisible();

    // Keyboard navigation: ArrowRight -> Locations, Home -> Catalog, End -> Locations
    await pendingTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(locationsTab).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/tab=locations/);
    await expect(page.getByRole("button", { name: /Add location/i })).toBeVisible();

    await page.keyboard.press("Home");
    await expect(catalogTab).toHaveAttribute("aria-selected", "true");
    await expect(page).not.toHaveURL(/tab=/);

    await page.keyboard.press("End");
    await expect(locationsTab).toHaveAttribute("aria-selected", "true");

    // Browser back/forward navigation across pushState tabs
    await page.goBack();
    await expect(catalogTab).toHaveAttribute("aria-selected", "true");
    await page.goForward();
    await expect(locationsTab).toHaveAttribute("aria-selected", "true");

    telemetry.assertClean("tabs-and-history");
  });

  test("deep links: ?tab=pending, ?tab=locations, ?item=<id>, ?tool=bulk-tax, and /maintain/items/bulk redirect", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // ?tab=pending
    await gotoItemsPage(page, "?tab=pending", telemetry);
    await expect(page.getByRole("tab", { name: /Pending/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // ?tab=locations
    await gotoItemsPage(page, "?tab=locations", telemetry);
    await expect(page.getByRole("tab", { name: /Locations/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // ?item=<id> opens editor directly
    const itemId = detUuid("tracked-bearing");
    await page.goto(`/maintain/items?item=${itemId}`, { waitUntil: "domcontentloaded" });
    const panel = page.locator("[data-items-panel]");
    await expect(panel).toBeVisible({ timeout: 20_000 });
    await expect(panel.getByLabel("Item name")).toHaveValue("PW-ITM-EDGE Tracked Stock Bearing");
    await panel.getByRole("button", { name: "Close panel" }).click();
    await expect(panel).not.toBeVisible();
    await expect(page.getByRole("tablist", { name: "Items and inventory" })).toBeVisible();

    // /maintain/items/bulk redirects to ?tool=bulk-tax and opens BulkTaxPanel
    await page.goto("/maintain/items/bulk", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/maintain\/items\?tool=bulk-tax/);
    const bulkPanel = page.locator("[data-items-panel]");
    await expect(bulkPanel).toBeVisible();
    await expect(bulkPanel.getByText("Bulk tax update")).toBeVisible();
    await bulkPanel.getByRole("button", { name: "Close panel" }).click();

    telemetry.assertClean("deep-links");
  });

  test("responsive viewports (1440, 1024, 768, 390 mobile): zero horizontal overflow and mobile cards render", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    // Desktop 1440x900: table visible, mobile cards hidden
    await expect(page.getByRole("table", { name: "Product catalog" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "1440x900");

    // 1024x768
    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, "1024x768");

    // 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page, "768x1024");

    // Mobile 390x844: table hidden, mobile card list visible, toolbar controls inside viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("table", { name: "Product catalog" })).not.toBeVisible();
    await assertNoHorizontalOverflow(page, "390x844 mobile catalog (unfiltered)");
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("PW-ITM-EDGE Tracked Stock Bearing");
    await expect(
      page.locator("div.md\\:hidden").getByText("PW-ITM-EDGE Tracked Stock Bearing"),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "390x844 mobile catalog (filtered)");
    await page.getByRole("searchbox", { name: "Search catalog" }).fill("");

    // Check Locations mobile card list too
    await page.getByRole("tab", { name: /Locations/i }).click();
    await assertNoHorizontalOverflow(page, "390x844 mobile locations");

    // Check Pending mobile view too
    await page.getByRole("tab", { name: /Pending/i }).click();
    await assertNoHorizontalOverflow(page, "390x844 mobile pending");

    telemetry.assertClean("responsive");
  });
});
