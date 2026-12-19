import { expect, test } from "@playwright/test";
import {
  attachTelemetry,
  gotoCsvImport,
  uploadCsvContent,
} from "./helpers";
import {
  cleanupDynamicCsvImportItems,
  seedCsvImportFixtures,
  verifyUserAndTenant,
} from "./seed-csv-import-data";

test.describe("03 - Review Table, Confirm, Commit, Results Hero & Supabase Verification", () => {
  test.beforeAll(async () => {
    await seedCsvImportFixtures();
  });

  test.afterAll(async () => {
    await cleanupDynamicCsvImportItems();
  });

  test("mixed CSV: review filters/search, stat tiles, negative-rate rejection, confirm, commit, results hero & DB checks", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const skuExplicit = `PW-CSV-E2E-${runTag}-EX`;
    const nameAutoSteel = `PW-CSV-E2E-${runTag} Steel Flange`;
    const nameZeroRate = `PW-CSV-E2E-${runTag} Blank Rate Item`;

    const mixedCsv = [
      "SKU,Item details,Rate",
      // Valid create with explicit SKU + comma-formatted rate
      `${skuExplicit},PW-CSV-E2E-${runTag} Explicit SKU Valve,"1,250.50"`,
      // Valid create with blank SKU (auto ITM-XXXX) + steel for HS auto-fill
      `,${nameAutoSteel},890`,
      // Valid create with blank rate -> defaults to 0
      `,${nameZeroRate},`,
      // Skip: existing SKU (case-insensitive match to PW-CSV-SEED-01)
      `pw-csv-seed-01,PW-CSV-E2E-${runTag} Should Skip SKU,999`,
      // Skip: existing Name with blank SKU (case-insensitive match to PW-CSV-SEED-02)
      `,pw-csv-seed copper gasket set,300`,
      // Skip: missing name
      `PW-CSV-E2E-${runTag}-NONAME,,100`,
      // Skip: reserved misc SKU
      `misc,PW-CSV-E2E-${runTag} Misc Row,50`,
      // Skip: invalid non-numeric rate
      `,PW-CSV-E2E-${runTag} Bad Rate,not-a-number`,
      // Skip: negative rate (must be caught at preview, not commit!)
      `,PW-CSV-E2E-${runTag} Negative Rate,-50`,
    ].join("\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "mixed-items.csv", mixedCsv);
    await page.getByRole("button", { name: "Continue" }).click();

    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Preview");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Review");

    // Verify stat tiles: 3 ready (3 new, 0 updates), 6 skipped
    await expect(page.getByText("Ready to import")).toBeVisible();
    await expect(page.getByText("3 new, 0 updates")).toBeVisible();

    const tablist = page.getByRole("tablist", { name: "Filter rows" });
    await expect(tablist.getByRole("tab", { name: /All/ })).toContainText("9");
    await expect(tablist.getByRole("tab", { name: /New/ })).toContainText("3");
    await expect(tablist.getByRole("tab", { name: /Updates/ })).toContainText("0");
    const fixTab = tablist.getByRole("tab", { name: /Needs a fix/ });
    await expect(fixTab).toContainText("6");
    // Default tab when skip > 0 is "Needs a fix"
    await expect(fixTab).toHaveAttribute("aria-selected", "true");

    // Verify all skip reasons are localized and clear
    await expect(page.getByText("Already in catalog").locator("visible=true")).toHaveCount(2);
    await expect(page.getByText("Name is required").locator("visible=true")).toBeVisible();
    await expect(page.getByText("Misc SKU is not allowed").locator("visible=true")).toBeVisible();
    await expect(page.getByText("Invalid sale rate").locator("visible=true")).toHaveCount(2);

    // Switch to New tab and verify auto-generated SKU display
    await tablist.getByRole("tab", { name: /New/ }).click();
    await expect(page.getByText(skuExplicit).locator("visible=true")).toBeVisible();
    await expect(page.getByText(nameAutoSteel).locator("visible=true")).toBeVisible();
    await expect(page.getByText("auto-generated").locator("visible=true")).toHaveCount(2);

    // Search filter
    const search = page.getByRole("searchbox", { name: "Search rows" });
    await search.fill(skuExplicit);
    await expect(page.getByText(skuExplicit).locator("visible=true")).toBeVisible();
    await expect(page.getByText(nameAutoSteel).locator("visible=true")).toHaveCount(0);
    await search.fill("NO-MATCH-XYZ");
    await expect(page.getByText("No rows match.").locator("visible=true")).toBeVisible();
    await search.fill("");

    // Step 4 Confirm
    await page.getByRole("button", { name: "Next" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Confirm");
    await expect(page.getByText("3 rows will be saved to your catalog. 6 skipped rows stay out.")).toBeVisible();

    // Back to Step 3 and forward to Step 4
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Review");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Confirm");

    // Commit Import -> Step 5 Results Hero
    await page.getByRole("button", { name: "Import" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });

    await expect(page.getByRole("heading", { name: /3 items are\s*in your catalog/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "View in Items" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Import another file" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Skipped rows" })).toBeVisible();
    await expect(page.getByText(/Row 9: Invalid sale rate/)).toBeVisible();

    // Verify Supabase DB state for Abdullah's tenant
    const { sb, user } = await verifyUserAndTenant();
    const { data: createdRows } = await sb
      .from("Item")
      .select("sku,name,saleRate,purchaseRate,taxRate,hsCode")
      .eq("tenantId", user.tenantId)
      .ilike("name", `PW-CSV-E2E-${runTag}%`);

    expect(createdRows).toHaveLength(3);
    const explicitRow = createdRows!.find((r) => r.sku === skuExplicit);
    const steelRow = createdRows!.find((r) => r.name === nameAutoSteel);
    const zeroRow = createdRows!.find((r) => r.name === nameZeroRate);

    expect(explicitRow).toMatchObject({ saleRate: 1250.5, purchaseRate: 1250.5, taxRate: 18 });
    expect(steelRow!.sku).toMatch(/^ITM-\d{4,}$/);
    expect(steelRow!.saleRate).toBe(890);
    expect(steelRow!.purchaseRate).toBe(890);
    expect(steelRow!.hsCode).not.toBe(""); // HS auto-filled for Steel
    expect(zeroRow!.sku).toMatch(/^ITM-\d{4,}$/);
    expect(zeroRow!.saleRate).toBe(0);

    // Ensure "Import another file" resets back to Step 01 Upload inside the wizard (NOT closing to picker card!)
    await page.getByRole("button", { name: "Import another file" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Upload");
    await expect(page.getByText("No file selected yet")).toBeVisible();

    telemetry.assertClean("mixed-csv-e2e");
  });

  test("clean CSV (0 skipped, 0 failed) still shows Step 05 Results Hero with View in Items & Import another file", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const cleanCsv = [
      "SKU,Item details,Rate",
      `PW-CSV-E2E-${runTag}-C1,PW-CSV-E2E-${runTag} Clean Item 1,150`,
      `,PW-CSV-E2E-${runTag} Clean Item 2,250`,
    ].join("\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "clean.csv", cleanCsv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();

    // Default tab when skip === 0 is "All"
    const tablist = page.getByRole("tablist", { name: "Filter rows" });
    await expect(tablist.getByRole("tab", { name: /All/ })).toHaveAttribute("aria-selected", "true");

    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Nothing is skipped.")).toBeVisible();

    await page.getByRole("button", { name: "Import" }).click();
    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });
    await expect(page.getByRole("heading", { name: /2 items are\s*in your catalog/i })).toBeVisible();
    await expect(page.getByText("No rows were skipped.")).toBeVisible();

    // Test "View in Items" navigation
    await page.getByRole("button", { name: "View in Items" }).click();
    await page.waitForURL("**/maintain/items", { timeout: 20_000 });

    telemetry.assertClean("clean-csv-results-hero");
  });

  test("supports reordered alias headers and legacy 10-column Maintain export layout", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);

    // 1. Alias headers reordered: Sale rate, Name, SKU
    const aliasCsv = [
      "Sale rate,Name,SKU",
      `"3,400",PW-CSV-E2E-${runTag} Alias Item,PW-CSV-E2E-${runTag}-AL`,
    ].join("\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "alias.csv", aliasCsv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(`PW-CSV-E2E-${runTag}-AL`)).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Import" }).click();
    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "Import another file" }).click();

    // 2. Legacy 10-column layout
    const legacyCsv = [
      "Name,SKU,Barcode,HS code,Unit,Tax %,Sale rate,Purchase rate,Reorder level,Location",
      `PW-CSV-E2E-${runTag} Legacy Item,PW-CSV-E2E-${runTag}-LG,12345,8481.8090,PCS,18,750,500,5,`,
    ].join("\n");

    await uploadCsvContent(page, "legacy.csv", legacyCsv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(`PW-CSV-E2E-${runTag}-LG`)).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Import" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });

    telemetry.assertClean("alias-and-legacy-csv");
  });
});
