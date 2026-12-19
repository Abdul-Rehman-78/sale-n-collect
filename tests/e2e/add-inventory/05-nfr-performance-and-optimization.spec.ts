import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, measureAction } from "./helpers";

async function pasteIntoLocator(
  locator: import("@playwright/test").Locator,
  text: string,
) {
  await locator.focus();
  await locator.evaluate((el, clipText) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", clipText);
    const evt = new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    });
    el.dispatchEvent(evt);
  }, text);
}

test.describe("NFR, Performance & Optimization benchmarks", () => {
  test("01. Page load, filter latency, paste HS storm & bulk save timing", async ({ page }) => {
    const telemetry = attachTelemetry(page);

    // 1. Measure /add-inventory initial load
    await measureAction(telemetry, "Cold goto /add-inventory", async () => {
      await page.goto("/add-inventory", { waitUntil: "load" });
      await expect(page.getByLabel("Inventory summary")).toBeVisible();
    });

    // 2. Measure client search + filter responsiveness
    const search = page.getByLabel("Search inventory");
    await measureAction(telemetry, "Search filter to PW-INV-", async () => {
      await search.fill("PW-INV-");
      await expect(page.getByText(/matching/i)).toBeVisible();
    });
    await search.fill("");

    // 3. Measure responsive viewports (no horizontal overflow)
    for (const vp of [
      { width: 1440, height: 900, name: "1440x900" },
      { width: 1024, height: 768, name: "1024x768" },
      { width: 768, height: 1024, name: "768x1024" },
      { width: 390, height: 844, name: "390x844" },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `Inventory view ${vp.name}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // 4. Measure pasting 20 rows into Add inventory (watch server POST request storm!)
    await page.getByRole("tab", { name: "Add inventory" }).click();
    const desktopGrid = page.locator(".add-inventory-workspace table");

    let postCountDuringPaste = 0;
    const onReq = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST" && req.url().includes("/add-inventory")) {
        postCountDuringPaste += 1;
      }
    };
    page.on("request", onReq);

    const runTag = Date.now().toString().slice(-6);
    const items20 = Array.from({ length: 20 }, (_, i) =>
      `PW-E2E-ADD-${runTag}-Perf-${String(i + 1).padStart(2, "0")}\t${(i + 1) * 100}\t${i + 1}`,
    ).join("\n");

    const r1Name = desktopGrid.locator("tbody tr").nth(0).locator('[data-add-inv-col="name"]');
    await measureAction(telemetry, "Paste 20 rows & settle HS auto-fill", async () => {
      await pasteIntoLocator(r1Name, items20);
      await expect(page.getByText("20 items ready · paste from Excel")).toBeVisible();
      // Wait for all hs-loading spinners to clear
      await expect(desktopGrid.locator('[data-slot="spinner"]')).toHaveCount(0, { timeout: 25_000 });
      await page.waitForTimeout(600);
    });
    page.off("request", onReq);
    console.log(`[PERF] POST requests fired during 20-row paste: ${postCountDuringPaste}`);
    expect(postCountDuringPaste).toBeLessThanOrEqual(2);

    // 5. Measure bulkAddInventoryItems for 20 items
    const { ms: bulkSaveMs } = await measureAction(telemetry, "Bulk save 20 items to catalog", async () => {
      await page.getByRole("button", { name: /save to catalog/i }).click();
      await expect(desktopGrid.locator("tbody tr").nth(19)).toContainText(/Saved as ITM-/i, {
        timeout: 45_000,
      });
    });
    expect(bulkSaveMs).toBeLessThan(15_000);

    telemetry.assertClean("NFR and performance");
  });
});
