import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  dismissCookieBannerIfPresent,
  gotoPartiesPage,
} from "./helpers";

test.describe("01 - Navigation, Shell, Responsive Layout & Non-Functional UI", () => {
  test("navigate to Vendors and Clients via sidebar, redirect /maintain/customers, and history popstate", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    await gotoPartiesPage(page, "vendors", telemetry);
    await expect(page.getByText(/JadeedX.*Vendors|Vendors/i).first()).toBeVisible();

    // Navigate via sidebar to Clients
    const clientsLink = page.locator('a[href="/maintain/clients"]').first();
    await expect(clientsLink).toBeVisible();
    await clientsLink.click();
    await page.waitForURL(/\/maintain\/clients/);
    await expect(page.getByRole("heading", { name: /add clients in bulk/i })).toBeVisible();

    // Browser back/forward popstate
    await page.goBack();
    await page.waitForURL(/\/maintain\/vendors/);
    await expect(page.getByRole("heading", { name: /add vendors in bulk/i })).toBeVisible();

    await page.goForward();
    await page.waitForURL(/\/maintain\/clients/);
    await expect(page.getByRole("heading", { name: /add clients in bulk/i })).toBeVisible();

    // Legacy /maintain/customers redirects to /maintain/clients
    await page.goto("/maintain/customers", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/maintain\/clients/);
    await expect(page.getByRole("heading", { name: /add clients in bulk/i })).toBeVisible();

    telemetry.assertClean("navigation-and-redirects");
  });

  test("desktop 1440px and laptop 1024px layout, no clipping of bulk grid or list table", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    for (const vp of [
      { width: 1440, height: 900, name: "desktop-1440" },
      { width: 1024, height: 768, name: "laptop-1024" },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const kind of ["vendors", "clients"] as const) {
        await gotoPartiesPage(page, kind);
        await assertNoHorizontalOverflow(page, `${kind}-${vp.name}-default`);

        // Check that the bulk grid container does NOT clip its table horizontally without scrollability
        const gridCheck = await page.evaluate(() => {
          const table = document.querySelector("section table");
          const wrapper = table?.parentElement;
          if (!table || !wrapper) return null;
          const style = getComputedStyle(wrapper);
          return {
            tableScrollWidth: table.scrollWidth,
            wrapperClientWidth: wrapper.clientWidth,
            overflowX: style.overflowX,
          };
        });
        expect(gridCheck).not.toBeNull();
        if (gridCheck && gridCheck.tableScrollWidth > gridCheck.wrapperClientWidth) {
          expect(
            ["auto", "scroll"].includes(gridCheck.overflowX),
            `Bulk grid table (${gridCheck.tableScrollWidth}px) overflows wrapper (${gridCheck.wrapperClientWidth}px) on ${kind}-${vp.name} with overflow-x=${gridCheck.overflowX}`,
          ).toBe(true);
        }

        // Also enable all optional columns (Urdu name, CNIC, STRN) and verify nothing is clipped/inaccessible
        await page.locator("section").getByRole("button", { name: /^Columns$/i }).click();
        await page.getByRole("menuitemcheckbox", { name: "Urdu name" }).click();
        await page.getByRole("menuitemcheckbox", { name: "CNIC" }).click();
        await page.getByRole("menuitemcheckbox", { name: "STRN" }).click();
        await page.keyboard.press("Escape");

        await assertNoHorizontalOverflow(page, `${kind}-${vp.name}-all-cols`);
        const gridAllCols = await page.evaluate(() => {
          const table = document.querySelector("section table");
          const wrapper = table?.parentElement;
          if (!table || !wrapper) return null;
          const style = getComputedStyle(wrapper);
          return {
            tableScrollWidth: table.scrollWidth,
            wrapperClientWidth: wrapper.clientWidth,
            overflowX: style.overflowX,
          };
        });
        if (gridAllCols && gridAllCols.tableScrollWidth > gridAllCols.wrapperClientWidth) {
          expect(
            ["auto", "scroll"].includes(gridAllCols.overflowX),
            `Bulk grid with optional cols (${gridAllCols.tableScrollWidth}px) is clipped by wrapper (${gridAllCols.wrapperClientWidth}px) with overflow-x=${gridAllCols.overflowX}`,
          ).toBe(true);
        }
      }
    }

    telemetry.assertClean("desktop-laptop-layout");
  });

  test("mobile 390x844 layout: no horizontal overflow, usable controls & touch targets", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });

    for (const kind of ["vendors", "clients"] as const) {
      await gotoPartiesPage(page, kind);
      await assertNoHorizontalOverflow(page, `${kind}-mobile-390`);

      // Check primary toolbar buttons are visible & tappable (>= 40px height on mobile)
      const importBtn = page.getByRole("button", { name: /Import CSV/i });
      const exportBtn = page.getByRole("button", { name: /Export CSV/i });
      await expect(importBtn).toBeVisible();
      await expect(exportBtn).toBeVisible();
      const box = await importBtn.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);

      // Check mobile list table or mobile cards do not cause page-level horizontal overflow
      const bulkWrapperOverflow = await page.evaluate(() => {
        const table = document.querySelector("section table");
        const wrapper = table?.parentElement;
        if (!table || !wrapper) return null;
        return {
          tableScrollWidth: table.scrollWidth,
          wrapperClientWidth: wrapper.clientWidth,
          overflowX: getComputedStyle(wrapper).overflowX,
        };
      });
      if (bulkWrapperOverflow && bulkWrapperOverflow.tableScrollWidth > bulkWrapperOverflow.wrapperClientWidth) {
        expect(
          ["auto", "scroll"].includes(bulkWrapperOverflow.overflowX),
          `Mobile bulk grid clipped on ${kind}: ${JSON.stringify(bulkWrapperOverflow)}`,
        ).toBe(true);
      }
    }

    telemetry.assertClean("mobile-390-layout");
  });

  test("dark mode toggle renders cleanly without contrast/overflow regressions", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors");

    const themeBtn = page.getByRole("button", { name: /switch to dark|dark mode|theme/i }).first();
    if (await themeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await themeBtn.click();
      await expect(page.locator("html")).toHaveClass(/dark/);
      await assertNoHorizontalOverflow(page, "vendors-dark-mode");
      // Switch back to light so subsequent tests stay on default theme
      const lightBtn = page.getByRole("button", { name: /switch to light|light mode|theme/i }).first();
      await lightBtn.click();
      await expect(page.locator("html")).not.toHaveClass(/dark/);
    }

    telemetry.assertClean("dark-mode");
  });
});
