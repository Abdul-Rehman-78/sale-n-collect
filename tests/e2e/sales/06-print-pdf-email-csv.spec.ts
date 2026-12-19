import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Sales Module — Print, PDF, Email & CSV", () => {
  test("Sale Invoice, Sale Order & Quotation print views + PDF API endpoint", async ({ page, request }) => {
    test.setTimeout(120_000);
    const telemetry = attachTelemetry(page);
    await page.addInitScript(() => {
      window.print = () => {};
    });

    // 1. Sale Invoice print & PDF API
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-PW-001");
    await page.getByText("SI-PW-001").first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 15_000 });
    const siRef = page.url().split("/").pop()!.split("?")[0];

    const printLink = page.getByRole("link", { name: /^print$/i }).first();
    await expect(printLink).toBeVisible();
    await printLink.click();
    await page.waitForURL(`**/docs/sale_invoice/${siRef}/print**`, { timeout: 15_000 });
    await page.waitForLoadState("networkidle").catch(() => {});

    await expect(page.locator("body")).toContainText("SI-PW-001");
    await expect(page.locator("body")).toContainText(/SALES INVOICE|SALE INVOICE|TAX INVOICE/i);
    await assertNoHorizontalOverflow(page, "Sale Invoice Print Desktop");

    // Verify mobile print viewport overflow too
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "Sale Invoice Print Mobile");
    await page.setViewportSize({ width: 1440, height: 900 });

    const pdfRes = await request.get(`/api/docs/sale_invoice/${siRef}/invoice-pdf`);
    expect(pdfRes.status(), `PDF API returned ${pdfRes.status()}`).toBe(200);
    expect(pdfRes.headers()["content-type"] || "").toContain("application/pdf");

    // 2. Sale Order print page
    await page.goto("/docs/sale_order", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SO-PW-002");
    await page.getByText("SO-PW-002").first().click();
    await page.waitForURL("**/docs/sale_order/**", { timeout: 15_000 });
    await page.getByRole("link", { name: /^print$/i }).first().click();
    await page.waitForURL("**/docs/sale_order/**/print**", { timeout: 15_000 });
    await expect(page.locator("body")).toContainText("SO-PW-002");
    await assertNoHorizontalOverflow(page, "Sale Order Print Desktop");

    // 3. Sales Quotation print page (opens in a new tab or navigates directly)
    await page.goto("/docs/sale_quotation", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("QT-PW-002");
    const qtRow = page.locator("tbody tr:visible").filter({ hasText: "QT-PW-002" }).first();
    const qtPrint = qtRow
      .getByRole("button", { name: /^print$/i })
      .or(qtRow.getByRole("link", { name: /^print$/i }))
      .first();
    await expect(qtPrint).toBeVisible({ timeout: 10_000 });
    await page.context().addInitScript(() => {
      window.print = () => {};
    });
    const [popup] = await Promise.all([
      page.waitForEvent("popup", { timeout: 15_000 }).catch(() => null),
      qtPrint.click(),
    ]);
    const qtPrintPage = popup ?? page;
    await qtPrintPage.waitForLoadState("domcontentloaded");
    await expect(qtPrintPage.locator("body")).toContainText("QT-PW-002", { timeout: 15_000 });
    await assertNoHorizontalOverflow(qtPrintPage, "Quotation Print Desktop");
    if (popup) await popup.close();

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Posted Sale Invoice: Email compose modal opens & closes cleanly", async ({ page }) => {
    test.setTimeout(90_000);
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-PW-001");
    await page.getByText("SI-PW-001").first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 15_000 });

    const emailBtn = page.getByRole("button", { name: /^send$|send email|email/i }).first();
    await expect(emailBtn).toBeVisible();
    await emailBtn.click();

    const dialog = page.locator('[role="dialog"]:not([data-global-loader])').first();
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    await expect(dialog).toContainText(/subject|to/i);
    await dialog.getByRole("button", { name: /cancel|close/i }).first().click();
    await expect(dialog).toBeHidden();

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("CSV Export & CSV Import dialogs open cleanly on Sale Invoice list", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });

    const exportBtn = page.getByRole("button", { name: /^export$/i }).first();
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();
    const exportDialog = page.getByRole("dialog").first();
    await expect(exportDialog).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await expect(exportDialog).toBeHidden();

    const importBtn = page.getByRole("button", { name: /import csv/i }).first();
    await expect(importBtn).toBeVisible();
    await importBtn.click();
    const importDialog = page.getByRole("dialog").first();
    await expect(importDialog).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Escape");

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
