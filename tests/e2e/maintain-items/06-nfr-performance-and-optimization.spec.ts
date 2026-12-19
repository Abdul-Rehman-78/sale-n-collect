import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoItemsPage, measureAction } from "./helpers";

test.describe("06 - Non-Functional Performance, Network Fan-Out & Optimization Benchmarks", () => {
  test("measure cold/warm load, search/filter latency, HS lookup debounce, and server action roundtrips", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // 1. Cold load
    await gotoItemsPage(page, "", telemetry);

    // 2. Warm reload
    await measureAction(telemetry, "Warm reload /maintain/items", async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByRole("table", { name: "Product catalog" })).toBeVisible();
    });

    // 3. Client search + filter responsiveness
    const search = page.getByRole("searchbox", { name: "Search catalog" });
    await measureAction(telemetry, "Search filter to PW-ITM-EDGE", async () => {
      await search.fill("PW-ITM-EDGE");
      await expect(page.getByRole("table", { name: "Product catalog" }).locator("tbody tr")).toHaveCount(6);
    });
    await search.fill("");

    // 4. HS lookup on typing inside Add item (verify debounce does not spam POSTs)
    let hsPostCount = 0;
    const onReq = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST") hsPostCount += 1;
    };
    page.on("request", onReq);
    await page.getByRole("button", { name: /Add item/i }).click();
    const panel = page.locator("[data-items-panel]");
    const nameInput = panel.getByLabel("Item name");
    const runTag = Date.now().toString().slice(-6);
    const perfItemName = `PW-ITM-Perf-Cable-${runTag}`;
    await measureAction(telemetry, "Type item name + HS auto-fill", async () => {
      await nameInput.pressSequentially(perfItemName, { delay: 15 });
      await expect(panel.getByLabel("HS code")).toHaveValue(/^\d{4}\.\d{4}$/, {
        timeout: 15_000,
      });
    });
    page.off("request", onReq);
    console.log(`[PERF] POSTs during sequential typing + HS auto-fill: ${hsPostCount}`);
    expect(hsPostCount).toBeLessThanOrEqual(3);

    // 5. Save item roundtrip
    await measureAction(telemetry, "saveCatalogItem roundtrip", async () => {
      await panel.getByRole("button", { name: "Add item" }).click();
      await expect(page.getByText("Item added.")).toBeVisible({ timeout: 20_000 });
    });

    // 6. Bulk tax update roundtrip (preview + apply on 1 item)
    await search.fill(perfItemName);
    const table = page.getByRole("table", { name: "Product catalog" });
    await table.getByLabel(`Select ${perfItemName}`).click();
    await page
      .getByRole("toolbar", { name: "Actions for selected items" })
      .getByRole("button", { name: "Update tax" })
      .click();
    await panel.getByLabel("New tax percentage").fill("15");
    await measureAction(telemetry, "previewBulkTaxUpdate roundtrip", async () => {
      await panel.getByRole("button", { name: "Preview update" }).click();
      await expect(panel.getByText("Ready to apply")).toBeVisible({ timeout: 15_000 });
    });
    await measureAction(telemetry, "applyBulkTaxUpdate roundtrip", async () => {
      await panel.getByRole("button", { name: "Apply tax update" }).click();
      await expect(page.getByText(/Tax updated on 1 item/i)).toBeVisible({ timeout: 20_000 });
    });

    // 7. Delete item roundtrip & fan-out check
    let deletePostCount = 0;
    const onDelReq = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST") deletePostCount += 1;
    };
    page.on("request", onDelReq);
    await page
      .getByRole("toolbar", { name: "Actions for selected items" })
      .getByRole("button", { name: "Delete" })
      .click();
    await measureAction(telemetry, "deleteItems roundtrip", async () => {
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await expect(page.getByText("1 deleted")).toBeVisible({ timeout: 20_000 });
    });
    page.off("request", onDelReq);
    console.log(`[PERF] deleteItems POST count: ${deletePostCount}`);
    expect(deletePostCount).toBeLessThanOrEqual(3);

    console.log("[PERF SUMMARY]", JSON.stringify(telemetry.timings));
    telemetry.assertClean("nfr-performance");
  });
});
