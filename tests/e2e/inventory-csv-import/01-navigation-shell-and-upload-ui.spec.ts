import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { attachTelemetry, gotoCsvImport, uploadCsvContent } from "./helpers";

test.describe("01 - Navigation, Shell, Hydration, Dropzone & Template Panel", () => {
  test("cold load renders Import items immediately without picker-card flash, with proper English LTR shell & breadcrumbs", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);

    // Watch DOM mutations on initial load to verify there is no flash of "What do you want to import?" / standalone "Items" picker card
    await page.addInitScript(() => {
      (window as unknown as { __sawPickerFlash: boolean }).__sawPickerFlash = false;
      const obs = new MutationObserver(() => {
        const text = document.body?.innerText ?? "";
        if (text.includes("What do you want to import") || text.includes("Bulk create or update")) {
          (window as unknown as { __sawPickerFlash: boolean }).__sawPickerFlash = true;
        }
      });
      document.addEventListener("DOMContentLoaded", () => {
        if (document.body) obs.observe(document.body, { childList: true, subtree: true });
      });
    });

    await gotoCsvImport(page);

    const sawFlash = await page.evaluate(
      () => (window as unknown as { __sawPickerFlash: boolean }).__sawPickerFlash,
    );
    expect(sawFlash, "Initial mount flashed the picker card before useEffect opened the wizard").toBe(
      false,
    );

    // Verify English-only LTR pane
    const pane = page.locator(".erp-english-only-pane");
    await expect(pane).toHaveAttribute("dir", "ltr");
    await expect(pane).toHaveAttribute("lang", "en");

    // Verify breadcrumb & sidebar active link
    await expect(page.getByText("Maintain").first()).toBeVisible();
    await expect(page.getByText("CSV import").first()).toBeVisible();

    // Verify 5-step track
    const track = page.getByRole("list", { name: "Import progress" });
    await expect(track).toBeVisible();
    await expect(track.locator("li")).toHaveCount(5);
    await expect(track.locator('li[aria-current="step"]')).toContainText("Upload");

    // Verify initial footer state
    await expect(page.getByText("No file selected yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    // Step 1 should not render a Back button on embedded itemsOnly mode
    await expect(page.getByRole("button", { name: /^Back$/i })).toHaveCount(0);

    telemetry.assertClean("cold-load-shell");
  });

  test("sidebar navigation reaches /add-inventory/csv-import cleanly", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const maintainToggle = page.getByRole("button", { name: /Maintain/i }).first();
    if (await maintainToggle.isVisible()) {
      const expanded = await maintainToggle.getAttribute("aria-expanded");
      if (expanded !== "true") {
        await maintainToggle.click();
      }
    }

    await page.getByRole("link", { name: "CSV import", exact: true }).click();
    await page.waitForURL("**/add-inventory/csv-import", { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Import items" })).toBeVisible();

    telemetry.assertClean("sidebar-navigation");
  });

  test("Template panel structure and template CSV download", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoCsvImport(page);

    await expect(page.getByRole("heading", { name: "Your file should look like this" })).toBeVisible();
    await expect(page.getByText("SKU", { exact: true })).toBeVisible();
    await expect(page.getByText("Item details", { exact: true })).toBeVisible();
    await expect(page.getByText("Rate", { exact: true })).toBeVisible();
    await expect(page.getByText("optional", { exact: true })).toBeVisible();
    await expect(page.getByText("required")).toHaveCount(2);

    // Sample preview values
    await expect(page.getByText("SKU-001")).toBeVisible();
    await expect(page.getByText("SKU-002")).toBeVisible();
    await expect(page.getByText("auto-generated")).toBeVisible();
    await expect(page.getByText("No SKU on a row? We generate one for you.")).toBeVisible();
    await expect(page.getByText("Older full exports with extra columns still import.")).toBeVisible();
    await expect(page.getByText("Edit everything else later in Maintain, then Items.")).toBeVisible();

    // Template download
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Template" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("items-import-template.csv");
    const dlPath = await download.path();
    const csv = fs.readFileSync(dlPath!, "utf8");
    expect(csv.charCodeAt(0)).toBe(0xfeff); // UTF-8 BOM
    expect(csv).toContain('"SKU","Item details","Rate"');
    expect(csv).toContain('"SKU-001","Example product A","1000"');
    expect(csv).toContain('"SKU-002","Example product B","2,500"');
    expect(csv).toContain('"","Example product C (auto SKU)","500"');

    telemetry.assertClean("template-download");
  });

  test("Dropzone supports click/file-input, drag-and-drop, and replacing file", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoCsvImport(page);

    const dropzone = page.getByRole("button", { name: "Upload CSV file" });
    await expect(dropzone).toBeVisible();
    await expect(page.getByText("Drop your CSV file here")).toBeVisible();
    await expect(page.getByText("Browse files")).toBeVisible();
    await expect(page.getByText(".csv only")).toBeVisible();
    await expect(page.getByText("UTF-8")).toBeVisible();

    // Drag-and-drop simulation via DataTransfer
    await dropzone.evaluate((el) => {
      const file = new File(["SKU,Item details,Rate\n,PW-CSV-E2E-Drag,250\n"], "dragged.csv", {
        type: "text/csv",
      });
      const dt = new DataTransfer();
      dt.items.add(file);
      el.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }));
      el.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
      el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });

    await expect(page.getByText("dragged.csv").first()).toBeVisible();
    await expect(page.getByText("Choose a different file")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();

    // Replace with another file via input
    await uploadCsvContent(page, "replaced.csv", "SKU,Item details,Rate\n,PW-CSV-E2E-Replaced,500\n");
    await expect(page.getByText("replaced.csv").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();

    telemetry.assertClean("dropzone-interactions");
  });
});
