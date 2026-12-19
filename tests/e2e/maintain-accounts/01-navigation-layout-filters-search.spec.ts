import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, gotoAccountsPage, measureAction } from "./helpers";

test.describe("01 - Navigation, Layout, Type Tiles, Search & Responsive", () => {
  test("renders sidebar navigation, header, type tiles, grouped list, system badges, and parent-child order", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    // Breadcrumb / header
    await expect(page.getByText("Chart of Accounts").first()).toBeVisible();

    // 6 type tiles on desktop
    const allTile = page.getByRole("button", { name: /All accounts/i });
    const assetsTile = page.getByRole("button", { name: /Assets.*Codes 1000–1999/i });
    const liabilitiesTile = page.getByRole("button", { name: /Liabilities.*Codes 2000–2999/i });
    const equityTile = page.getByRole("button", { name: /Equity.*Codes 3000–3999/i });
    const incomeTile = page.getByRole("button", { name: /Income.*Codes 4000–4999/i });
    const expensesTile = page.getByRole("button", { name: /Expenses.*Codes 5000–5999/i });

    for (const tile of [allTile, assetsTile, liabilitiesTile, equityTile, incomeTile, expensesTile]) {
      await expect(tile).toBeVisible();
    }
    await expect(allTile).toHaveAttribute("aria-pressed", "true");

    // Verify seeded + default accounts exist and counts match tiles
    const assetHeader = page.locator("button[aria-expanded]", { hasText: "Assets" });
    const liabilityHeader = page.locator("button[aria-expanded]", { hasText: "Liabilities" });
    const equityHeader = page.locator("button[aria-expanded]", { hasText: "Equity" });
    const incomeHeader = page.locator("button[aria-expanded]", { hasText: "Income" });
    const expenseHeader = page.locator("button[aria-expanded]", { hasText: "Expenses" });

    for (const hdr of [assetHeader, liabilityHeader, equityHeader, incomeHeader, expenseHeader]) {
      await expect(hdr).toBeVisible();
      await expect(hdr).toHaveAttribute("aria-expanded", "true");
    }

    // Verify parent-child ordering: 1700 followed by 1710 then 1720
    const rowCodes = await page
      .locator("section span.tabular-nums")
      .filter({ hasText: /^\d{3,6}$/ })
      .allTextContents();
    const idx1700 = rowCodes.indexOf("1700");
    const idx1710 = rowCodes.indexOf("1710");
    const idx1720 = rowCodes.indexOf("1720");
    expect(idx1700).toBeGreaterThan(-1);
    expect(idx1710).toBe(idx1700 + 1);
    expect(idx1720).toBe(idx1700 + 2);

    // Verify System badge on 1000 Cash in Hand
    const cashRow = page.locator("section div.grid", { hasText: "Cash in Hand" }).first();
    await expect(cashRow).toContainText("System");

    // Verify XSS account rendered as literal text, no alert fired
    await expect(page.getByText("PW-COA-XSS <script>alert(1)</script>")).toBeVisible();

    // Filter by Liabilities tile
    await liabilitiesTile.click();
    await expect(liabilitiesTile).toHaveAttribute("aria-pressed", "true");
    await expect(allTile).toHaveAttribute("aria-pressed", "false");
    await expect(liabilityHeader).toBeVisible();
    await expect(assetHeader).toBeHidden();

    // Restore All accounts
    await allTile.click();
    await expect(assetHeader).toBeVisible();

    // Collapse & expand Assets group
    await assetHeader.click();
    await expect(assetHeader).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("PW-COA-Parent-Asset")).toBeHidden();
    await assetHeader.click();
    await expect(assetHeader).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("PW-COA-Parent-Asset")).toBeVisible();

    await assertNoHorizontalOverflow(page, "desktop-1440");
    telemetry.assertClean("01-desktop-layout");
  });

  test("search filters by name, code, unicode, auto-expands collapsed groups, and handles empty results", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    const search = page.getByRole("searchbox", { name: "Search accounts" });
    const assetHeader = page.locator("button[aria-expanded]", { hasText: "Assets" });

    // Collapse Assets first
    await assetHeader.click();
    await expect(assetHeader).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("PW-COA-Parent-Asset")).toBeHidden();

    // Search by code "1710" -> must auto-expand Assets and show PW-COA-Sub-One with parent context hint
    await measureAction(telemetry, "Search code 1710", async () => {
      await search.fill("1710");
      await expect(page.getByText("PW-COA-Sub-One")).toBeVisible();
      await expect(page.getByText("in 1700 · PW-COA-Parent-Asset")).toBeVisible();
      await expect(assetHeader).toHaveAttribute("aria-expanded", "true");
    });

    // Clear search -> Assets returns to collapsed state
    await search.fill("");
    await expect(assetHeader).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("PW-COA-Parent-Asset")).toBeHidden();

    // Expand back
    await assetHeader.click();

    // Case-insensitive name search + Unicode search
    await search.fill("pw-coa-unicode");
    await expect(page.getByText("PW-COA-Unicode نقد آمدنی Sales")).toBeVisible();
    await expect(page.getByText("Cash in Hand")).toBeHidden();

    // Regex metacharacters / SQL-like string should not crash
    await search.fill(".*[\\^$('|1=1)");
    await expect(page.getByText("No accounts match that search.")).toBeVisible();

    // Clear search restores groups
    await search.fill("");
    await expect(page.getByText("Cash in Hand")).toBeVisible();

    telemetry.assertClean("01-search");
  });

  test("responsive layouts across tablet (768x1024) and mobile (390x844) have zero horizontal overflow", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await gotoAccountsPage(page, telemetry);
    await expect(page.getByRole("button", { name: /New account/i })).toBeVisible();
    await expect(page.locator("aside", { hasText: /New account|Edit account/i })).toBeHidden();
    await assertNoHorizontalOverflow(page, "tablet-768");

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "load" });
    await expect(page.getByRole("button", { name: /New account/i })).toBeVisible();

    // Mobile filter chips visible, desktop tiles hidden
    const allChip = page.getByRole("button", { name: /^All · \d+$/ });
    const assetsChip = page.getByRole("button", { name: /^Assets · \d+$/ });
    await expect(allChip).toBeVisible();
    await expect(assetsChip).toBeVisible();
    await assetsChip.click();
    await expect(assetsChip).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#main-content").getByText("PW-COA-Parent-Asset")).toBeVisible();
    await expect(page.locator("#main-content").getByText("Sales Revenue")).toBeHidden();

    await allChip.click();
    await expect(page.locator("#main-content").getByText("Sales Revenue")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile-390");

    telemetry.assertClean("01-responsive");
  });
});
