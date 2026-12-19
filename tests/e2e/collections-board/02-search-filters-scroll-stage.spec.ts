import { expect, test } from "@playwright/test";
import { attachTelemetry, cardByRef, gotoBoard, measureMs } from "./helpers";

test.describe("Collection Board — Search, Filters, Summary, Stage Jump & Scroll", () => {
  test("search by name, ref, email, phone preserves input focus & measures keystroke lag", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    const search = page.getByLabel(/search collections/i);
    await search.click();

    // Measure typing latency and check if columns unmount on every keystroke!
    const { ms: typeMs } = await measureMs("Search keystrokes 'PW-BOARD-PEND-1'", async () => {
      await search.pressSequentially("PW-BOARD-PEND-1", { delay: 10 });
    });
    console.log(`[TIMING] Search typing total: ${typeMs}ms`);
    await expect(search).toBeFocused();
    await expect(cardByRef(page, "PW-BOARD-PEND-1")).toBeVisible();

    // Verify filtered badge format "1 / N"
    const pendingBadge = page.locator('[data-board-status="pending"] header span[aria-label*="matching of"]');
    await expect(pendingBadge).toContainText(/\d+ \/ \d+/);

    // Empty column shows "No matching receivables" + "Clear filters"
    const sentCol = page.locator('[data-board-status="sent"]');
    await expect(sentCol).toContainText("No matching receivables");
    await expect(sentCol.getByRole("button", { name: "Clear filters" })).toBeVisible();

    // Search by email
    await search.fill("alpha@pw-board.example");
    await expect(cardByRef(page, "PW-BOARD-PEND-1")).toBeVisible();

    // Search by phone digits only (without +92)
    await search.fill("3001112233");
    await expect(cardByRef(page, "PW-BOARD-PEND-1")).toBeVisible();

    // Verify column scroll position preservation when typing (detect remount bug!)
    await search.fill("");
    const pendingBody = page.locator('[data-board-status="pending"] [data-board-column-body]');
    await pendingBody.evaluate((el) => { el.scrollTop = 300; });
    const scrollBefore = await pendingBody.evaluate((el) => el.scrollTop);
    expect(scrollBefore).toBeGreaterThan(100);

    await search.fill("a");
    const scrollAfter = await pendingBody.evaluate((el) => el.scrollTop);
    console.log(`[UX CHECK] Column scrollTop before filter: ${scrollBefore}, after typing 'a': ${scrollAfter}`);
    // Note: if key={column.key:filterKey} remounts BoardColumn, scrollAfter resets to 0!
    expect(scrollAfter, "Typing in search should not remount columns and reset scrollTop to 0").toBeGreaterThan(0);

    // Toolbar Clear filters (X) button
    await page.getByRole("button", { name: "Clear filters" }).first().click();
    await expect(search).toHaveValue("");
    telemetry.assertClean("search");
  });

  test("filters popover: due date, sort, min/max amount, invalid range, and summary metrics", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    const filterBtn = page.getByRole("button", { name: /filters and board summary/i });
    await filterBtn.click();

    // Due today filter
    const dueDropdown = page.getByRole("button", { name: /filter by due date/i });
    await dueDropdown.click();
    await page.getByRole("option", { name: "Due today" }).click();
    await expect(cardByRef(page, "PW-BOARD-PEND-2")).toBeVisible();
    await expect(cardByRef(page, "PW-BOARD-PEND-1")).not.toBeVisible();

    // Next 7 days filter
    await dueDropdown.click();
    await page.getByRole("option", { name: "Next 7 days" }).click();
    await expect(cardByRef(page, "PW-BOARD-PEND-2")).toBeVisible();
    await expect(cardByRef(page, "PW-BOARD-PEND-3")).toBeVisible();

    // Overdue filter
    await dueDropdown.click();
    await page.getByRole("option", { name: "Overdue" }).click();
    await expect(cardByRef(page, "PW-BOARD-PEND-1")).toBeVisible();
    await expect(cardByRef(page, "PW-BOARD-PEND-2")).not.toBeVisible();

    // Reset via popover Reset button
    await page.getByRole("button", { name: "Reset" }).click();

    // Min / Max amount formatting and invalid range check
    const minInput = page.getByLabel(/min amount \(pkr\)/i);
    const maxInput = page.getByLabel(/max amount \(pkr\)/i);
    await minInput.fill("20000");
    await expect(minInput).toHaveValue("20,000");
    await maxInput.fill("10000");
    const rangeAlert = page.getByText(/maximum must be at least the minimum amount/i);
    await expect(rangeAlert).toBeVisible();
    await expect(maxInput).toHaveAttribute("aria-invalid", "true");

    await minInput.fill("12000");
    await maxInput.fill("13000");
    await expect(rangeAlert).toHaveCount(0);

    // Sort: Highest balance
    const sortDropdown = page.getByRole("button", { name: /sort collections/i });
    await sortDropdown.click();
    await page.getByRole("option", { name: "Highest balance" }).click();

    await page.getByRole("button", { name: "Done" }).click();
    await expect(cardByRef(page, "PW-BOARD-PEND-1")).toBeVisible();
    await expect(cardByRef(page, "PW-BOARD-LONG-1")).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).first().click();
    telemetry.assertClean("filters");
  });

  test("stage jump dropdown, arrow scroll buttons, and wheel/keyboard scrolling", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    const scroller = page.getByRole("region", { name: "Collection board columns" });
    const prevBtn = page.getByRole("button", { name: "Previous columns" }).first();
    const nextBtn = page.getByRole("button", { name: "Next columns" }).first();

    // At scrollLeft=0, prevBtn is disabled and nextBtn is enabled
    await expect(prevBtn).toBeDisabled();
    await expect(nextBtn).toBeEnabled();

    // Click Next columns
    await nextBtn.click();
    await page.waitForTimeout(350);
    const afterNext = await scroller.evaluate((el) => el.scrollLeft);
    expect(afterNext).toBeGreaterThan(200);
    await expect(prevBtn).toBeEnabled();

    // Click Previous columns
    await prevBtn.click();
    await page.waitForTimeout(350);
    const afterPrev = await scroller.evaluate((el) => el.scrollLeft);
    expect(afterPrev).toBeLessThan(afterNext);

    // Stage dropdown jump to Attention needed and Bank statement debit
    const stageBtn = page.getByRole("button", { name: /jump to collection stage/i });
    await stageBtn.click();
    await page.getByRole("option", { name: "Attention needed" }).click();
    await page.waitForTimeout(450);
    await expect(page.locator('[data-board-status="attention"]')).toBeInViewport();

    // Jump to last column (Bank statement debit)
    await stageBtn.click();
    await page.getByRole("option", { name: "Bank statement debit" }).click();
    await page.waitForTimeout(450);
    await expect(page.locator('[data-board-status="c_s25dbq"]')).toBeInViewport();
    await expect(nextBtn).toBeDisabled();

    // Keyboard End / Home scroll on board region
    await scroller.focus();
    await page.keyboard.press("Home");
    await page.waitForTimeout(200);
    const homeScroll = await scroller.evaluate((el) => el.scrollLeft);
    expect(homeScroll).toBeLessThan(100);

    // Vertical wheel over empty Sent column translates to horizontal scroll!
    const sentBox = await page.locator('[data-board-status="sent"] [data-board-column-body]').boundingBox();
    if (sentBox) {
      await page.mouse.move(sentBox.x + sentBox.width / 2, sentBox.y + sentBox.height / 2);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(100);
      const afterWheel = await scroller.evaluate((el) => el.scrollLeft);
      expect(afterWheel).toBeGreaterThan(100);
    }

    telemetry.assertClean("scroll and stage jump");
  });
});
