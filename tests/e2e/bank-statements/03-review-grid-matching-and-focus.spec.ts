import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  attachTelemetry,
  gotoBankStatementReview,
  measureMs,
} from "./helpers";

test.describe("Bank Statements — Review Grid, Filters, Matching, Drag-Select, Focus & Mobile Sheet", () => {
  test("filters, search, day bars, flagged jump, pagination, row activation, and description popover", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementReview(page, "pw-edge-mixed.csv");

    // Reconciliation check cards + Review N flagged jump
    await expect(page.getByText(/Opening − debits \+ credits = closing/i)).toBeVisible();
    await expect(page.getByText(/Running balance follows each row/i)).toBeVisible();
    const reviewFlaggedBtn = page.getByRole("button", { name: /Review \d+/i }).first();
    await expect(reviewFlaggedBtn).toBeVisible();
    await reviewFlaggedBtn.click();

    // Flagged filter should now be active showing bad_date, no_amount, both_amounts (not ignored duplicate)
    await expect(page.getByText("REF-DATE-4")).toBeVisible();
    await expect(page.getByText("REF-ZERO-6")).toBeVisible();
    await expect(page.getByText("REF-BOTH-7")).toBeVisible();
    await expect(page.getByText("REF-DUP-3")).not.toBeVisible();

    // Reset to All
    const filterGroup = page.getByRole("group", { name: "Filter rows" });
    await filterGroup.getByRole("button", { name: /^All/i }).click();

    // HTML entity decoding (&amp; -> &, &lt; -> <)
    await expect(page.locator("table")).toContainText("AT&T <Enterprise>");
    await expect(page.locator("table")).not.toContainText("AT&amp;T");

    // Full description Popover: opens on truncated row 2, stays closed on short row 8
    const longRowTrigger = page.getByRole("button", { name: "Open row 2", exact: true });
    await longRowTrigger.click();
    await expect(page.getByText("Full description")).toBeVisible({ timeout: 3000 });
    await page.keyboard.press("Escape");

    const shortRowTrigger = page.getByRole("button", { name: "Open row 8", exact: true });
    await shortRowTrigger.click();
    await expect(page.getByText("Full description")).not.toBeVisible();

    // Active row updates status bar
    await expect(page.getByText("Row #8")).toBeVisible();

    // Search by reference
    const searchInput = page.getByLabel("Search rows");
    await searchInput.fill("REF-PW-115");
    await expect(page.locator("table").getByText("IBFT CR Short Credit #15")).toBeVisible();
    await searchInput.fill("");

    // Money out filter
    await filterGroup.getByRole("button", { name: /Money out/i }).click();
    await expect(page.locator("table").getByText("REF-NEG-5")).toBeVisible();
    await filterGroup.getByRole("button", { name: /^All/i }).click();

    // Day bar filter + clear
    const dayBar = page.getByRole("button", { name: /3 Nov, .* collected/i });
    await dayBar.click();
    await expect(page.getByRole("button", { name: "Show all days" })).toBeVisible();
    await expect(page.getByText("REF-PW-119")).toBeVisible();
    await expect(page.getByText("REF-SUGG-1")).not.toBeVisible();
    await page.getByRole("button", { name: "Show all days" }).click();

    // Pagination & page size
    const page2Btn = page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "2" }).first();
    await expect(page2Btn).toBeVisible();
    await page2Btn.click();
    await expect(page.getByText("REF-PW-128")).toBeVisible();
    await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "1" }).first().click();

    telemetry.assertClean("review grid filters and pagination");
  });

  test("matching dropdown, accept suggestion, checkbox drag-select, and Focus review modal", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementReview(page, "pw-edge-mixed.csv");

    // 1. Accept single suggestion on row 1 (or via Accept N suggestions)
    const acceptRow1Btn = page.getByRole("button", { name: /Accept suggested client .* for row 1/i });
    await expect(acceptRow1Btn).toBeVisible();
    const { ms: acceptMs } = await measureMs("Accept single suggestion", async () => {
      await acceptRow1Btn.click();
      await expect(page.getByRole("button", { name: "Match row 1", exact: true })).toBeVisible({ timeout: 10_000 });
    });
    expect(acceptMs).toBeLessThan(8_000);

    // 2. Manual match row 2 to PW-BS-RCV-EXACT using searchable ErpDropdown, then unmatch
    const matchRow2 = page.getByRole("button", { name: "Match row 2", exact: true });
    await matchRow2.click();
    const searchBox = page.getByPlaceholder(/search/i).last();
    await expect(searchBox).toBeVisible();
    await searchBox.fill("PW-BS-RCV-EXACT");
    await page.getByText("PW-BS-RCV-EXACT", { exact: false }).last().click();
    await expect(matchRow2).toContainText("PW-BS-RCV-EXACT", { timeout: 10_000 });

    // Unmatch back to No match
    const { ms: unmatchMs } = await measureMs("Unmatch row 2", async () => {
      await matchRow2.click();
      const sb2 = page.getByPlaceholder(/search/i).last();
      await sb2.fill("No match");
      await page.getByText("No match", { exact: true }).last().click();
      await expect(matchRow2).toContainText(/Select client|No match/i, { timeout: 10_000 });
    });
    expect(unmatchMs).toBeLessThan(8_000);

    // 3. Checkbox select + drag paint-select + ReviewActionPill
    const cb2 = page.getByRole("checkbox", { name: "Select row 2", exact: true });
    const cb5 = page.getByRole("checkbox", { name: "Select row 5", exact: true });
    const box2 = (await cb2.boundingBox())!;
    const box5 = (await cb5.boundingBox())!;
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
    await page.mouse.down();
    await page.mouse.move(box5.x + box5.width / 2, box5.y + box5.height / 2, { steps: 6 });
    await page.mouse.up();

    const toolbar = page.getByRole("toolbar", { name: "Actions for selected rows" });
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toContainText("4 selected");
    await toolbar.getByRole("button", { name: "Clear" }).click();
    await expect(toolbar).not.toBeVisible();

    // 4. Focus review modal: open, verify search/filter toolbar & dropdown search work inside Dialog, select row, close
    await page.getByRole("button", { name: "Focus review" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Search rows")).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Filter rows" })).toBeVisible();
    const matchInModal = dialog.getByRole("button", { name: "Match row 2", exact: true });
    await matchInModal.click();
    const modalSearch = page.getByPlaceholder(/search/i).last();
    await expect(modalSearch).toBeVisible();
    await modalSearch.fill("PW-BS-RCV-PARTIAL");
    // Verify we can actually type and select inside modal without focus trap blocking
    const opt = page.getByText("PW-BS-RCV-PARTIAL", { exact: false }).last();
    await expect(opt).toBeVisible();
    await opt.click();
    await expect(matchInModal).toContainText("PW-BS-RCV-PARTIAL", { timeout: 10_000 });

    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).not.toBeVisible();

    telemetry.assertClean("matching and focus review");
  });

  test("mobile (375x812) cards, MobileMatchSheet bottom sheet, note saving & client highlight", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoBankStatementReview(page, "pw-edge-mixed.csv");
    await assertNoHorizontalOverflow(page, "mobile review 375x812");

    // Open MobileMatchSheet on row 2 ("Choose client")
    const chooseBtns = page.getByRole("button", { name: "Choose client" });
    await expect(chooseBtns.first()).toBeVisible();
    await chooseBtns.first().click();

    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(/Payment #\d+/)).toBeVisible();

    // Type a note and blur to save
    const noteInput = sheet.getByPlaceholder("Add a note for this row");
    await noteInput.fill("PW Mobile Note Check");
    await noteInput.blur();
    await expect(page.getByText("Note saved.")).toBeVisible({ timeout: 10_000 });

    // Close sheet and reload to verify note persisted
    await sheet.getByRole("button", { name: "Close" }).first().click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Choose client" }).first().click();
    await expect(page.getByRole("dialog").getByPlaceholder("Add a note for this row")).toHaveValue("PW Mobile Note Check");

    telemetry.assertClean("mobile match sheet");
  });
});
