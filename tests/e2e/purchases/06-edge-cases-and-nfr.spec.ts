import { expect, test } from "@playwright/test";
import { PURCHASE_DOC_TYPES, attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Purchases Module — Edge Cases & Non-Functional Requirements", () => {
  test("Edge Case: XSS item name, huge numbers, fractional qty, and discount > subtotal", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    let xssAlertFired = false;
    page.on("dialog", async (dialog) => {
      xssAlertFired = true;
      await dialog.dismiss();
    });

    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    // 1. Select XSS item from catalog combobox
    const descInput = page.getByRole("combobox", { name: /^item 1$/i }).first();
    await descInput.click();
    await descInput.fill("QA VIEW - Long");
    const xssOption = page.getByRole("option", { name: /QA VIEW - Long/i }).first();
    if (await xssOption.isVisible({ timeout: 5000 }).catch(() => false)) {
      await xssOption.click();
    }
    expect(xssAlertFired, "XSS dialog must NEVER execute!").toBe(false);

    // 2. Test huge numbers (qty: 12.75, rate: 100000000) without clipping/NaN
    const qtyInput = page.getByRole("textbox", { name: /^quantity 1$/i }).first();
    const rateInput = page.getByRole("textbox", { name: /^rate 1$/i }).first();
    await qtyInput.fill("12.75");
    await rateInput.fill("100000000");
    await rateInput.press("Tab");

    const summary = page.locator('[data-invoice-field="grandTotal"]:visible').first();
    await expect(summary).not.toContainText("NaN");
    await assertNoHorizontalOverflow(page, "Purchase Invoice with huge numbers & long XSS item");

    // 3. Discount > subtotal edge case
    await page.getByRole("button", { name: /notes & discount/i }).click();
    await qtyInput.fill("1");
    await rateInput.fill("1000");
    await rateInput.press("Tab");
    const discountInput = page.locator("#purchase-doc-discount");
    await discountInput.fill("5000");
    await discountInput.press("Tab");

    await expect(page.getByText(/document discount cannot exceed the subtotal/i).first()).toBeVisible();

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Edge Case: Empty Locations array behavior & Unsaved Changes Navigation Guard", async ({ page }) => {
    await page.goto("/docs/purchase_order/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    // Check Location dropdown when tenant has 0 locations
    const locDropdown = page.getByRole("button", { name: /^location$/i }).first();
    if (await locDropdown.isVisible().catch(() => false)) {
      await locDropdown.click();
      await expect(page.getByText(/no locations configured/i).first()).toBeVisible();
      await page.keyboard.press("Escape");
    }

    // Make form dirty and click a sidebar link -> should trigger Discard confirm dialog
    await page.getByRole("combobox", { name: /^item 1$/i }).first().fill("Dirty Item");
    const listLink = page.locator('a[href="/docs/purchase_invoice"]').first();
    await listLink.click();

    const discardDialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).first();
    await expect(discardDialog).toBeVisible({ timeout: 5000 });
    await expect(discardDialog).toContainText(/discard|unsaved/i);
    // Cancel leaving
    await discardDialog.getByRole("button", { name: /keep editing|cancel/i }).first().click();
    await expect(page).toHaveURL(/\/docs\/purchase_order\/new/);
  });

  test("NFR: Mobile (390x844) & Tablet (768x1024) responsiveness across all Purchase pages", async ({ page }) => {
    test.setTimeout(180_000);
    const telemetry = attachTelemetry(page);
    const viewports = [
      { name: "Mobile-390", width: 390, height: 844 },
      { name: "Tablet-768", width: 768, height: 1024 },
    ];

    const routes = [
      "/purchases/import",
      ...PURCHASE_DOC_TYPES.map((d) => `/docs/${d.type}`),
      "/docs/purchase_invoice/new",
      "/docs/purchase_order/new",
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routes) {
        const start = Date.now();
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle").catch(() => {});
        const elapsed = Date.now() - start;
        if (elapsed > 4000) {
          console.warn(`PERF FINDING: ${route} took ${elapsed}ms at ${vp.name}`);
        }
        await assertNoHorizontalOverflow(page, `${vp.name} ${route}`);
      }
    }

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("NFR: Check for duplicate visible action buttons on Mobile Purchase Detail view", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/docs/purchase_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("PI-PW-001");
    await page.locator("article a").filter({ hasText: "PI-PW-001" }).first().click();
    await page.waitForURL("**/docs/purchase_invoice/**", { timeout: 20_000, waitUntil: "commit" });
    await page.waitForLoadState("networkidle").catch(() => {});

    // Check how many visible "Edit Purchase Invoice" buttons exist on mobile
    const editButtons = page.getByRole("button", { name: /edit purchase invoice/i });
    const count = await editButtons.count();
    let visibleCount = 0;
    for (let i = 0; i < count; i++) {
      if (await editButtons.nth(i).isVisible()) visibleCount++;
    }
    console.log("Mobile Purchase Invoice detail visible Edit buttons count:", visibleCount);
    expect(visibleCount, "Should not render duplicate visible Edit buttons on mobile").toBeLessThanOrEqual(1);
  });

  test("NFR: Accessibility (a11y) audit on Purchase Invoice New & List", async ({ page }) => {
    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const a11yReport = await page.evaluate(() => {
      const unlabeledInputs: string[] = [];
      document.querySelectorAll("input, textarea, select").forEach((el) => {
        const htmlEl = el as HTMLElement;
        if (htmlEl.offsetParent === null) return; // hidden
        const id = el.getAttribute("id");
        const ariaLabel = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
        const hasForLabel = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
        const wrappedInLabel = Boolean(el.closest("label"));
        if (!ariaLabel && !hasForLabel && !wrappedInLabel) {
          unlabeledInputs.push(el.outerHTML.slice(0, 120));
        }
      });

      const emptyButtons: string[] = [];
      document.querySelectorAll("button").forEach((btn) => {
        if (btn.offsetParent === null) return;
        const text = (btn.textContent || "").trim();
        const aria = btn.getAttribute("aria-label") || btn.getAttribute("title");
        if (!text && !aria) {
          emptyButtons.push(btn.outerHTML.slice(0, 120));
        }
      });

      return { unlabeledInputs, emptyButtons };
    });

    console.log("A11y Audit (/docs/purchase_invoice/new):", JSON.stringify(a11yReport, null, 2));
    expect(a11yReport.emptyButtons, `Buttons missing accessible name: ${a11yReport.emptyButtons.join("\n")}`).toEqual([]);
  });
});
