import { expect, test as setup } from "@playwright/test";
import path from "node:path";
import { TEST_EMAIL, TEST_PASS, dismissCookieBannerIfPresent } from "./helpers";

const authFile = path.join(__dirname, ".auth/user.json");

setup("authenticate as Abdullah Mughal", async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await dismissCookieBannerIfPresent(page);

  const emailInput = page.getByLabel(/email|phone/i).first();
  const passwordInput = page
    .locator('input[name="password"], input#password')
    .first()
    .or(page.getByLabel(/^password$/i).first());

  await expect(emailInput).toBeVisible();
  await emailInput.fill(TEST_EMAIL);
  await passwordInput.fill(TEST_PASS);

  // Verify show/hide password toggle works
  const toggleBtn = page.getByRole("button", { name: /show password|hide password/i }).first();
  if (await toggleBtn.isVisible().catch(() => false)) {
    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "text");
    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "password");
  }

  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 25_000 });
  await expect(page.locator("body")).not.toContainText(/invalid credentials|sign in/i);

  await page.context().storageState({ path: authFile });
});
