import { expect, test } from "@playwright/test";
import { SALES_DOC_TYPES, attachTelemetry, assertNoHorizontalOverflow } from "./helpers";

test.describe("Sales Module — Edge Cases & Non-Functional Requirements", () => {
  test("Edge Case: XSS item name, huge numbers, fractional qty, stock remaining indicator, and discount > subtotal", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    let xssAlertFired = false;
    page.on("dialog", async (dialog) => {
      if (dialog.type() === "beforeunload") {
        await dialog.accept();
        return;
      }
      xssAlertFired = true;
      await dialog.dismiss();
    });

    await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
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
    await assertNoHorizontalOverflow(page, "Sale Invoice with huge numbers & long XSS item");

    // 3. Test stock remaining indicator on tracked catalog item (QA VIEW - Large Stock)
    await descInput.click();
    await descInput.fill("QA VIEW - Large Stock");
    const largeOpt = page.getByRole("option", { name: /QA VIEW - Large Stock/i }).first();
    if (await largeOpt.isVisible({ timeout: 5000 }).catch(() => false)) {
      await largeOpt.click();
      await qtyInput.fill("9999999");
      await expect(page.locator(".invoice-stock-remaining--over").first()).toBeVisible({ timeout: 5000 });
    }

    // 4. Discount > subtotal edge case (both Sale Invoice & Sale Order editors)
    await page.getByRole("button", { name: /notes & discount/i }).click();
    await qtyInput.fill("1");
    await rateInput.fill("1000");
    await rateInput.press("Tab");
    const discountInput = page.locator("#invoice-discount");
    await discountInput.fill("5000");
    await discountInput.press("Tab");

    await expect(page.getByText(/document discount cannot exceed the subtotal/i).first()).toBeVisible();

    // Check Sale Order discount > subtotal inline error as well
    await page.goto("/docs/sale_order/new", { waitUntil: "domcontentloaded" });
    await page.getByRole("textbox", { name: /^quantity 1$/i }).first().fill("1");
    const soRateInput = page.getByRole("textbox", { name: /^rate 1$/i }).first();
    await soRateInput.fill("500");
    await soRateInput.press("Tab");
    await page.getByRole("button", { name: /notes & discount/i }).click();
    const soDiscountInput = page.locator("#sale-doc-discount");
    await soDiscountInput.fill("1000");
    await soDiscountInput.press("Tab");
    await expect(page.getByText(/document discount cannot exceed the subtotal/i).first()).toBeVisible();

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("Edge Case: Empty Locations array behavior & Unsaved Changes Navigation Guard", async ({ page }) => {
    await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    // Check Location dropdown handles either empty locations ("No locations configured") or configured options cleanly
    const locDropdown = page.getByRole("button", { name: /^location$/i }).first();
    if (await locDropdown.isVisible().catch(() => false)) {
      await locDropdown.click();
      await expect(
        page
          .getByText(/no locations configured/i)
          .or(page.getByRole("listbox", { name: /location/i }).getByRole("option"))
          .first(),
      ).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");
    }

    // Make form dirty and click a sidebar link -> should trigger Discard confirm dialog
    await page.getByRole("combobox", { name: /^item 1$/i }).first().fill("Dirty Sale Item");
    const listLink = page.locator('a[href="/docs/sale_order"]').first();
    await listLink.click();

    const discardDialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).first();
    await expect(discardDialog).toBeVisible({ timeout: 5000 });
    await expect(discardDialog).toContainText(/discard|unsaved/i);
    await discardDialog.getByRole("button", { name: /keep editing|cancel/i }).first().click();
    await expect(page).toHaveURL(/\/docs\/sale_invoice\/new/);
  });

  test("Deep Flow: Inline 'Add client' modal validation & customer creation on Sale Invoice", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    await page.getByRole("button", { name: /^client$/i }).first().click();
    const addClientBtn = page.getByRole("button", { name: /add client/i }).first();
    await expect(addClientBtn).toBeVisible({ timeout: 5000 });
    await addClientBtn.click();

    const dialog = page.getByRole("dialog", { name: /new client/i }).first();
    await expect(dialog).toBeVisible();

    // Save button disabled while Name is empty
    const saveBtn = dialog.getByRole("button", { name: /^save$/i }).first();
    await expect(saveBtn).toBeDisabled();

    // Enter Name only (without NTN/Address when requireFbr is true) -> should show validation toast
    const uniqueName = `PW Client ${Date.now()}`;
    await dialog.locator("#party-name").fill(uniqueName);
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    await expect(dialog).toBeVisible(); // Blocked because NTN / Address required for FBR

    // Fill NTN and Address and save
    await dialog.locator("#party-ntn").fill("4455667-8");
    await dialog.locator("#party-address").fill("Street 12, Industrial Area, Lahore");
    await saveBtn.click();

    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /^client$/i }).first()).toContainText(uniqueName);

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });

  test("NFR: Mobile (390x844) & Tablet (768x1024) responsiveness across all Sales pages", async ({ page }) => {
    test.setTimeout(240_000);
    const telemetry = attachTelemetry(page);
    const viewports = [
      { name: "Mobile-390", width: 390, height: 844 },
      { name: "Tablet-768", width: 768, height: 1024 },
    ];

    const routes = [
      "/sales/import",
      ...SALES_DOC_TYPES.map((d) => `/docs/${d.type}`),
      "/docs/sale_invoice/new",
      "/docs/sale_order/new",
      "/docs/sale_quotation/new",
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routes) {
        const start = Date.now();
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("main")).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(400);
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

  test("NFR: Check for duplicate visible action buttons on Mobile Sale Invoice & Sale Order detail views", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });

    // Sale Invoice detail
    await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SI-PW-001");
    await page.locator("article a").filter({ hasText: "SI-PW-001" }).first().click();
    await page.waitForURL("**/docs/sale_invoice/**", { timeout: 20_000, waitUntil: "commit" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const siEditBtns = page.getByRole("button", { name: /edit invoice/i });
    let siVisibleCount = 0;
    for (let i = 0; i < (await siEditBtns.count()); i++) {
      if (await siEditBtns.nth(i).isVisible()) siVisibleCount++;
    }
    console.log("Mobile Sale Invoice detail visible Edit buttons count:", siVisibleCount);
    expect(siVisibleCount, "Should not render duplicate visible Edit buttons on mobile Sale Invoice").toBeLessThanOrEqual(1);

    // Sale Order detail
    await page.goto("/docs/sale_order", { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox").first().fill("SO-PW-002");
    await page.locator("article a").filter({ hasText: "SO-PW-002" }).first().click();
    await page.waitForURL("**/docs/sale_order/**", { timeout: 20_000, waitUntil: "commit" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const soEditBtns = page.getByRole("button", { name: /edit sale order/i });
    let soVisibleCount = 0;
    for (let i = 0; i < (await soEditBtns.count()); i++) {
      if (await soEditBtns.nth(i).isVisible()) soVisibleCount++;
    }
    console.log("Mobile Sale Order detail visible Edit buttons count:", soVisibleCount);
    expect(soVisibleCount, "Should not render duplicate visible Edit buttons on mobile Sale Order").toBeLessThanOrEqual(1);
  });

  test("NFR: Accessibility (a11y) audit on Sale Invoice New & Quotation New", async ({ page }) => {
    for (const route of ["/docs/sale_invoice/new", "/docs/sale_quotation/new"]) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => {});

      const a11yReport = await page.evaluate(() => {
        const unlabeledInputs: string[] = [];
        document.querySelectorAll("input, textarea, select").forEach((el) => {
          const htmlEl = el as HTMLElement;
          if (htmlEl.offsetParent === null) return;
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

      console.log(`A11y Audit (${route}):`, JSON.stringify(a11yReport, null, 2));
      expect(a11yReport.unlabeledInputs, `Inputs missing labels on ${route}: ${a11yReport.unlabeledInputs.join("\n")}`).toEqual([]);
      expect(a11yReport.emptyButtons, `Buttons missing accessible name on ${route}: ${a11yReport.emptyButtons.join("\n")}`).toEqual([]);
    }
  });

  test("NFR: Urdu RTL (ur-ar) layout check on Sale Invoice list & new editor", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const urduBtn = page.getByRole("button", { name: /اردو/i }).or(page.getByText(/اردو/).first());
    if (await urduBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await urduBtn.click();
      await page.waitForTimeout(500);

      try {
        await page.goto("/docs/sale_invoice", { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle").catch(() => {});
        const htmlDir = await page.locator("html").getAttribute("dir");
        console.log("HTML dir in Urdu mode:", htmlDir);
        await assertNoHorizontalOverflow(page, "Urdu RTL /docs/sale_invoice");

        await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle").catch(() => {});
        await assertNoHorizontalOverflow(page, "Urdu RTL /docs/sale_invoice/new");
      } finally {
        // Always switch back to English
        await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
        const enBtn = page.getByRole("button", { name: /english/i }).or(page.getByText(/English/i).first());
        await enBtn.click();
        await page.waitForTimeout(500);
      }
    }

    expect(telemetry.pageErrors).toEqual([]);
    expect(telemetry.serverErrors).toEqual([]);
  });
});
