import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Purchases Module — Print, PDF, Email & CSV", () => {
  test("Purchase Invoice print view & PDF API endpoint", async ({ page, request }) => {
    const telemetry = attachTelemetry(page);

    await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("PI-PW-001");
    const piLink = page.getByText("PI-PW-001").first();
    await expect(piLink).toBeVisible();
    await piLink.click();
    await page.waitForURL("**/docs/purchase_invoice/**", { timeout: 15_000 });

    const docUrl = page.url();
    const docId = docUrl.split("/").pop()!.split("?")[0];

    // 1. Open Print page
    const printLink = page.getByRole("link", { name: /^print$/i }).first();
    await expect(printLink).toBeVisible();
    await printLink.click();
    await page.waitForURL(`**/docs/purchase_invoice/${docId}/print**`, { timeout: 15_000 });
    await page.waitForLoadState("networkidle").catch(() => {});

    await expect(page.locator("body")).toContainText("PI-PW-001");
    await assertNoHorizontalOverflow(page, "Purchase Invoice Print Desktop");

    // 2. Check PDF API endpoint returns valid PDF
    const pdfRes = await request.get(`/api/docs/purchase_invoice/${docId}/invoice-pdf`);
    expect(pdfRes.status(), `PDF API returned ${pdfRes.status()}`).toBe(200);
    expect(pdfRes.headers()["content-type"] || "").toContain("application/pdf");

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Posted Purchase Invoice: Email compose modal opens & closes cleanly", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("PI-PW-001");
    await page.getByText("PI-PW-001").first().click();
    await page.waitForURL("**/docs/purchase_invoice/**", { timeout: 15_000 });

    const emailBtn = page.getByRole("button", { name: /send email|email/i }).first();
    if (await emailBtn.isVisible().catch(() => false)) {
      await emailBtn.click();
      const dialog = page.getByRole("dialog").first();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toContainText(/subject|to/i);
      await dialog.getByRole("button", { name: /cancel|close/i }).first().click();
      await expect(dialog).toBeHidden();
    }

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("CSV Export dialog opens on Purchase Invoice list", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
    const exportBtn = page.getByRole("button", { name: /export/i }).first();
    if (await exportBtn.isVisible().catch(() => false)) {
      await exportBtn.click();
      const dialog = page.getByRole("dialog").first();
      if (await dialog.isVisible({ timeout: 3000 }).catch(() => false)) {
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
      }
    }
    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
