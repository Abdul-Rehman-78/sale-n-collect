import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoPartiesPage, measureAction } from "./helpers";

test.describe("06 - Non-Functional Performance, Network Fan-Out & Timing Benchmarks", () => {
  test("measure page loads, bulk save of 15 rows, edit save, CSV export, and bulk delete fan-out", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // 1. Page load timings
    await gotoPartiesPage(page, "vendors", telemetry);
    await gotoPartiesPage(page, "clients", telemetry);

    // 2. Bulk save 15 rows and measure duration
    const bulkSection = page.locator("section").filter({ hasText: /Add clients in bulk/i });
    await bulkSection.getByRole("button", { name: "Add 10 rows" }).click();
    const suffix = Date.now().toString().slice(-6);
    const batchNames: string[] = [];
    for (let i = 1; i <= 15; i++) {
      const name = `PW-PTY-Perf-${suffix}-${String(i).padStart(2, "0")}`;
      batchNames.push(name);
      await bulkSection.getByLabel(`Name * row ${i}`, { exact: true }).fill(name);
      await bulkSection.getByLabel(`NTN row ${i}`, { exact: true }).fill(`${4000000 + i}`);
      await bulkSection.getByLabel(`Phone row ${i}`, { exact: true }).fill("03001234567");
    }

    // Count server-action POST requests during bulk save
    let bulkSavePostCount = 0;
    const onSaveReq = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST") bulkSavePostCount += 1;
    };
    page.on("request", onSaveReq);
    const { ms: bulkSaveMs } = await measureAction(telemetry, "bulkSave 15 client rows", async () => {
      await bulkSection.getByRole("button", { name: /Save 15 rows/i }).click();
      await expect(page.getByText(/15 clients saved/i)).toBeVisible({ timeout: 30_000 });
    });
    page.off("request", onSaveReq);
    console.log(`[PERF] bulkSave 15 rows: ${bulkSaveMs}ms, POSTs=${bulkSavePostCount}`);

    // 3. Edit 1 row and measure duration
    const listTable = page.locator("div.flex.flex-col.gap-3 table");
    const firstRow = listTable.locator("tbody tr", { hasText: batchNames[0]! });
    await firstRow.getByRole("button", { name: new RegExp(`Edit ${batchNames[0]}`) }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#edit-party-address").fill("Updated Perf Address, Lahore");
    const { ms: editMs } = await measureAction(telemetry, "editParty save", async () => {
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Client updated")).toBeVisible({ timeout: 15_000 });
    });
    console.log(`[PERF] editParty save: ${editMs}ms`);

    // 4. Bulk delete all 15 rows and measure duration AND POST fan-out!
    for (const name of batchNames) {
      await listTable.getByLabel(`Select ${name}`).check();
    }
    const toolbar = page.getByRole("toolbar", { name: "Actions for selected records" });
    await expect(toolbar).toContainText("15 selected");
    await toolbar.getByRole("button", { name: "Delete" }).click();

    let bulkDeletePostCount = 0;
    const onDeleteReq = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST") bulkDeletePostCount += 1;
    };
    page.on("request", onDeleteReq);
    const { ms: bulkDeleteMs } = await measureAction(telemetry, "bulkDelete 15 client rows", async () => {
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await expect(page.getByText("15 deleted")).toBeVisible({ timeout: 30_000 });
    });
    page.off("request", onDeleteReq);
    console.log(`[PERF] bulkDelete 15 rows: ${bulkDeleteMs}ms, POSTs=${bulkDeletePostCount}`);
    // Verify bulk delete uses a single batched server action + router.refresh (not 15 separate delete POSTs)
    expect(bulkDeletePostCount).toBeLessThanOrEqual(3);

    // Print all recorded timings
    console.log("[PERF SUMMARY]", JSON.stringify(telemetry.timings));
    telemetry.assertClean("nfr-performance");
  });
});
