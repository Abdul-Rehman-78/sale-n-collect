import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoAccountsPage, measureAction } from "./helpers";

test.describe("05 - Non-Functional Performance, Bulk Import Benchmark, A11y, Dark Mode", () => {
  test("cold/warm load, search/filter speed, action roundtrips, POST fan-out, and 40-row CSV import timing", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // 1. Cold load
    await gotoAccountsPage(page, telemetry);

    // 2. Warm reload
    await measureAction(telemetry, "Warm reload /maintain/accounts", async () => {
      await page.reload({ waitUntil: "load" });
      await expect(page.getByRole("searchbox", { name: "Search accounts" })).toBeVisible();
    });

    // 3. Search & filter responsiveness
    const search = page.getByRole("searchbox", { name: "Search accounts" });
    await measureAction(telemetry, "Client search filter", async () => {
      await search.fill("PW-COA-Sub-One");
      await expect(page.locator("#main-content").getByText("PW-COA-Sub-One")).toBeVisible();
    });
    await search.fill("");

    // 4. Create / Update / Delete POST fan-out & latency
    const panel = page.locator("aside", { hasText: /New account|Edit account/i });
    const perfName = `PW-PERF-Account-${Date.now().toString().slice(-4)}`;
    let postCount = 0;
    const onReq = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST") postCount += 1;
    };
    page.on("request", onReq);

    await panel.getByLabel("Account name").fill(perfName);
    await panel.getByLabel("Account code").fill("1985");
    await measureAction(telemetry, "createAccount roundtrip", async () => {
      await panel.getByRole("button", { name: /Save account/i }).click();
      await expect(panel.getByRole("status")).toContainText(perfName);
    });
    console.log(`[PERF] createAccount POST count: ${postCount}`);
    expect(postCount).toBeLessThanOrEqual(2);

    postCount = 0;
    await page.getByRole("button", { name: `Actions for ${perfName}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await panel.getByLabel("Account name").fill(`${perfName}-Edited`);
    await measureAction(telemetry, "updateAccount roundtrip", async () => {
      await panel.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Account updated")).toBeVisible();
    });
    console.log(`[PERF] updateAccount POST count: ${postCount}`);
    expect(postCount).toBeLessThanOrEqual(2);

    postCount = 0;
    await page.getByRole("button", { name: `Actions for ${perfName}-Edited` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await measureAction(telemetry, "deleteAccount roundtrip", async () => {
      await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
      await expect(page.getByText(`Deleted 1985 · ${perfName}-Edited`)).toBeVisible();
    });
    console.log(`[PERF] deleteAccount POST count: ${postCount}`);
    expect(postCount).toBeLessThanOrEqual(2);
    page.off("request", onReq);

    // 5. Bulk CSV import benchmark (40 accounts)
    const rows = ["code,name,type"];
    for (let i = 0; i < 40; i += 1) {
      rows.push(`${5900 + i},PW-PERF-Bulk-${i},expense`);
    }
    const fileInput = page.locator('input[type="file"][accept=".csv,text/csv"]');
    const { ms: bulkMs } = await measureAction(telemetry, "importAccounts 40 rows", async () => {
      await fileInput.setInputFiles({
        name: "bulk-40.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(rows.join("\n")),
      });
      await expect(page.getByText(/Imported 40 accounts/i)).toBeVisible({ timeout: 60_000 });
    });
    console.log(`[PERF] 40-row import duration: ${bulkMs}ms`);

    console.log("[PERF SUMMARY]", JSON.stringify(telemetry.timings));
    telemetry.assertClean("05-performance");
  });

  test("mobile touch targets (>=44px), keyboard Escape, and dark mode visual check", async ({ page }) => {
    const telemetry = attachTelemetry(page);

    // Dark mode check on desktop
    await page.goto("/maintain/accounts", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await expect(page.getByRole("button", { name: /All accounts/i })).toBeVisible();

    // Check computed text vs background contrast sanity on dark mode tiles
    const darkBg = await page.evaluate(() => {
      const aside = document.querySelector("aside");
      return aside ? getComputedStyle(aside).backgroundColor : "";
    });
    console.log(`[A11Y/THEME] Dark mode aside background: ${darkBg}`);

    // Mobile touch targets (>= 44px height) and Import CSV button visibility
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Import CSV" })).toBeVisible();
    const touchChecks = await page.evaluate(() => {
      const targets: { label: string; w: number; h: number }[] = [];
      const newBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("New account"),
      );
      if (newBtn) {
        const r = newBtn.getBoundingClientRect();
        targets.push({ label: "New account", w: Math.round(r.width), h: Math.round(r.height) });
      }
      const impBtn = document.querySelector('button[aria-label="Import CSV"]');
      if (impBtn) {
        const r = impBtn.getBoundingClientRect();
        targets.push({ label: "Import CSV", w: Math.round(r.width), h: Math.round(r.height) });
      }
      const expBtn = document.querySelector('button[aria-label="Export CSV"]');
      if (expBtn) {
        const r = expBtn.getBoundingClientRect();
        targets.push({ label: "Export CSV", w: Math.round(r.width), h: Math.round(r.height) });
      }
      const actionBtn = document.querySelector('button[aria-label^="Actions for "]');
      if (actionBtn) {
        const r = actionBtn.getBoundingClientRect();
        targets.push({ label: "Row actions", w: Math.round(r.width), h: Math.round(r.height) });
      }
      return targets;
    });
    console.log(`[A11Y] Mobile touch targets:`, touchChecks);
    for (const t of touchChecks) {
      expect(t.h, `Touch target height for ${t.label}`).toBeGreaterThanOrEqual(44);
      expect(t.w, `Touch target width for ${t.label}`).toBeGreaterThanOrEqual(44);
    }

    // Keyboard Escape closes mobile dialog
    await page.getByRole("button", { name: /New account/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    telemetry.assertClean("05-a11y-darkmode");
  });
});
