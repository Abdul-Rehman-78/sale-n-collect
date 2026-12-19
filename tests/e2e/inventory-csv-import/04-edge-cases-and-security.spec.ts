import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoCsvImport, uploadCsvContent } from "./helpers";
import {
  cleanupDynamicCsvImportItems,
  seedCsvImportFixtures,
  verifyUserAndTenant,
} from "./seed-csv-import-data";

test.describe("04 - Edge Cases, XSS/Formula Security, Duplicates & Double-Submit Protection", () => {
  test.beforeAll(async () => {
    await seedCsvImportFixtures();
  });

  test.afterAll(async () => {
    await cleanupDynamicCsvImportItems();
  });

  test("handles XSS payloads, formula guards, quoted commas/newlines, Unicode, and CRLF safely", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);

    const xssName = `PW-CSV-E2E-${runTag} <img src=x onerror=alert(1)> Valve`;
    const formulaName = `'=CMD|calc!A0 ${runTag}`;
    const quotedCommaName = `PW-CSV-E2E-${runTag} "Heavy, Duty" Flange`;
    const unicodeName = `PW-CSV-E2E-${runTag} سٹیل پائپ`;

    const edgeCsv =
      "\uFEFF" +
      [
        "SKU,Item details,Rate",
        `PW-CSV-E2E-${runTag}-XSS,"${xssName}",500`,
        `PW-CSV-E2E-${runTag}-FRM,"${formulaName}",100`,
        `PW-CSV-E2E-${runTag}-QT,"${quotedCommaName.replace(/"/g, '""')}",2500`,
        `PW-CSV-E2E-${runTag}-UNI,"${unicodeName}",750`,
      ].join("\r\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "edge-security.csv", edgeCsv);
    await page.getByRole("button", { name: "Continue" }).click();

    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Preview");
    await expect(page.getByText(xssName)).toBeVisible();

    await page.getByRole("button", { name: "Next" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Review");
    await expect(page.getByText("4 new, 0 updates")).toBeVisible();

    await page.getByRole("button", { name: "Next" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Confirm");

    await page.getByRole("button", { name: "Import" }).click();
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });
    await expect(page.getByRole("heading", { name: /4 items are\s*in your catalog/i })).toBeVisible();

    // Verify stored values in DB (formula guard stripped)
    const { sb, user } = await verifyUserAndTenant();
    const { data: rows } = await sb
      .from("Item")
      .select("sku,name")
      .eq("tenantId", user.tenantId)
      .ilike("sku", `PW-CSV-E2E-${runTag}-%`);

    expect(rows).toHaveLength(4);
    expect(rows!.find((r) => r.sku === `PW-CSV-E2E-${runTag}-FRM`)?.name).toBe(
      `=CMD|calc!A0 ${runTag}`,
    );
    expect(rows!.find((r) => r.sku === `PW-CSV-E2E-${runTag}-UNI`)?.name).toBe(unicodeName);

    telemetry.assertClean("xss-formula-unicode");
  });

  test("catches over-length item name (>500 chars) and SKU (>128 chars) during Review rather than failing at Commit", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const overName = `PW-CSV-E2E-${runTag} ` + "N".repeat(510);
    const overSku = `PW-CSV-E2E-${runTag}-` + "S".repeat(130);

    const overLenCsv = [
      "SKU,Item details,Rate",
      `PW-CSV-E2E-${runTag}-OK,PW-CSV-E2E-${runTag} Valid Short Row,100`,
      `PW-CSV-E2E-${runTag}-LN,"${overName}",100`,
      `${overSku},PW-CSV-E2E-${runTag} Long SKU Row,100`,
    ].join("\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "overlen.csv", overLenCsv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();

    const tablist = page.getByRole("tablist", { name: "Filter rows" });
    await expect(tablist.getByRole("tab", { name: /New/ })).toContainText("1");
    await expect(tablist.getByRole("tab", { name: /Needs a fix/ })).toContainText("2");

    telemetry.assertClean("overlength-validation");
  });

  test("same item name on a SKU row and a blank-SKU row in one file does not silently fail at commit", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const sharedName = `PW-CSV-E2E-${runTag} Shared Name Conflict`;

    const csv = [
      "SKU,Item details,Rate",
      `PW-CSV-E2E-${runTag}-SN1,${sharedName},100`,
      `,${sharedName},200`,
    ].join("\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "mixed-dup-name.csv", csv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();

    const track = page.getByRole("list", { name: "Import progress" });
    // Either rejected in Step 2 as duplicate name OR second row flagged/skipped in Step 3 Review — NEVER failing unexpectedly at Step 4->5 commit!
    const stepText = await track.locator('li[aria-current="step"]').innerText();
    if (stepText.includes("Preview")) {
      await expect(page.getByRole("alert")).toBeVisible();
    } else {
      await expect(track.locator('li[aria-current="step"]')).toContainText("Review");
      const tablist = page.getByRole("tablist", { name: "Filter rows" });
      await expect(tablist.getByRole("tab", { name: /Needs a fix/ })).toContainText("1");
    }

    telemetry.assertClean("mixed-sku-blank-sku-same-name");
  });

  test("re-uploading same CSV after import skips all rows as Already in catalog, and double-click Import commits once", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    const runTag = Date.now().toString().slice(-6);
    const csv = [
      "SKU,Item details,Rate",
      `PW-CSV-E2E-${runTag}-DBL1,PW-CSV-E2E-${runTag} Double Click 1,350`,
      `,PW-CSV-E2E-${runTag} Double Click 2,450`,
    ].join("\n");

    await gotoCsvImport(page);
    await uploadCsvContent(page, "doubleclick.csv", csv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();

    const importBtn = page.getByRole("button", { name: "Import" });
    await importBtn.dblclick();

    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track.locator('li[aria-current="step"]')).toContainText("Results", {
      timeout: 30_000,
    });
    await expect(page.getByRole("heading", { name: /2 items are\s*in your catalog/i })).toBeVisible();

    // Reset and upload the exact same CSV again
    await page.getByRole("button", { name: "Import another file" }).click();
    await uploadCsvContent(page, "doubleclick-repeat.csv", csv);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Next" }).click();

    const tablist = page.getByRole("tablist", { name: "Filter rows" });
    await expect(tablist.getByRole("tab", { name: /New/ })).toContainText("0");
    await expect(tablist.getByRole("tab", { name: /Needs a fix/ })).toContainText("2");
    await expect(page.getByText("Already in catalog").locator("visible=true")).toHaveCount(2);
    await expect(page.getByText("Nothing to import.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();

    telemetry.assertClean("reupload-and-double-click");
  });
});
