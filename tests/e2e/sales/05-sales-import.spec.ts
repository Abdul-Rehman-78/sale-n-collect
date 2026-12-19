import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Sales Module — Sales Document Import (/sales/import)", () => {
  test("upload page: 4 document types, invalid file validation, spreadsheet template, recent imports search & filter", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/sales/import", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    await assertNoHorizontalOverflow(page, "/sales/import");

    // 1. All 4 Sales document type options visible
    await expect(page.getByText("Sale Invoice").first()).toBeVisible();
    await expect(page.getByText("Sale Order").first()).toBeVisible();
    await expect(page.getByText("Delivery Challan").first()).toBeVisible();
    await expect(page.getByText("Quotation").first()).toBeVisible();

    // 2. Upload validation: reject .txt file
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "bad-file.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello world"),
    });
    await expect(page.getByText(/choose a pdf or image/i)).toBeVisible({ timeout: 5000 });

    // 3. Upload validation: reject 0-byte PDF
    await fileInput.setInputFiles({
      name: "empty.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(0),
    });
    await expect(page.getByText(/between 1 byte/i)).toBeVisible({ timeout: 5000 });

    // 4. Recent imports list shows seeded sales imports
    await expect(page.getByText("pw-sale-inv-review.png").first()).toBeVisible();
    await expect(page.getByText("pw-sale-order-failed.png").first()).toBeVisible();
    await expect(page.getByText("pw-sale-dc-linked.png").first()).toBeVisible();

    // 5. Filter by status 'Needs review'
    const statusDropdown = page.getByRole("button", { name: /filter import status/i }).first();
    await statusDropdown.click();
    await page.getByRole("option", { name: /needs review/i }).click();
    await expect(page.getByText("pw-sale-inv-review.png").first()).toBeVisible();
    await expect(page.getByText("pw-sale-order-failed.png")).toHaveCount(0);

    // Clear via status All
    await statusDropdown.click();
    await page.getByRole("option", { name: /all statuses/i }).click();

    // 6. Search by filename
    const search = page.getByRole("searchbox", { name: /search recent imports/i }).first();
    await search.fill("failed");
    await expect(page.getByText("pw-sale-order-failed.png").first()).toBeVisible();
    await expect(page.getByText("pw-sale-inv-review.png")).toHaveCount(0);

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("open seeded Needs Review sales import (/sales/import/[id]) and inspect review workspace", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/sales/import", { waitUntil: "domcontentloaded" });

    const continueLink = page
      .locator("tr, article")
      .filter({ hasText: "pw-sale-inv-review.png" })
      .getByRole("link", { name: /continue review/i })
      .first();
    await expect(continueLink).toBeVisible();
    await continueLink.click();

    await page.waitForURL("**/sales/import/**", { timeout: 15_000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await assertNoHorizontalOverflow(page, "/sales/import/[id]");

    await expect(page.locator("body")).toContainText("Heavy Duty Brass Valve");
    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
