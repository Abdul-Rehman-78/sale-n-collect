import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Purchases Module — Purchase Document Import (/purchases/import)", () => {
  test("upload page: document type selector, invalid file validation, recent imports search & filter", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/purchases/import", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    await assertNoHorizontalOverflow(page, "/purchases/import");

    // 1. Document type options visible
    await expect(page.getByText("Purchase Invoice").first()).toBeVisible();
    await expect(page.getByText("Purchase Order").first()).toBeVisible();
    await expect(page.getByText("Goods Receipt (GRN)").first()).toBeVisible();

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

    // 4. Recent imports list shows seeded imports (use table:visible to avoid mobile/desktop duplicate strict match)
    await expect(page.getByText("pw-vendor-bill-review.png").first()).toBeVisible();
    await expect(page.getByText("pw-corrupted-po.png").first()).toBeVisible();
    await expect(page.getByText("pw-grn-linked.png").first()).toBeVisible();

    // 5. Filter by status 'Needs review'
    const statusDropdown = page.getByRole("button", { name: /filter import status/i }).first();
    await statusDropdown.click();
    await page.getByRole("option", { name: /needs review/i }).click();
    await expect(page.getByText("pw-vendor-bill-review.png").first()).toBeVisible();
    await expect(page.getByText("pw-corrupted-po.png")).toHaveCount(0);

    // Clear via status All
    await statusDropdown.click();
    await page.getByRole("option", { name: /all statuses/i }).click();

    // 6. Search by filename
    const search = page.getByRole("searchbox", { name: /search recent imports/i }).first();
    await search.fill("corrupted");
    await expect(page.getByText("pw-corrupted-po.png").first()).toBeVisible();
    await expect(page.getByText("pw-vendor-bill-review.png")).toHaveCount(0);

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("open seeded Needs Review import (/purchases/import/[id]) and inspect review workspace", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/purchases/import", { waitUntil: "domcontentloaded" });

    const continueLink = page
      .locator("tr, article")
      .filter({ hasText: "pw-vendor-bill-review.png" })
      .getByRole("link", { name: /continue review/i })
      .first();
    await expect(continueLink).toBeVisible();
    await continueLink.click();

    await page.waitForURL("**/purchases/import/**", { timeout: 15_000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await assertNoHorizontalOverflow(page, "/purchases/import/[id]");

    await expect(page.locator("body")).toContainText("Industrial Valve 2-inch");
    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
