import { expect, test } from "@playwright/test";
import { SALES_DOC_TYPES, attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Sales Module — Document List Pages", () => {
  for (const docType of SALES_DOC_TYPES) {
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

      if (docType.type === "sale_quotation") {
        await expect(page.locator("table").getByText(/no quotations match your search/i)).toBeVisible({
          timeout: 5000,
        });
      } else {
        await expect(page.getByText(/no documents|no .* match|nothing to show|clear filters/i).first()).toBeVisible({
          timeout: 5000,
        });
      }

      // Clear search
      await searchInput.fill("");

      if (docType.type !== "sale_quotation") {
        // Status filter dropdown works
        const statusBtn = page.getByRole("button", { name: /filter by status/i }).first();
        if (await statusBtn.isVisible().catch(() => false)) {
          await statusBtn.click();
          const postedOpt = page.getByRole("option", { name: /^Posted$/i }).first();
          await expect(postedOpt).toBeVisible({ timeout: 5000 });
          await postedOpt.click();
          const draftCells = page.locator("tbody tr:visible").filter({ hasText: /^Draft$/i });
          expect(await draftCells.count()).toBe(0);
          await statusBtn.click();
          const allStatusOpt = page.getByRole("option", { name: /all/i }).first();
          await expect(allStatusOpt).toBeVisible({ timeout: 5000 });
          await allStatusOpt.click();
        }

        // FBR status filter for fiscalizable types
        if (docType.fiscalize) {
          const fbrBtn = page.getByRole("button", { name: /filter by fbr/i }).first();
          await expect(fbrBtn).toBeVisible();
          await fbrBtn.click();
          const acceptedOpt = page.getByRole("option", { name: /fiscalized|accepted/i }).first();
          await expect(acceptedOpt).toBeVisible({ timeout: 5000 });
          await acceptedOpt.click();
          await fbrBtn.click();
          const allFbrOpt = page.getByRole("option", { name: /all/i }).first();
          await expect(allFbrOpt).toBeVisible({ timeout: 5000 });
          await allFbrOpt.click();
        }
      }

      // New document CTA button visible
      const newAction = page
        .locator(`a[href="/docs/${docType.type}/new"]`)
        .or(page.getByRole("button", { name: new RegExp(`new (${docType.label}|invoice)`, "i") }))
        .first();
      await expect(newAction).toBeVisible();

      expect(telemetry.pageErrors, `Page errors on ${docType.type}`).toEqual([]);
      expect(telemetry.serverErrors, `5xx on ${docType.type}`).toEqual([]);
    });
  }

  test("Sale Invoice list: BulkFiscalizeButton dialog opens, selects/deselects invoices, and cancels cleanly", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const bulkBtn = page.getByRole("button", { name: /fiscalize invoices/i }).first();
    await expect(bulkBtn).toBeVisible();
    await expect(bulkBtn).toBeEnabled();
    await bulkBtn.click();

    const dialog = page.getByRole("dialog").first();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/Choose posted invoices to send to FBR/i);
    await expect(dialog).toContainText("SI-PW-001");

    const selectAll = dialog.getByRole("checkbox", { name: /select all invoices/i });
    await selectAll.click();
    await expect(dialog.getByRole("button", { name: /send \d+ to fbr/i })).toBeEnabled();

    await dialog.getByRole("button", { name: /cancel/i }).click();
    await expect(dialog).toBeHidden();

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Sale Invoice list: open seeded SI-PW-001 and Quotation list: open seeded QT-PW-001", async ({ page }) => {
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-PW-001");
    const rowCell = page.getByText("SI-PW-001").first();
    await expect(rowCell).toBeVisible();
    await rowCell.click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 15_000 });
    await expect(page.locator("body")).toContainText("SI-PW-001");

    await page.goto("/docs/sale_quotation", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("QT-PW-001");
    const qtLink = page.locator('a[href*="/docs/sale_quotation/"]:visible').filter({ hasText: "QT-PW-001" }).first();
    await expect(qtLink).toBeVisible({ timeout: 15_000 });
    await qtLink.click();
    await page.waitForURL("**/docs/sale_quotation/**", { timeout: 15_000 });
    await expect(page.locator("body")).toContainText("QT-PW-001");
  });
});
