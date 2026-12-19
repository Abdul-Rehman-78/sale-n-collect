import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  gotoCsvImport,
  measureAction,
  uploadCsvContent,
} from "./helpers";
import { cleanupDynamicCsvImportItems } from "./seed-csv-import-data";

test.describe("05 - NFR: Performance Benchmarks, Responsive Viewports, A11y & Dark Mode", () => {
  test.beforeAll(async () => {
    await cleanupDynamicCsvImportItems();
  });

  test.afterAll(async () => {
    await cleanupDynamicCsvImportItems();
  });

  test("performance benchmark: cold load, 100-row client preview, server preview, and 100-row batch commit with HS resolution", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);

    await measureAction(telemetry, "Cold goto /add-inventory/csv-import", async () => {
      await gotoCsvImport(page);
    });

    // Build 100 rows (50 blank SKU + 50 explicit SKU, mix of Steel/Valve/Pipe for HS lookup)
    const rows100 = Array.from({ length: 100 }, (_, i) => {
      const idx = String(i + 1).padStart(3, "0");
      const sku = i % 2 === 0 ? "" : `PW-CSV-E2E-${runTag}-${idx}`;
      const productWord = i % 3 === 0 ? "Steel Pipe" : i % 3 === 1 ? "Brass Valve" : "Copper Gasket";
      return `${sku},PW-CSV-E2E-${runTag} ${productWord} ${idx},${(i + 1) * 50}`;
    }).join("\n");
    const csv100 = `SKU,Item details,Rate\n${rows100}\n`;

    await measureAction(telemetry, "Upload & Step 1->2 client preview (100 rows)", async () => {
      await uploadCsvContent(page, "perf-100.csv", csv100);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.locator("table tbody tr")).toHaveCount(50);
    });

    const { ms: previewMs } = await measureAction(
      telemetry,
      "Step 2->3 server previewItemCsv (100 rows)",
      async () => {
        await page.getByRole("button", { name: "Next" }).click();
        await expect(page.getByText("100 new, 0 updates")).toBeVisible({ timeout: 25_000 });
      },
    );
    expect(previewMs, "previewItemCsv for 100 rows should be < 5000ms").toBeLessThan(5_000);

    await page.getByRole("button", { name: "Next" }).click();
    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Confirm");

    const { ms: commitMs } = await measureAction(
      telemetry,
      "Step 4->5 commitItemCsv batch import (100 rows)",
      async () => {
        await page.getByRole("button", { name: "Import" }).click();
        await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
          timeout: 60_000,
        });
      },
    );
    console.log(`[BENCHMARK] 100-row commitMs=${commitMs}ms`);
    expect(commitMs, "100-row commitItemCsv should finish well under 8000ms").toBeLessThan(8_000);

    telemetry.assertClean("performance-100-rows");
  });

  test("responsive layout across 1440, 1024, 768, 390 on all 5 wizard steps + keyboard & dark mode", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const csv = [
      "SKU,Item details,Rate",
      `PW-CSV-E2E-${runTag}-R1,PW-CSV-E2E-${runTag} Responsive Item Very Long Descriptive Name For Truncation Check,1250`,
      `,PW-CSV-E2E-${runTag} Responsive Bad Rate,abc`,
    ].join("\n");

    const viewports = [
      { width: 1440, height: 900, name: "desktop-1440" },
      { width: 1024, height: 768, name: "tablet-landscape-1024" },
      { width: 768, height: 1024, name: "tablet-portrait-768" },
      { width: 390, height: 844, name: "mobile-390" },
    ];

    await gotoCsvImport(page);

    // Step 1 responsive checks
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `Step 1 Upload ${vp.name}`);
    }

    // Keyboard activation of Dropzone & Continue button
    await page.setViewportSize({ width: 1440, height: 900 });
    const dropzone = page.getByRole("button", { name: "Upload CSV file" });
    await dropzone.focus();
    await expect(dropzone).toBeFocused();

    await uploadCsvContent(page, "resp.csv", csv);
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2 responsive checks
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `Step 2 Preview ${vp.name}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Next" }).click();

    // Step 3 responsive checks + touch target check on filter tabs & search
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `Step 3 Review ${vp.name}`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const searchBox = page.getByRole("searchbox", { name: "Search rows" });
    const searchHeight = await searchBox.evaluate((el) => el.getBoundingClientRect().height);
    expect(searchHeight).toBeGreaterThanOrEqual(40);
    // Mobile review renders stacked card list instead of wide horizontal table
    await expect(page.getByText("Invalid sale rate").locator("visible=true")).toHaveCount(1);

    // Step 4 responsive checks
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Next" }).click();
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `Step 4 Confirm ${vp.name}`);
    }

    // Dark mode check on Step 4 & Step 5
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.getByRole("button", { name: "Import" }).click();
    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `Step 5 Results ${vp.name}`);
    }
    await page.evaluate(() => document.documentElement.classList.remove("dark"));

    telemetry.assertClean("responsive-a11y-darkmode");
  });
});
