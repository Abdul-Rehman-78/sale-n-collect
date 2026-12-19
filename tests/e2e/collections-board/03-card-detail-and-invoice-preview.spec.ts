import { expect, test } from "@playwright/test";
import { attachTelemetry, cardByRef, gotoBoard, measureMs } from "./helpers";

test.describe("Collection Board — Card Detail Drawer & Invoice Preview", () => {
  test("opens card detail modal, loads history/payments/invoices cleanly, and previews/fetches PDF", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    // Search for PW-BOARD-PROC-1 (has invoice + partial payment)
    await page.getByLabel(/search collections/i).fill("PW-BOARD-PROC-1");
    const card = cardByRef(page, "PW-BOARD-PROC-1");
    await expect(card).toBeVisible();

    const { ms: detailMs } = await measureMs("Open card detail & load getReceivableDetail", async () => {
      await card.locator("button").first().click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("PW Board Process Co");
      await expect(dialog).toContainText("COL-PW-P1");
      await expect(dialog).toContainText("PW-PAY-PARTIAL");
    });
    expect(detailMs).toBeLessThan(8000);

    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("10,000");
    await expect(dialog).toContainText("4,000");
    await expect(dialog).toContainText("6,000");

    // Click invoice inside detail modal to open BoardInvoicePreview
    await dialog.getByRole("button", { name: /COL-PW-P1/i }).click();
    const previewDialog = page.getByRole("dialog").last();
    await expect(previewDialog).toContainText("Collection invoice");

    // Verify iframe /print route responds cleanly with 200
    const iframe = previewDialog.locator('iframe[title*="COL-PW-P1"]');
    await expect(iframe).toBeVisible();
    const src = await iframe.getAttribute("src");
    expect(src).toMatch(/\/api\/collections\/invoices\/.+\/print/);
    const printRes = await page.request.get(src!);
    expect(printRes.status()).toBe(200);

    // Verify PDF download link responds cleanly with 200 application/pdf
    const pdfHref = await previewDialog.getByRole("link", { name: /download pdf/i }).getAttribute("href");
    expect(pdfHref).toMatch(/\/api\/collections\/invoices\/.+\/pdf/);
    const { ms: pdfMs } = await measureMs("Fetch invoice PDF", async () => {
      const pdfRes = await page.request.get(pdfHref!);
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    });
    expect(pdfMs).toBeLessThan(15_000);

    await previewDialog.getByRole("button", { name: "Close" }).first().click();
    await page.getByRole("button", { name: "Close receivable details" }).click();

    // Check card with multi-line notes & zero balance
    await page.getByLabel(/search collections/i).fill("PW-BOARD-ZERO-1");
    const zeroCard = cardByRef(page, "PW-BOARD-ZERO-1");
    await expect(zeroCard).toBeVisible();
    // Zero balance card should NOT show "Record payment"
    await expect(zeroCard).not.toContainText("Record payment");

    telemetry.assertClean("card detail & invoice preview");
  });
});
