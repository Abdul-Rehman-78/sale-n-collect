import { expect, test } from "@playwright/test";
import { attachTelemetry } from "./helpers";

test.describe("Bank Statements — Edge Routes, Auth Guards & Error Handling", () => {
  test("missing statement slug renders contextual not-found state without 500 error", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/collections/bank-statements/pw-definitely-does-not-exist-999.pdf", {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: "Statement not found" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("link", { name: "Back to bank statements" })).toBeVisible();
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("legacy ?tab=upload and ?tab=statements params render hub cleanly", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/collections/bank-statements?tab=upload", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Statements" })).toBeVisible({ timeout: 20_000 });
    await page.goto("/collections/bank-statements?tab=statements", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Statements" })).toBeVisible({ timeout: 20_000 });
    telemetry.assertClean("legacy tab query params");
  });

  test("source API route rejects invalid token with 401", async ({ request }) => {
    const res = await request.get("/api/bank-statements/00000000-0000-4000-a000-000000000000/source?token=invalid");
    expect(res.status()).toBe(401);
  });

  test("unauthenticated browser context redirects /collections/bank-statements to /login", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto("http://localhost:3000/collections/bank-statements", { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/login**", { timeout: 15_000 });
    await ctx.close();
  });
});
