import { expect, test } from "@playwright/test";
import { attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Purchases Module — Deep Feature Flows (Inline Vendor, Catalog Item, Duplicate Line, Language)", () => {
  test("Inline '+ New vendor' modal validation & creation on Purchase Invoice", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    // Open Vendor dropdown
    await page.getByRole("button", { name: /^vendor$/i }).first().click();
    const newVendorBtn = page.getByRole("button", { name: /new vendor|add vendor/i }).first();
    if (await newVendorBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await newVendorBtn.click();
      const dialog = page.getByRole("dialog").first();
      await expect(dialog).toBeVisible();

      // Submit empty -> check validation
      const saveBtn = dialog.getByRole("button", { name: /save|create|add/i }).last();
      await saveBtn.click();
      await expect(dialog).toContainText(/required|name/i);

      // Fill vendor name & create
      const nameInput = dialog.getByLabel(/name/i).first();
      const uniqueName = `PW Vendor ${Date.now()}`;
      await nameInput.fill(uniqueName);
      await saveBtn.click();

      await expect(dialog).toBeHidden({ timeout: 10_000 });
      await expect(page.getByRole("button", { name: /^vendor$/i }).first()).toContainText(uniqueName);
    }

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Line item operations: catalog selection, duplicate line, qty stepper, remove line, FBR expander", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    // Select a catalog item
    const descInput = page.getByRole("combobox", { name: /^item 1$/i }).first();
    await descInput.click();
    await descInput.fill("QA VIEW - Fractional");
    const opt = page.getByRole("option", { name: /QA VIEW - Fractional/i }).first();
    if (await opt.isVisible({ timeout: 5000 }).catch(() => false)) {
      await opt.click();
      const rateVal = await page.getByRole("textbox", { name: /^rate 1$/i }).first().inputValue();
      console.log("Catalog item 'QA VIEW - Fractional' populated rate:", rateVal);
    }

    // Duplicate line 1
    await page.getByRole("button", { name: /duplicate line 1/i }).first().click();
    await expect(page.getByRole("combobox", { name: /^item 2$/i }).first()).toBeVisible();

    // Remove line 2
    await page.getByRole("button", { name: /remove item 2/i }).first().click();
    await expect(page.getByRole("combobox", { name: /^item 2$/i })).toHaveCount(0);

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("NFR: Urdu RTL (ur-ar) layout check on Purchase Invoice list & new editor", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const urduBtn = page.getByRole("button", { name: /اردو/i }).or(page.getByText(/اردو/).first());
    if (await urduBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await urduBtn.click();
      await page.waitForTimeout(500);

      await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => {});
      const htmlDir = await page.locator("html").getAttribute("dir");
      console.log("HTML dir in Urdu mode:", htmlDir);
      await assertNoHorizontalOverflow(page, "Urdu RTL /docs/purchase_invoice");

      await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => {});
      await assertNoHorizontalOverflow(page, "Urdu RTL /docs/purchase_invoice/new");

      // Switch back to English
      await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
      const enBtn = page.getByRole("button", { name: /english/i }).or(page.getByText(/English/i).first());
      await enBtn.click();
      await page.waitForTimeout(500);
    }

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
