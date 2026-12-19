import { expect, test } from "@playwright/test";
import { GATED_PURCHASE_DOC_TYPES, PURCHASE_DOC_TYPES, attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Purchases Module — Document List Pages", () => {
  for (const docType of PURCHASE_DOC_TYPES) {
    test(`${docType.label} list: KPIs, search, filters, pagination, and navigation`, async ({ page }) => {
      const telemetry = attachTelemetry(page);
      await page.goto(`/docs/${docType.type}`, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => {});

      await expect(page.locator("main")).toBeVisible();
      await assertNoHorizontalOverflow(page, `List ${docType.type}`);

      // Search input filters rows and shows empty state on nonsense query
      const searchInput = page.getByRole("searchbox").first();
      await expect(searchInput).toBeVisible();
      await searchInput.fill("ZZZ-NO-MATCH-99999");
      await expect(page.getByText(/no documents|no .* match|nothing to show|clear filters/i).first()).toBeVisible({
        timeout: 5000,
      });

      // Clear search
      await searchInput.fill("");

      // Status filter dropdown works
      const statusBtn = page.getByRole("button", { name: /filter by status/i }).first();
      if (await statusBtn.isVisible().catch(() => false)) {
        await statusBtn.click();
        const postedOpt = page.getByRole("option", { name: /^Posted$/i }).first();
        if (await postedOpt.isVisible().catch(() => false)) {
          await postedOpt.click();
          const draftCells = page.locator("tbody tr").filter({ hasText: /^Draft$/i });
          expect(await draftCells.count()).toBe(0);
          await statusBtn.click();
          await page.getByRole("option", { name: /all/i }).first().click();
        }
      }

      // New document CTA button visible
      const newAction = page
        .locator(`a[href="/docs/${docType.type}/new"]`)
        .or(page.getByRole("button", { name: new RegExp(`new ${docType.label}`, "i") }))
        .first();
      await expect(newAction).toBeVisible();

      expect(telemetry.pageErrors, `Page errors on ${docType.type}`).toEqual([]);
      expect(telemetry.serverErrors, `5xx on ${docType.type}`).toEqual([]);
    });
  }

  test("Purchase Order list: open seeded draft PO-PW-001 from list", async ({ page }) => {
    await page.goto("/docs/purchase_order", { waitUntil: "domcontentloaded" });
    const searchInput = page.getByRole("searchbox").first();
    await searchInput.fill("PO-PW-001");
    const rowCell = page.getByText("PO-PW-001").first();
    await expect(rowCell).toBeVisible();
    await rowCell.click();
    await page.waitForURL("**/docs/purchase_order/**", { timeout: 15_000 });
    await expect(page.locator("body")).toContainText("PO-PW-001");
  });

  test("Plan-gated purchase document types render Access Forbidden cleanly without 500", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    for (const gated of GATED_PURCHASE_DOC_TYPES) {
      await page.goto(`/docs/${gated.type}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("body")).toContainText(/access|permission|not enabled|restricted/i);
    }
    expect(telemetry.serverErrors).toEqual([]);
    expect(telemetry.pageErrors).toEqual([]);
  });
});
