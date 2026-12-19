import { expect, test } from "@playwright/test";
import {
  attachTelemetry,
  gotoBankStatementReview,
  gotoBankStatementsHub,
  measureMs,
} from "./helpers";

test.describe("Bank Statements — Apply Flow, Partial Failure, Board Integration & Post-Apply", () => {
  test("zero-credit statement disables Approve & apply and allows moving debit rows to Board", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementReview(page, "pw-zero-credit.csv");

    // Empty daily chart state
    await expect(page.getByText("No collected payments with a date yet.")).toBeVisible();

    // Open ApprovalPill and check Approve & apply is disabled
    const pill = page.getByRole("button", { name: /Open approval/i });
    await expect(pill).toBeVisible();
    await pill.click();
    const approveBtn = page.getByRole("button", { name: /Approve & apply/i });
    await expect(approveBtn).toBeDisabled();

    // Select all debit rows on page and move to board
    await page.getByRole("checkbox", { name: "Select all rows on this page" }).click();
    const toolbar = page.getByRole("toolbar", { name: "Actions for selected rows" });
    await expect(toolbar).toContainText("3 selected");
    const { ms: moveMs } = await measureMs("Move 3 debit rows to board", async () => {
      await toolbar.getByRole("button", { name: "Move to board" }).click();
      await expect(toolbar.getByRole("button", { name: "View on board" })).toBeVisible({ timeout: 20_000 });
    });
    expect(moveMs).toBeLessThan(16_000);

    await toolbar.getByRole("button", { name: "View on board" }).click();
    await page.waitForURL("**/collections/board", { timeout: 20_000 });
    await expect(page.getByText("Bank statement debit")).toBeVisible({ timeout: 15_000 });

    telemetry.assertClean("zero credit and debit move");
  });

  test("partial apply failure surfaces error, keeps recorded rows, and retries cleanly after fixing match", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementReview(page, "pw-partial-fail.csv");

    // Pre-apply warning should highlight that row 2 exceeds the due balance
    await expect(page.getByText(/Exceeds due balance/i)).toBeVisible();

    // Expand ApprovalPill and click Approve & apply
    const pill = page.getByRole("button", { name: /Open approval/i });
    await pill.click();
    await page.getByRole("button", { name: "Approve & apply" }).click();

    // Progress modal opens and finishes with "Applied with problems" (1 lane recorded, 1 failed overpayment)
    const progressDlg = page.getByRole("dialog");
    await expect(progressDlg).toBeVisible({ timeout: 10_000 });
    await expect(progressDlg).toContainText(/Applied with problems/i, { timeout: 25_000 });
    await expect(progressDlg).toContainText(/1 need attention/i);
    await progressDlg.getByRole("button", { name: "Close" }).click();

    // Statement remains needs_review; Row 1 is now in Bank statement lane; Row 2 shows persisted applyError
    await expect(page.getByText("In Bank statement lane")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Payment is higher than the outstanding balance/i).first()).toBeVisible();

    // Fix row 2 by unmatching PW-BS-RCV-SMALL (overpayment) -> No match (goes to lane)
    const matchRow2 = page.getByRole("button", { name: "Match row 2", exact: true });
    await matchRow2.click();
    const search = page.getByPlaceholder(/search/i).last();
    await search.fill("No match");
    await page.getByText("No match", { exact: true }).last().click();
    await expect(matchRow2).toContainText(/Select client|No match/i, { timeout: 10_000 });

    // Re-apply: should record ONLY the remaining 1 row and mark statement Applied
    const openApprovalBtn = page.getByRole("button", { name: /Open approval/i });
    if (await openApprovalBtn.isVisible().catch(() => false)) {
      await openApprovalBtn.click();
    }
    await page.getByRole("button", { name: "Approve & apply" }).click();
    const progressDlg2 = page.getByRole("dialog");
    await expect(progressDlg2).toContainText("Bank statement applied", { timeout: 25_000 });
    await progressDlg2.getByRole("button", { name: "Close" }).click();

    await expect(page.getByText("Applied").first()).toBeVisible();
    telemetry.assertClean("partial apply failure and retry");
  });

  test("post-apply workflow: assign customer to lane credit, create inline customer, move credit to board, delete preserves matched payment", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBankStatementReview(page, "pw-all-applied.csv");

    await expect(page.getByText("Applied").first()).toBeVisible();
    await expect(page.getByText("Recorded on receivable")).toBeVisible();
    await expect(page.getByText("In Bank statement lane")).toBeVisible();

    // Assign customer to lane credit row 2
    const lanePicker = page.getByLabel("Client for row 2");
    await lanePicker.click();
    const searchInput = page.getByPlaceholder(/search client/i).last();
    await expect(searchInput).toBeVisible();
    await searchInput.fill("PW Bank Alpha Traders");
    await page.getByText("PW Bank Alpha Traders", { exact: false }).last().click();
    await expect(page.getByText(/Client set to PW Bank Alpha Traders/i)).toBeVisible({ timeout: 10_000 });

    // Move lane credit row 2 to board
    await page.getByRole("checkbox", { name: "Select row 2" }).click();
    const toolbar = page.getByRole("toolbar", { name: "Actions for selected rows" });
    await toolbar.getByRole("button", { name: "Move to board" }).click();
    await expect(toolbar.getByRole("button", { name: "View on board" })).toBeVisible({ timeout: 15_000 });

    // Delete pw-all-applied.csv and verify deletion toast mentions keeping payment on existing receivable
    await toolbar.getByRole("button", { name: "Clear" }).click();
    await page.getByRole("button", { name: "Delete pw-all-applied.csv" }).click();
    const confirmDlg = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await confirmDlg.getByRole("button", { name: "Delete statement" }).click();
    await expect(page.getByText(/payment\(s\) recorded on existing receivables were kept/i)).toBeVisible({ timeout: 15_000 });
    await page.waitForURL("**/collections/bank-statements**", { timeout: 20_000 });

    await gotoBankStatementsHub(page);
    await expect(page.getByRole("link", { name: "pw-all-applied.csv" })).not.toBeVisible();

    telemetry.assertClean("post apply and delete");
  });
});
