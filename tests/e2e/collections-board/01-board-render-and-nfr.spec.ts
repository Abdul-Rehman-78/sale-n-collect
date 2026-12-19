import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, attachTelemetry, cardByRef, gotoBoard, measureMs } from "./helpers";

test.describe("Collection Board — Render, Layout, Batching & NFR", () => {
  test("loads via sidebar, renders columns/cards without console/hydration/5xx errors, and meets load budget", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const collectionsToggle = page.getByRole("button", { name: /collections/i }).first();
    if ((await collectionsToggle.getAttribute("aria-expanded")) !== "true") {
      await collectionsToggle.click();
    }
    const boardLink = page.getByRole("link", { name: /collection board/i }).first();
    await expect(boardLink).toBeVisible({ timeout: 10_000 });
    const t0 = performance.now();
    await boardLink.click();
    await page.waitForURL("**/collections/board", { timeout: 25_000 });
    const boardRegion = page.getByRole("region", { name: "Collection board columns" });
    await expect(boardRegion).toBeVisible({ timeout: 25_000 });
    const navMs = Math.round(performance.now() - t0);
    console.log(`[TIMING] Sidebar navigation -> board visible: ${navMs}ms`);

    // Direct navigation cold/warm timing
    const { elapsedMs: directMs } = await gotoBoard(page);
    console.log(`[TIMING] Direct /collections/board load: ${directMs}ms`);

    // Verify all expected columns from company layout are rendered
    for (const status of ["pending", "invoiced", "sent", "in_process", "paid", "disputed", "attention"]) {
      await expect(page.locator(`[data-board-status="${status}"]`)).toBeVisible();
    }

    // Verify breadcrumb
    await expect(page.locator("header, nav, main").first()).toBeVisible();

    // Progressive batching: Pending column has >25 cards so "Load 25 more" should exist
    const pendingCol = page.locator('[data-board-status="pending"]');
    const initialCardCount = await pendingCol.locator("article").count();
    expect(initialCardCount).toBe(25);
    const loadMoreBtn = pendingCol.getByRole("button", { name: /Load \d+ more/i });
    await expect(loadMoreBtn).toBeVisible();
    const { ms: batchMs } = await measureMs("Load 25 more cards", async () => {
      await loadMoreBtn.click();
      await expect(pendingCol.locator("article")).toHaveCount(50);
    });
    expect(batchMs).toBeLessThan(1000);

    // Check Paid column partial payments tooltip clipping bug!
    const paidCol = page.locator('[data-board-status="paid"]');
    const paidTooltipTrigger = paidCol.locator('[tabindex="0"]').first();
    if (await paidTooltipTrigger.count()) {
      await paidTooltipTrigger.hover();
      const tooltip = paidCol.locator('[role="tooltip"]');
      if (await tooltip.count()) {
        const box = await tooltip.boundingBox();
        const colBox = await paidCol.boundingBox();
        console.log("[NFR CHECK] Paid tooltip box:", box, "vs Paid column box:", colBox);
        if (box && colBox) {
          // If tooltip top is above colBox.y and col has overflow-hidden, it's clipped!
          const overflowHidden = await paidCol.evaluate((el) => getComputedStyle(el).overflowY === "hidden" || getComputedStyle(el).overflow === "hidden");
          if (overflowHidden && box.y < colBox.y) {
            console.warn("[UX BUG DETECTED] Paid column tooltip renders above header and is clipped by section overflow-hidden!");
          }
          expect(box.y, "Paid column tooltip should not be clipped above column overflow-hidden bounds").toBeGreaterThanOrEqual(colBox.y);
        }
      }
    }

    // Long text & decimal amount edge case cards
    await page.getByLabel(/search collections/i).fill("PW-BOARD-LONG-1");
    const longCard = cardByRef(page, "PW-BOARD-LONG-1");
    await expect(longCard).toBeVisible();
    await expect(longCard).toContainText("12,346");
    const cardBox = await longCard.boundingBox();
    expect(cardBox!.width).toBeLessThanOrEqual(285);

    await page.getByLabel(/search collections/i).fill("");
    await assertNoHorizontalOverflow(page, "desktop 1440x900");
    telemetry.assertClean("desktop render");
  });

  test("responsive layout & touch targets on mobile (375x812) and tablet (768x1024)", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoBoard(page);
    await assertNoHorizontalOverflow(page, "mobile 375x812");

    // Check toolbar controls on mobile 375px do not clip or overlap
    const toolbar = page.locator("[data-board-toolbar]");
    const toolbarBox = await toolbar.boundingBox();
    expect(toolbarBox).toBeTruthy();
    const toolbarMetrics = await toolbar.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflows: el.scrollWidth > el.clientWidth + 2,
    }));
    console.log("[MOBILE TOOLBAR METRICS 375px]", toolbarMetrics);
    expect(toolbarMetrics.overflows, `Mobile toolbar overflows horizontally: ${JSON.stringify(toolbarMetrics)}`).toBe(false);

    // Check touch target height >= 44px on mobile buttons
    const filterBtn = page.getByRole("button", { name: /filters and board summary/i });
    const filterBox = await filterBtn.boundingBox();
    expect(filterBox!.height).toBeGreaterThanOrEqual(44);
    expect(filterBox!.width).toBeGreaterThanOrEqual(44);

    // Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page, "tablet 768x1024");

    telemetry.assertClean("mobile/tablet responsive");
  });

  test("dark mode contrast and visual sanity on Collection Board", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    // Toggle dark mode via sidebar theme toggle
    const themeToggle = page.getByRole("button", { name: /dark|light|theme/i }).first();
    await expect(themeToggle).toBeVisible();
    await themeToggle.click();
    await page.waitForTimeout(300);

    const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    expect(isDark).toBe(true);

    // Verify card text contrast & background are distinct in dark mode
    const colBg = await page.locator('[data-board-status="pending"]').evaluate((el) => getComputedStyle(el).backgroundColor);
    const bodyColor = await page.locator('[data-board-status="pending"] h2').evaluate((el) => getComputedStyle(el).color);
    expect(colBg).not.toBe(bodyColor);

    // Restore light mode
    await themeToggle.click();
    await page.waitForTimeout(200);
    telemetry.assertClean("dark mode");
  });
});
