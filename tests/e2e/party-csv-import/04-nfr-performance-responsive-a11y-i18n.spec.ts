import { expect, test } from "@playwright/test";
import {
  advanceToServerPreview,
  assertNoHorizontalOverflow,
  attachTelemetry,
  commitFromReview,
  CSV_HEADER,
  csvBuffer,
  gotoPartiesPage,
  measureAction,
  openImportWizard,
  uploadCsvBuffer,
} from "./helpers";

test.describe("04 - NFRs: Performance Benchmarks, Mobile/Tablet Responsiveness, A11y, Dark Mode & RTL", () => {
  test("performance benchmark: 120-row CREATE batch and 120-row UPDATE batch timings", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients", telemetry);

    const runPrefix = `PW-CSVIMP-PERF-${Date.now().toString().slice(-5)}`;
    const createLines = [CSV_HEADER];
    const updateLines = [CSV_HEADER];
    for (let i = 1; i <= 120; i += 1) {
      const ntn = String(3000000 + i);
      createLines.push(`${runPrefix}-${i},${ntn},,,Registered,Punjab,03001234567,"Perf St ${i}, Lahore"`);
      updateLines.push(`${runPrefix}-${i},${ntn},,,Registered,Sindh,03001234567,"Updated Perf St ${i}, Karachi"`);
    }

    // 1. 120-row CREATE
    const dialog1 = await openImportWizard(page, "clients", telemetry);
    await measureAction(telemetry, "120-row client file pick + Step 2 parse", async () => {
      await uploadCsvBuffer(dialog1, "perf-120-create.csv", csvBuffer(createLines));
      await dialog1.getByRole("button", { name: /^Next$/i }).click();
      await expect(dialog1.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /2\./);
    });
    await measureAction(telemetry, "120-row client server preview", async () => {
      await dialog1.getByRole("button", { name: /^Next$/i }).click();
      await expect(dialog1.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /3\./, {
        timeout: 30_000,
      });
    });
    await expect(dialog1).toContainText("120 to create");
    await commitFromReview(dialog1, telemetry, "120-row client CREATE commit");
    await expect(dialog1).toBeHidden({ timeout: 30_000 });

    // 2. 120-row UPDATE (tests whether sequential DB updates are bottlenecked)
    const dialog2 = await openImportWizard(page, "clients", telemetry);
    await uploadCsvBuffer(dialog2, "perf-120-update.csv", csvBuffer(updateLines));
    await advanceToServerPreview(dialog2, telemetry, "120-row client UPDATE server preview");
    await expect(dialog2).toContainText("120 to update");
    const { ms: updateCommitMs } = await measureAction(telemetry, "120-row client UPDATE commit", async () => {
      await dialog2.getByRole("button", { name: /^Next$/i }).click();
      await dialog2.getByRole("button", { name: /^Import$/i }).click();
      await expect(dialog2).toBeHidden({ timeout: 90_000 });
    });

    console.log(`[PERF] 120-row UPDATE commit took ${updateCommitMs}ms`);
    // Target SLA: 120-row batch update should complete in under 8 seconds (well below 15-30s sequential overhead)
    expect(updateCommitMs).toBeLessThan(8_000);

    telemetry.assertClean("04-perf-120-rows");
  });

  test("mobile (390x844) & tablet (768x1024) responsiveness, touch targets (>=44px), keyboard & a11y", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoPartiesPage(page, "clients", telemetry);
    await assertNoHorizontalOverflow(page, "mobile /maintain/clients");

    const dialog = await openImportWizard(page, "clients", telemetry);
    await assertNoHorizontalOverflow(page, "mobile Import CSV Step 1");

    // Check touch targets (>= 44px height) on Cancel, Next, Download template
    const metrics = await dialog.evaluate((el) => {
      const dialogBox = el.getBoundingClientRect();
      const buttons = Array.from(el.querySelectorAll("button")).map((b) => {
        const r = b.getBoundingClientRect();
        return { text: b.textContent?.trim() || b.getAttribute("aria-label") || "btn", w: r.width, h: r.height };
      });
      return {
        dialogWidth: dialogBox.width,
        dialogHeight: dialogBox.height,
        viewportWidth: window.innerWidth,
        buttons,
      };
    });
    expect(metrics.dialogWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    for (const btn of metrics.buttons) {
      if (btn.text === "Close") continue;
      expect(btn.h, `Touch target height for "${btn.text}" on mobile`).toBeGreaterThanOrEqual(43);
    }

    // Keyboard activation of dropzone + Escape closes modal
    const dropzone = dialog.getByRole("button", { name: /Upload CSV file/i });
    await dropzone.focus();
    await expect(dropzone).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Reopen on vendors, complete Step 1 -> Step 3 on mobile and check overflow on every step
    await gotoPartiesPage(page, "vendors", telemetry);
    const mobileDialog = await openImportWizard(page, "vendors", telemetry);
    await uploadCsvBuffer(
      mobileDialog,
      "mobile.csv",
      csvBuffer([CSV_HEADER, "PW-CSVIMP-Mob,1212121,,,Registered,Punjab,03001234567,Lahore"]),
    );
    await mobileDialog.getByRole("button", { name: /^Next$/i }).click();
    await assertNoHorizontalOverflow(page, "mobile Import CSV Step 2");
    await mobileDialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(mobileDialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /3\./);
    await assertNoHorizontalOverflow(page, "mobile Import CSV Step 3");
    await mobileDialog.getByRole("button", { name: /^Next$/i }).click();
    await assertNoHorizontalOverflow(page, "mobile Import CSV Step 4");
    await page.keyboard.press("Escape");

    // Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await gotoPartiesPage(page, "clients");
    const tabletDialog = await openImportWizard(page, "clients");
    await expect(tabletDialog).toBeVisible();
    await assertNoHorizontalOverflow(page, "tablet Import CSV Step 1");
    await page.keyboard.press("Escape");

    telemetry.assertClean("04-responsive-a11y");
  });

  test("dark mode & Urdu RTL (ur-ar) localization render cleanly without untranslated keys or layout breaks", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients", telemetry);

    // Enable dark mode
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const darkDialog = await openImportWizard(page, "clients");
    await expect(darkDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));

    // Switch to Arabic-script Urdu (ur-ar) via /settings/language and test modal in RTL
    await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /^Language$|^زبان$/i }).click();
    await page.getByRole("option", { name: /اردو/i }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl", { timeout: 20_000 });

    try {
      await page.goto("/maintain/clients", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("button", { name: /درآمد CSV/i }).first()).toBeVisible({
        timeout: 20_000,
      });
      const rtlDialog = await openImportWizard(page, "clients");
      await expect(rtlDialog).toContainText("CSV درآمد");
      await expect(rtlDialog).not.toContainText("import.wizard.");
      await uploadCsvBuffer(
        rtlDialog,
        "rtl.csv",
        csvBuffer([CSV_HEADER, "PW-CSVIMP-RTL,123,,,Registered,Punjab,,Lahore"]),
      );
      await rtlDialog.getByRole("button", { name: /اگلا/i }).click();
      await rtlDialog.getByRole("button", { name: /اگلا/i }).click();
      await expect(rtlDialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /3\./);
      await expect(rtlDialog).not.toContainText("import.reason.");
      await page.keyboard.press("Escape");
    } finally {
      // Restore English regardless of assertions above
      await page.goto("/settings/language", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /^زبان$|^Language$/i }).click();
      await page.getByRole("option", { name: /English/i }).click();
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr", { timeout: 20_000 });
    }

    telemetry.assertClean("04-dark-rtl");
  });
});
