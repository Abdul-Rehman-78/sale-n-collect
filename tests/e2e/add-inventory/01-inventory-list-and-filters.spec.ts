import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, measureAction } from "./helpers";

test.describe("Inventory workspace — list, navigation, filters & responsive checks", () => {
  test("01. Routes, breadcrumb, tabs, keyboard nav, popstate and header slots", async ({ page }) => {
    const telemetry = attachTelemetry(page);

    await measureAction(telemetry, "goto /add-inventory", async () => {
      await page.goto("/add-inventory", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("tab", { name: "Inventory", exact: true })).toBeVisible();
    });

    // Breadcrumb & LTR enforcement
    await expect(page.locator("header")).toContainText("Maintain");
    await expect(page.locator("header")).toContainText("Add/Edit Inventory");
    const paneDir = await page.locator(".erp-english-only-pane").first().getAttribute("dir");
    expect(paneDir).toBe("ltr");

    // Inventory tab active by default, header metrics + Refresh present
    const invTab = page.getByRole("tab", { name: "Inventory", exact: true });
    const addTab = page.getByRole("tab", { name: "Add inventory", exact: true });
    await expect(invTab).toHaveAttribute("aria-selected", "true");
    await expect(addTab).toHaveAttribute("aria-selected", "false");
    await expect(page.getByLabel("Inventory summary")).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh inventory" })).toBeVisible();

    // Switch to Add inventory tab via click -> URL updates, header summary hides, Save to catalog appears
    await addTab.click();
    await expect(page).toHaveURL(/\/add-inventory\?tab=add/);
    await expect(addTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Inventory summary")).toBeHidden();
    await expect(page.getByRole("button", { name: /save to catalog/i })).toBeVisible();

    // Browser Back/Forward popstate syncs tab
    await page.goBack();
    await expect(invTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Inventory summary")).toBeVisible();
    await page.goForward();
    await expect(addTab).toHaveAttribute("aria-selected", "true");

    // Keyboard tab navigation (ArrowLeft / ArrowRight / End / Home)
    await addTab.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(invTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(addTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(invTab).toHaveAttribute("aria-selected", "true");

    // Direct entry URLs: ?tab=add, /add-inventory/add, /add-inventory/view
    await page.goto("/add-inventory/add", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("tab", { name: "Add inventory", exact: true })).toHaveAttribute("aria-selected", "true");
    await page.goto("/add-inventory/view", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("tab", { name: "Inventory", exact: true })).toHaveAttribute("aria-selected", "true");

    telemetry.assertClean("routes and tabs");
  });

  test("02. Header metrics math, search, type/stock filters, pagination, Details popover & Refresh", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/add-inventory", { waitUntil: "domcontentloaded" });

    // Read header metrics: Items = Tracked + Not tracked
    const summary = page.getByLabel("Inventory summary");
    await expect(summary).toBeVisible();
    const summaryText = (await summary.innerText()).replace(/\s+/g, " ").trim();
    const itemsMatch = summaryText.match(/Items\s+([\d,]+)/);
    const trackedMatch = summaryText.match(/Tracked\s+([\d,]+)/);
    const notTrackedMatch = summaryText.match(/Not tracked\s+([\d,]+)/);
    expect(itemsMatch && trackedMatch && notTrackedMatch).toBeTruthy();

    const totalItems = Number(itemsMatch![1].replace(/,/g, ""));
    const trackedCount = Number(trackedMatch![1].replace(/,/g, ""));
    const notTrackedCount = Number(notTrackedMatch![1].replace(/,/g, ""));
    expect(totalItems).toBe(trackedCount + notTrackedCount);
    expect(totalItems).toBeGreaterThanOrEqual(6);

    // Search placeholder clipping / width check (UX audit)
    const searchInput = page.getByLabel("Search inventory");
    const placeholderMetrics = await searchInput.evaluate((el) => {
      const input = el as HTMLInputElement;
      const cs = window.getComputedStyle(input);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      let textWidth = 0;
      if (ctx) {
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        textWidth = ctx.measureText(input.placeholder).width;
      }
      const innerWidth =
        input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return {
        clientWidth: input.clientWidth,
        innerWidth: Math.round(innerWidth),
        placeholderTextWidth: Math.round(textWidth),
        placeholder: input.placeholder,
      };
    });
    console.log("[UX-CHECK] Search input placeholder fit:", placeholderMetrics);
    expect(placeholderMetrics.placeholderTextWidth).toBeLessThanOrEqual(placeholderMetrics.innerWidth);

    const desktopTable = page.getByRole("table", { name: "Inventory items" });

    // Search by Name
    await searchInput.fill("PW-INV-ZERO");
    await expect(desktopTable.getByText("PW-INV-ZERO Out of Stock Bearing 6204")).toBeVisible();
    await expect(page.getByText("1 matching")).toBeVisible();

    // Search by SKU
    await searchInput.fill("PW-SVC-001");
    await expect(desktopTable.getByText("PW-INV-SVC Installation & Calibration Service")).toBeVisible();

    // Search by Barcode
    await searchInput.fill("8964000123456");
    await expect(desktopTable.getByText("PW-INV-ZERO Out of Stock Bearing 6204")).toBeVisible();

    // Search by HS code
    await searchInput.fill("7304.4100");
    await expect(desktopTable.getByText("PW-INV-FRAC Copper Coil Zero-Rate Test")).toBeVisible();

    // Empty search results + Clear search
    await searchInput.fill("NON_EXISTENT_XYZ_99999");
    await expect(page.getByText("No items match your search.")).toBeVisible();
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(searchInput).toHaveValue("");
    await expect(page.getByText(`${totalItems.toLocaleString("en-US")} total`)).toBeVisible();

    // Type filter: Services
    const typeGroup = page.getByRole("radiogroup", { name: "Item type" });
    await typeGroup.getByRole("radio", { name: /services/i }).click();
    await expect(desktopTable.getByText("PW-INV-SVC Installation & Calibration Service")).toBeVisible();
    await expect(desktopTable.getByText("PW-INV-SVC Exempt Advisory Retainer")).toBeVisible();
    await expect(desktopTable.getByText("PW-INV-ZERO Out of Stock Bearing 6204")).toHaveCount(0);

    // Switch back to All types & test Stock filter: Tracked -> Zero stock & Fractional stock visible
    await typeGroup.getByRole("radio", { name: /all types/i }).click();
    const stockGroup = page.getByRole("radiogroup", { name: "Stock tracking" });
    await stockGroup.getByRole("radio", { name: /^tracked$/i }).click();
    await expect(page.getByText(`${trackedCount.toLocaleString("en-US")} total`)).toBeVisible();
    await expect(desktopTable.getByText("PW-INV-ZERO Out of Stock Bearing 6204")).toBeVisible();
    await expect(desktopTable.getByText("PW-INV-FRAC Copper Coil Zero-Rate Test")).toBeVisible();
    await expect(desktopTable.getByText("PW-INV-SVC Installation & Calibration Service")).toHaveCount(0);

    // Combined filter: Services + Tracked -> 0 results
    await typeGroup.getByRole("radio", { name: /services/i }).click();
    await expect(page.getByText("No items match your search.")).toBeVisible();

    // Reset filters
    await typeGroup.getByRole("radio", { name: /all types/i }).click();
    await stockGroup.getByRole("radio", { name: /any stock/i }).click();

    // Cell formatting & XSS safety checks on seeded items
    await searchInput.fill("PW-INV-");
    const longRow = page.locator("tbody tr", { hasText: "PW-INV-LONG" });
    await expect(longRow).toBeVisible();
    await expect(longRow).toContainText("12,500,000");
    await expect(longRow).toContainText("9,850,000");
    await expect(longRow).toContainText("42");

    // Fractional stock & 0 price -> "Not set" on desktop
    const fracRow = page.locator("tbody tr", { hasText: "PW-INV-FRAC" });
    await expect(fracRow).toContainText("12.375");
    await expect(fracRow).toContainText("Not set");

    // Zero stock warning badge
    const zeroRow = page.locator("tbody tr", { hasText: "PW-INV-ZERO" });
    await expect(zeroRow.getByText("0", { exact: true })).toBeVisible();

    // Search with whitespace & special regex chars
    await searchInput.fill("  <img src=x  ");
    await expect(desktopTable.getByText(/PW-INV-LONG/)).toBeVisible();
    await searchInput.fill("  pw-inv-zero  ");
    await expect(desktopTable.getByText("PW-INV-ZERO Out of Stock Bearing 6204")).toBeVisible();
    await searchInput.fill("PW-INV-");

    // Details popover on zeroRow (has barcode, location, reorder level 15)
    await zeroRow.getByRole("button", { name: /details/i }).click();
    const popover = page.getByRole("dialog").filter({ hasText: "Item details" });
    await expect(popover).toBeVisible();
    await expect(popover).toContainText("8964000123456");
    await expect(popover).toContainText("15");
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();

    // Details popover on fracRow (missing barcode & location -> N/A, reorder level 2.5)
    await fracRow.getByRole("button", { name: /details/i }).click();
    const fracPopover = page.getByRole("dialog").filter({ hasText: "Item details" });
    await expect(fracPopover).toBeVisible();
    await expect(fracPopover).toContainText("N/A");
    await expect(fracPopover).toContainText("2.5");
    await page.keyboard.press("Escape");
    await expect(fracPopover).toBeHidden();

    await searchInput.fill("");

    // Rows per page & Pagination
    const rowsSelect = page.getByRole("button", { name: /rows per page/i });
    await rowsSelect.click();
    await page.getByRole("option", { name: "15 rows" }).click();
    await expect(desktopTable.locator("tbody tr")).toHaveCount(15);

    const page2Btn = page.getByRole("navigation", { name: /pagination/i }).getByRole("button", { name: "2" });
    await page2Btn.click();
    await expect(page.getByText(/16–30 of/i)).toBeVisible();

    // Switching rows per page resets to page 1
    await rowsSelect.click();
    await page.getByRole("option", { name: "25 rows" }).click();
    await expect(page.getByText(/1–25 of/i)).toBeVisible();

    // Refresh button
    await measureAction(telemetry, "Refresh inventory click", async () => {
      await page.getByRole("button", { name: "Refresh inventory" }).click();
      await expect(page.getByRole("button", { name: "Refresh inventory" })).toBeEnabled({ timeout: 15_000 });
    });

    await assertNoHorizontalOverflow(page, "Inventory list desktop 1440px");
    telemetry.assertClean("inventory list desktop");
  });

  test("03. Mobile viewport (390x844) Inventory cards, touch targets & desktop parity", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/add-inventory", { waitUntil: "domcontentloaded" });

    await expect(page.getByRole("table", { name: "Inventory items" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Refresh inventory" })).toBeVisible();

    const searchInput = page.getByLabel("Search inventory");
    await searchInput.fill("PW-INV-FRAC");

    const mobileCard = page.locator("article", { hasText: "PW-INV-FRAC" });
    await expect(mobileCard).toBeVisible();
    await expect(mobileCard).toContainText("12.375");

    // Check touch target height >= 44px on mobile Edit & Details
    const editBox = await mobileCard.getByRole("button", { name: /edit/i }).boundingBox();
    const detailsBox = await mobileCard.getByRole("button", { name: /details/i }).boundingBox();
    expect(editBox!.height).toBeGreaterThanOrEqual(44);
    expect(detailsBox!.height).toBeGreaterThanOrEqual(44);

    // Desktop vs Mobile zero-rate consistency check
    const cardText = await mobileCard.innerText();
    console.log("[UX-CHECK] Mobile card text for 0-rate item:\n", cardText);
    await expect(mobileCard).toContainText("Not set");

    await assertNoHorizontalOverflow(page, "Inventory list mobile 390px");
    telemetry.assertClean("inventory list mobile");
  });
});
