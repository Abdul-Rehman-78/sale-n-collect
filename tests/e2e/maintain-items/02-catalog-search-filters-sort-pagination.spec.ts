import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoItemsPage } from "./helpers";

test.describe("02 - Catalog Search, Filters, Sorting & Pagination", () => {
  test("search by name, SKU, barcode, and HS code (case-insensitive + whitespace)", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const search = page.getByRole("searchbox", { name: "Search catalog" });
    const table = page.getByRole("table", { name: "Product catalog" });

    // Search by Name (mixed case + surrounding whitespace)
    await search.fill("  tracked stock bearing  ");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("PW-ITM-STK-01");

    // Search by SKU
    await search.fill("pw-itm-svc-01");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("PW-ITM-EDGE Engineering Consultation");

    // Search by Barcode
    await search.fill("PW-BC-881");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("PW-ITM-EDGE Tracked Stock Bearing");

    // Search by HS Code
    await search.fill("9983.1100");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("PW-ITM-EDGE Engineering Consultation");

    // Clear search restores full catalog
    await search.fill("");
    await expect(table.locator("tbody tr").first()).toBeVisible();

    telemetry.assertClean("search");
  });

  test("type segments, Filters popover (nested dropdowns, min/max rate, stock, details, location, tax %), and 0-result clear filters", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const table = page.getByRole("table", { name: "Product catalog" });
    const typeGroup = page.getByRole("radiogroup", { name: "Item type" });

    // Verify type counts add up: All === Products + Services
    const allBtn = typeGroup.getByRole("radio", { name: /All types/i });
    const prodBtn = typeGroup.getByRole("radio", { name: /Products/i });
    const svcBtn = typeGroup.getByRole("radio", { name: /Services/i });

    const allNum = Number((await allBtn.innerText()).match(/\d+/)?.[0] ?? 0);
    const prodNum = Number((await prodBtn.innerText()).match(/\d+/)?.[0] ?? 0);
    const svcNum = Number((await svcBtn.innerText()).match(/\d+/)?.[0] ?? 0);
    expect(allNum).toBe(prodNum + svcNum);
    expect(svcNum).toBeGreaterThanOrEqual(1);

    // Switch to Services
    await svcBtn.click();
    await expect(svcBtn).toHaveAttribute("aria-checked", "true");
    await expect(table).toContainText("PW-ITM-EDGE Engineering Consultation");
    await expect(table).not.toContainText("PW-ITM-EDGE Tracked Stock Bearing");
    await allBtn.click();

    // Open Filters popover
    const filtersBtn = page.getByRole("button", { name: "Filters" });
    await filtersBtn.click();
    const popover = page.getByRole("dialog").filter({ hasText: "Sale rate (PKR)" });
    await expect(popover).toBeVisible();

    // Stock: Tracked
    await popover.getByRole("radio", { name: "Tracked", exact: true }).click();
    await expect(filtersBtn).toContainText("1");
    await expect(table).toContainText("PW-ITM-EDGE Tracked Stock Bearing");

    // Nested ErpDropdown inside Popover: Location -> PW-LOC-SEED North Depot
    // Must NOT close the Filters popover when opening or selecting an option!
    await popover.getByLabel("Filter item location").click();
    const northOption = page.getByRole("option", { name: "PW-LOC-SEED North Depot" });
    await expect(northOption).toBeVisible();
    await northOption.click();
    await expect(popover).toBeVisible();
    await expect(filtersBtn).toContainText("2");

    // Nested ErpDropdown: Tax % -> 18%
    await popover.getByLabel("Filter item tax rate").click();
    await page.getByRole("option", { name: "18%" }).click();
    await expect(popover).toBeVisible();
    await expect(filtersBtn).toContainText("3");

    // Min/Max Sale rate filter
    await popover.getByLabel("Minimum sale rate").fill("10000");
    await popover.getByLabel("Maximum sale rate").fill("15000");
    await expect(filtersBtn).toContainText("4");
    await expect(table).toContainText("PW-ITM-EDGE Tracked Stock Bearing");

    // Details: Missing details -> 0 results when combined with Tracked + North Depot + 10000..15000
    await popover.getByLabel("Filter item details").click();
    await page.getByRole("option", { name: /Missing details/i }).click();
    await expect(popover).toBeVisible();
    await popover.getByRole("button", { name: "Done" }).click();

    // 0-result state MUST say "No matching results" with "Clear filters" button (NOT "Your catalog is empty")
    await expect(page.getByRole("heading", { name: "No matching results" })).toBeVisible();
    const clearBtn = page.getByRole("button", { name: "Clear filters" });
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();

    // After Clear filters, items are visible again and badge is gone
    await expect(table).toBeVisible();
    await expect(filtersBtn).not.toContainText(/\d/);

    // Edge case: lone "." in Minimum sale rate should not wipe out the catalog
    await filtersBtn.click();
    await popover.getByLabel("Minimum sale rate").fill(".");
    await popover.getByRole("button", { name: "Done" }).click();
    await expect(table).toBeVisible();

    // Edge case: Clear all inside popover
    await filtersBtn.click();
    await popover.getByRole("button", { name: "Clear all" }).click();
    await popover.getByRole("button", { name: "Done" }).click();
    await expect(filtersBtn).not.toContainText(/\d/);

    // Edge case: Services + Tracked yields 0 results -> must show "No matching results" + "Clear filters"
    await svcBtn.click();
    await filtersBtn.click();
    await popover.getByRole("radio", { name: "Tracked", exact: true }).click();
    await popover.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("heading", { name: "No matching results" })).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(allBtn).toHaveAttribute("aria-checked", "true");
    await expect(filtersBtn).not.toContainText(/\d/);
    await expect(table).toBeVisible();

    telemetry.assertClean("filters");
  });

  test("column sorting and pagination (15/25/50/100 rows)", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoItemsPage(page, "", telemetry);

    const table = page.getByRole("table", { name: "Product catalog" });

    // Default sort is Product ascending
    await expect(table.locator("th", { hasText: "Product" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    // Toggle Product sort to descending
    await table.getByRole("button", { name: "Product" }).click();
    await expect(table.locator("th", { hasText: "Product" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    // Sort by Sale rate ascending then descending
    await table.getByRole("button", { name: "Sale rate" }).click();
    await expect(table.locator("th", { hasText: "Sale rate" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await table.getByRole("button", { name: "Sale rate" }).click();
    await expect(table.locator("th", { hasText: "Sale rate" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    // First row sale rate should be >= second row sale rate
    const firstSale = Number(
      (await table.locator("tbody tr").nth(0).locator("td").nth(5).innerText()).replace(/,/g, ""),
    );
    const secondSale = Number(
      (await table.locator("tbody tr").nth(1).locator("td").nth(5).innerText()).replace(/,/g, ""),
    );
    expect(firstSale).toBeGreaterThanOrEqual(secondSale);

    // Pagination: change rows per page to 15
    await page.getByLabel("Rows per page").first().click();
    await page.getByRole("option", { name: "15 rows" }).click();
    await expect(table.locator("tbody tr")).toHaveCount(15);
    await expect(page.getByText(/Showing 1.*15 of/i)).toBeVisible();

    // Click page 2
    const pagination = page.getByRole("navigation", { name: /pagination/i });
    await pagination.getByRole("button", { name: "2", exact: true }).click();
    await expect(page.getByText(/Showing 16.*30 of/i)).toBeVisible();

    // Change rows per page to 100
    await page.getByLabel("Rows per page").first().click();
    await page.getByRole("option", { name: "100 rows" }).click();
    const rowCount = await table.locator("tbody tr").count();
    expect(rowCount).toBeGreaterThan(25);

    telemetry.assertClean("sort-pagination");
  });
});
