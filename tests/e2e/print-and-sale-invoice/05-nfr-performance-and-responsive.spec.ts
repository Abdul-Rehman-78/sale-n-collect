import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  measureAction,
  waitForSaleInvoiceLookupsReady,
} from "./helpers";

test.describe("05 NFR — Performance Timings, Responsive Viewports, Dark Mode & Network Efficiency", () => {
  test("Measure action timings, redundant network calls, mobile/tablet/desktop overflow & dark mode on Print Formats and Sale Invoice New", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const networkCounts = { partiesApi: 0, postActions: 0 };

    page.on("request", (req) => {
      if (req.url().includes("/api/editor/parties")) networkCounts.partiesApi += 1;
      if (req.method() === "POST") networkCounts.postActions += 1;
    });

    // 1. /maintain/print-formats load & interactive timing + responsive viewports
    const { ms: printFormatsLoadMs } = await measureAction(telemetry, "NFR /maintain/print-formats load", async () => {
      await page.goto("/maintain/print-formats", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: /sales invoice/i }).first()).toBeVisible({
        timeout: 20_000,
      });
    });
    await dismissCookieBannerIfPresent(page);

    for (const vp of [
      { name: "desktop-1440", width: 1440, height: 900 },
      { name: "tablet-768", width: 768, height: 1024 },
      { name: "mobile-390", width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      await assertNoHorizontalOverflow(page, `Print Formats Standard (${vp.name})`);

      await page.getByRole("tab", { name: /electricity backup generation bill/i }).click();
      await page.waitForTimeout(200);
      await assertNoHorizontalOverflow(page, `Print Formats Utility Bill (${vp.name})`);

      await page.getByRole("tab", { name: /standard fbr tax invoice/i }).click();
      await page.waitForTimeout(150);
    }

    // Restore desktop viewport
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. /docs/sale_invoice/new load & lookups timing + network call count
    networkCounts.partiesApi = 0;
    networkCounts.postActions = 0;
    const { ms: newInvoiceLoadMs } = await measureAction(telemetry, "NFR /docs/sale_invoice/new initial load", async () => {
      await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/invoice details/i).first()).toBeVisible({ timeout: 20_000 });
    });

    const { ms: lookupsMs } = await measureAction(telemetry, "NFR /docs/sale_invoice/new lookups ready", async () => {
      await waitForSaleInvoiceLookupsReady(page);
    });

    console.log(
      `[NFR NETWORK] On /docs/sale_invoice/new mount: /api/editor/parties=${networkCounts.partiesApi}, POSTs=${networkCounts.postActions}`,
    );

    // 3. Measure typing responsiveness on Utility Bill preview & form
    await page.getByRole("radio", { name: /electricity backup generation bill/i }).click();
    const { ms: readingUpdateMs } = await measureAction(telemetry, "NFR utility bill reading -> summary recalc", async () => {
      await page.locator("#tpl-meter-previousReading").fill("1000");
      await page.locator("#tpl-meter-currentReading").fill("1500");
      await expect(page.locator(".invoice-bill-summary")).toContainText("28,985");
    });

    // 4. Responsive viewports on /docs/sale_invoice/new (both modes)
    for (const vp of [
      { name: "desktop-1440", width: 1440, height: 900 },
      { name: "tablet-768", width: 768, height: 1024 },
      { name: "mobile-390", width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      await assertNoHorizontalOverflow(page, `Sale Invoice Utility Bill (${vp.name})`);

      await page.getByRole("radio", { name: /standard fbr tax invoice/i }).click();
      await page.waitForTimeout(200);
      await assertNoHorizontalOverflow(page, `Sale Invoice Standard (${vp.name})`);

      await page.getByRole("radio", { name: /electricity backup generation bill/i }).click();
      await page.waitForTimeout(150);
    }

    // 5. Mobile touch target check (buttons & inputs on 390px should be >= 40px height)
    await page.setViewportSize({ width: 390, height: 844 });
    const tinyControls = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll<HTMLElement>(".sale-invoice-workspace button, .sale-invoice-workspace input"),
      );
      return els
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && style.visibility !== "hidden" && r.height < 36;
        })
        .map((el) => ({
          tag: el.tagName,
          text: el.innerText || el.getAttribute("aria-label") || el.id,
          height: Math.round(el.getBoundingClientRect().height),
        }));
    });
    console.log(`[NFR MOBILE TOUCH TARGETS <36px]:`, JSON.stringify(tinyControls));

    // 6. Dark mode toggle on /maintain/print-formats & /docs/sale_invoice/new
    await page.setViewportSize({ width: 1440, height: 900 });
    const darkBtn = page.getByRole("button", { name: /switch to dark mode/i }).first();
    if (await darkBtn.isVisible().catch(() => false)) {
      await darkBtn.click();
      await expect(page.locator("html")).toHaveClass(/dark/);
      await page.goto("/maintain/print-formats", { waitUntil: "domcontentloaded" });
      await expect(page.locator("[data-invoice-print]").filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
      // Ensure print preview page stays white in dark mode
      const previewBg = await page.locator("[data-invoice-print]").filter({ visible: true }).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(previewBg).toBe("rgb(255, 255, 255)");
      const lightBtn = page.getByRole("button", { name: /switch to light mode/i }).first();
      await lightBtn.click();
      await expect(page.locator("html")).not.toHaveClass(/dark/);
    }

    console.log(
      `[NFR SUMMARY] printFormatsLoad=${printFormatsLoadMs}ms, newInvoiceLoad=${newInvoiceLoadMs}ms, lookupsReady=${lookupsMs}ms, readingRecalc=${readingUpdateMs}ms`,
    );

    // Performance assertions (reasonable local budgets)
    expect(printFormatsLoadMs).toBeLessThan(8_000);
    expect(newInvoiceLoadMs).toBeLessThan(8_000);
    expect(lookupsMs).toBeLessThan(10_000);
    expect(readingUpdateMs).toBeLessThan(1_000);

    telemetry.assertClean("NFR Performance & Responsive");
  });
});
