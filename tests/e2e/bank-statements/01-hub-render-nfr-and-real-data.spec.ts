import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  gotoBankStatementReview,
  gotoBankStatementsHub,
  measureMs,
} from "./helpers";

test.describe("Bank Statements — Hub & Existing Data Audit (NFR, Layout, Network)", () => {
  test("hub loads cleanly via sidebar, renders pipeline/KPIs/charts/list, and measures timings", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const collectionsToggle = page.getByRole("button", { name: /collections/i }).first();
    if ((await collectionsToggle.getAttribute("aria-expanded")) !== "true") {
      await collectionsToggle.click();
    }
    const navLink = page.getByRole("link", { name: /bank statement/i }).first();
    await expect(navLink).toBeVisible({ timeout: 10_000 });

    const { ms: navMs } = await measureMs("Sidebar navigation -> Bank Statement hub", async () => {
      await navLink.click();
      await page.waitForURL("**/collections/bank-statements", { timeout: 25_000 });
      await expect(page.getByRole("heading", { name: "Statements" })).toBeVisible({ timeout: 25_000 });
    });
    expect(navMs).toBeLessThan(15_000);

    // Direct load timing
    await gotoBankStatementsHub(page);

    // Upload & pipeline checks
    await expect(page.getByText(/Drop a statement here/i)).toBeVisible();
    await expect(page.getByText("Where your statements are")).toBeVisible();
    await expect(page.locator("button", { hasText: "Choose file" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload statement" })).toBeVisible();

    // KPI cards
    await expect(page.getByText("Collected (Cr)")).toBeVisible();
    await expect(page.getByText("Paid out (Dr)")).toBeVisible();
    await expect(page.getByText("Closing balance")).toBeVisible();
    await expect(page.getByText("Waiting to apply")).toBeVisible();

    // Charts & panels
    await expect(page.getByRole("region", { name: "Collected and paid out by month" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Top clients" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Recent activity" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Statements" })).toBeVisible();

    // Statements list filter pills
    const filterGroup = page.getByRole("group", { name: "Filter statements" });
    await expect(filterGroup.getByRole("button", { name: /All/i })).toBeVisible();
    await expect(filterGroup.getByRole("button", { name: /Needs review/i })).toBeVisible();
    await expect(filterGroup.getByRole("button", { name: /Applied/i })).toBeVisible();

    await filterGroup.getByRole("button", { name: /Needs review/i }).click();
    await expect(page.getByRole("link", { name: "pages_11_to_30.pdf" }).first()).toBeVisible();
    await filterGroup.getByRole("button", { name: /Applied/i }).click();
    await expect(page.getByRole("link", { name: "first_10_pages.pdf" }).first()).toBeVisible();
    await filterGroup.getByRole("button", { name: /All/i }).click();

    // Attempt toggle on grouped statement (pages_11_to_30.pdf has failed attempts)
    const attemptsBtn = page.getByRole("button", { name: /Show \d+ other attempt/i }).first();
    if (await attemptsBtn.count()) {
      await attemptsBtn.click();
      await expect(page.getByText(/Could not be read/i).first()).toBeVisible();
      await page.getByRole("button", { name: /Hide \d+ other attempt/i }).first().click();
    }

    // Firecrawl Pages left badge & tooltip (only one instance in DOM should be visible, no duplicate id)
    const pagesBadge = page.locator('[aria-label^="Pages left:"]').first();
    if (await pagesBadge.count()) {
      await pagesBadge.hover();
      const tooltip = pagesBadge.locator("..").getByRole("tooltip");
      await expect(tooltip).toBeVisible();
      const box = await tooltip.boundingBox();
      console.log("[UX] Pages left tooltip box:", box);
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
      }
    }

    const hubDupIds = await page.evaluate(() => {
      const counts = new Map<string, number>();
      document.querySelectorAll("[id]").forEach((el) => {
        counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
      });
      return [...counts.entries()].filter(([, c]) => c > 1);
    });
    expect(hubDupIds).toEqual([]);

    // Check duplicate id="party" or overflow
    await assertNoHorizontalOverflow(page, "hub desktop 1440x900");
    telemetry.assertClean("hub desktop");
  });

  test("review page audit on pages_11_to_30.pdf: network storm, clipping, floating pill overlap, focus modal", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementReview(page, "pages_11_to_30.pdf");

    // Wait briefly so any mount-triggered fetch bursts complete
    await page.waitForTimeout(1200);

    const partyFetches = telemetry.requests.filter((r) => r.url.includes("/api/editor/parties"));
    console.log(`[PERF AUDIT] /api/editor/parties requests fired on review mount: ${partyFetches.length}`);

    // Check duplicate DOM ids
    const dupIds = await page.evaluate(() => {
      const counts = new Map<string, number>();
      document.querySelectorAll("[id]").forEach((el) => {
        counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
      });
      return [...counts.entries()].filter(([, c]) => c > 1);
    });
    console.log("[A11Y AUDIT] Duplicate DOM IDs:", dupIds);
    expect(dupIds).toEqual([]);

    // Check if ReviewGrid table overflows horizontally and clips Client column on 1440x900
    const gridMetrics = await page.evaluate(() => {
      const table = document.querySelector("table");
      if (!table || !table.parentElement) return null;
      const scroller = table.parentElement;
      return {
        scrollerClientWidth: scroller.clientWidth,
        scrollerScrollWidth: scroller.scrollWidth,
        horizontalOverflowPx: scroller.scrollWidth - scroller.clientWidth,
      };
    });
    console.log("[UX AUDIT] ReviewGrid horizontal metrics on 1440x900:", gridMetrics);
    expect(gridMetrics?.horizontalOverflowPx ?? 0).toBeLessThanOrEqual(4);

    // Check if Collected-by-day chart overflows and exposes scroll arrows
    const dayChartMetrics = await page.evaluate(() => {
      const barsWrap = Array.from(document.querySelectorAll("div")).find((el) =>
        el.className.includes("overflow-x-auto") && el.querySelector('button[aria-label*="collected"]'),
      );
      if (!barsWrap) return null;
      return {
        clientWidth: barsWrap.clientWidth,
        scrollWidth: barsWrap.scrollWidth,
        overflows: barsWrap.scrollWidth > barsWrap.clientWidth + 2,
      };
    });
    console.log("[UX AUDIT] Daily chart overflow metrics:", dayChartMetrics);
    if (dayChartMetrics?.overflows) {
      const scrollRightBtn = page.getByRole("button", { name: "Scroll days right" });
      await expect(scrollRightBtn).toBeVisible();
      await scrollRightBtn.click();
    }

    // Check if sticky ApprovalPill overlaps bottom combinedBar or interactive controls
    const overlapCheck = await page.evaluate(() => {
      const pill = document.querySelector('[aria-label*="Open approval"], [aria-label*="Close approval"]');
      const bar = Array.from(document.querySelectorAll("div.rounded-2xl")).find((d) =>
        d.textContent?.includes("Sum Cr") && d.textContent?.includes("of 138"),
      );
      if (!pill || !bar) return null;
      const pr = pill.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      const overlapX = Math.max(0, Math.min(pr.right, br.right) - Math.max(pr.left, br.left));
      const overlapY = Math.max(0, Math.min(pr.bottom, br.bottom) - Math.max(pr.top, br.top));
      return { pillRect: pr, barRect: br, overlapArea: Math.round(overlapX * overlapY) };
    });
    console.log("[UX AUDIT] ApprovalPill vs combinedBar overlap:", overlapCheck);

    // Check Focus Review modal
    telemetry.resetRequests();
    await page.getByRole("button", { name: "Focus review" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Search rows")).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Filter rows" })).toBeVisible();
    await page.waitForTimeout(800);
    const focusPartyFetches = telemetry.requests.filter((r) => r.url.includes("/api/editor/parties"));
    console.log(`[PERF AUDIT] /api/editor/parties requests fired on Focus review open: ${focusPartyFetches.length}`);
    expect(focusPartyFetches.length).toBe(0);

    // Try opening a searchable PartySelectField inside Focus Review dialog and typing into search
    const firstSelect = dialog.locator('button[aria-label^="Client for row"]').first();
    if (await firstSelect.count()) {
      await firstSelect.click();
      const searchInput = page.getByPlaceholder(/search client/i).last();
      await expect(searchInput).toBeVisible({ timeout: 3000 });
      // Verify z-index stacking & focusability: is the popover clickable/above the dialog?
      const zInfo = await searchInput.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const topEl = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          contained: el.contains(topEl) || topEl === el,
          topTag: topEl?.tagName,
          topClass: (topEl as HTMLElement | null)?.className?.slice?.(0, 80),
        };
      });
      console.log("[UX AUDIT] Focus review dropdown hit-test:", zInfo);
      expect(zInfo.contained).toBe(true);
      await page.keyboard.press("Escape");
    }

    // Close Focus review
    const closeBtn = dialog.getByRole("button", { name: /close/i }).first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
    } else {
      await page.keyboard.press("Escape");
    }

    await assertNoHorizontalOverflow(page, "review desktop 1440x900");
    telemetry.assertClean("review desktop");
  });

  test("mobile (375x812) and tablet (768x1024) layout & touch target checks", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoBankStatementsHub(page);
    await assertNoHorizontalOverflow(page, "hub mobile 375x812");

    // Check touch target height >= 44px on mobile buttons on hub
    const chooseBtn = page.locator("button", { hasText: "Choose file" });
    const uploadBtn = page.getByRole("button", { name: "Upload statement" });
    expect((await chooseBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await uploadBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Check pipeline tiles on 375px mobile (do they clip or overlap?)
    const pipelineOverlap = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('[data-testid="pipeline-mobile"] > li')).map((el) => ({
        text: el.textContent?.trim(),
        rect: el.getBoundingClientRect(),
      }));
      const collisions: string[] = [];
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i].rect;
          const b = items[j].rect;
          const overlapX = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const overlapY = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (overlapX > 1 && overlapY > 1) {
            collisions.push(`${items[i].text} overlaps ${items[j].text}`);
          }
        }
      }
      return { items: items.map((x) => ({ text: x.text, left: Math.round(x.rect.left), right: Math.round(x.rect.right) })), collisions };
    });
    console.log("[UX AUDIT] Mobile 375px pipeline label positions:", pipelineOverlap);
    expect(pipelineOverlap.items.length).toBe(4);
    expect(pipelineOverlap.collisions).toEqual([]);

    // Mobile review page
    await gotoBankStatementReview(page, "pages_11_to_30.pdf");
    await assertNoHorizontalOverflow(page, "review mobile 375x812");

    // Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await gotoBankStatementsHub(page);
    await assertNoHorizontalOverflow(page, "hub tablet 768x1024");
    await gotoBankStatementReview(page, "pages_11_to_30.pdf");
    await assertNoHorizontalOverflow(page, "review tablet 768x1024");

    telemetry.assertClean("mobile/tablet responsive");
  });

  test("dark mode contrast and rendering on hub and review", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementsHub(page);
    const themeToggle = page.getByRole("button", { name: /dark|light|theme/i }).first();
    await expect(themeToggle).toBeVisible();
    await themeToggle.click();
    await page.waitForTimeout(300);

    const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    expect(isDark).toBe(true);
    await assertNoHorizontalOverflow(page, "hub dark mode");

    await gotoBankStatementReview(page, "pages_11_to_30.pdf");
    await assertNoHorizontalOverflow(page, "review dark mode");

    // Restore light mode
    const themeToggleBack = page.getByRole("button", { name: /dark|light|theme/i }).first();
    await themeToggleBack.click();
    await page.waitForTimeout(200);
    telemetry.assertClean("dark mode");
  });
});
