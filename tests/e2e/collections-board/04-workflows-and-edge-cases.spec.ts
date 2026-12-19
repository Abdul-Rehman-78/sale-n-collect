import { expect, test } from "@playwright/test";
import { attachTelemetry, cardByRef, gotoBoard, measureMs, openCardMenu } from "./helpers";

test.describe("Collection Board — Workflows, Drag-Drop & Edge Cases", () => {
  test("Attention needed -> Add details flow & state leak edge case between cards", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    await page.getByLabel(/search collections/i).fill("PW-BOARD-ATTN");
    const cardAll = cardByRef(page, "PW-BOARD-ATTN-ALL");
    const cardPartial = cardByRef(page, "PW-BOARD-ATTN-DUE");
    await expect(cardAll).toBeVisible();
    await expect(cardPartial).toBeVisible();

    // Verify both sit in Attention needed
    const attnCol = page.locator('[data-board-status="attention"]');
    await expect(attnCol.locator("article", { hasText: "PW-BOARD-ATTN-ALL" })).toBeVisible();
    await expect(attnCol.locator("article", { hasText: "PW-BOARD-ATTN-DUE" })).toBeVisible();

    // Edge case: verify dragging Attention needed card to Pending is blocked
    const menuAll = await openCardMenu(page, "PW-BOARD-ATTN-ALL");
    const pendingItem = menuAll.getByRole("menuitem", { name: "Pending" });
    await expect(pendingItem).toBeDisabled();
    await page.keyboard.press("Escape");

    // Open Add details on PW-BOARD-ATTN-DUE (only due date should be asked!)
    await cardPartial.getByRole("button", { name: /add details/i }).click();
    let dialog = page.getByRole("dialog", { name: /add missing details/i });
    await expect(dialog).toContainText("Add missing details");
    await expect(dialog.getByLabel(/email/i)).toHaveCount(0);
    await expect(dialog.getByLabel(/whatsapp phone/i)).toHaveCount(0);

    // Edge case: Submitting without selecting due date should NOT crash and should show validation error
    await dialog.getByRole("button", { name: "Save details" }).click();
    await expect(dialog.getByRole("alert")).toContainText(/due date/i);

    // Fill due date using DatePickerField
    const dateBtn = dialog.locator("#missing-due-date").first();
    await dateBtn.click();
    await page.locator(".grid.grid-cols-7 button").filter({ hasText: /^15$/ }).first().click();
    const { ms: saveDetailsMs } = await measureMs("Save missing details", async () => {
      await dialog.getByRole("button", { name: "Save details" }).click();
      await expect(dialog).not.toBeVisible({ timeout: 15_000 });
    });
    expect(saveDetailsMs).toBeLessThan(8000);

    // Card should automatically move out of Attention needed -> Pending!
    await expect(page.locator('[data-board-status="pending"] article', { hasText: "PW-BOARD-ATTN-DUE" })).toBeVisible({ timeout: 15_000 });

    // Now open Add details on PW-BOARD-ATTN-ALL — test state leak bug!
    // Email, phone, dueDate should all start empty (not leaked from previous dialog)
    await cardAll.getByRole("button", { name: /add details/i }).click();
    dialog = page.getByRole("dialog", { name: /add missing details/i });
    await expect(dialog.getByLabel(/email/i)).toHaveValue("");
    await expect(dialog.getByLabel(/whatsapp phone/i)).toHaveValue("");

    // Invalid phone & invalid email validation
    await dialog.getByLabel(/email/i).fill("bad@domain.com");
    await dialog.getByLabel(/whatsapp phone/i).fill("12345");
    await dialog.locator("#missing-due-date").first().click();
    await page.locator(".grid.grid-cols-7 button").filter({ hasText: /^15$/ }).first().click();
    await dialog.getByRole("button", { name: "Save details" }).click();
    await expect(dialog.getByRole("alert")).toContainText(/pakistan mobile|03xx|phone/i);

    await dialog.getByLabel(/whatsapp phone/i).fill("03001234567");
    await dialog.getByRole("button", { name: "Save details" }).click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-board-status="pending"] article', { hasText: "PW-BOARD-ATTN-ALL" })).toBeVisible({ timeout: 15_000 });

    telemetry.assertClean("attention needed flow");
  });

  test("Pending -> Generate invoice -> Invoice Ready -> Send dialog & Mark sent manually", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    await page.getByLabel(/search collections/i).fill("PW-BOARD-PEND-1");
    const card = cardByRef(page, "PW-BOARD-PEND-1");
    await expect(card).toBeVisible();

    // Try moving Pending -> Invoice Ready via Move menu: should trigger GenerateInvoiceDialog!
    const menu = await openCardMenu(page, "PW-BOARD-PEND-1");
    await menu.getByRole("menuitem", { name: "Invoice Ready" }).click();
    const genDialog = page.getByRole("dialog");
    await expect(genDialog).toContainText("Generate invoice");

    // Wait for template dropdown to finish loading
    const generateBtn = genDialog.getByRole("button", { name: /^Generate$/ });
    await expect(generateBtn).toBeEnabled({ timeout: 15_000 });
    const { ms: genMs } = await measureMs("Generate single invoice from board", async () => {
      await generateBtn.click();
      await expect(genDialog).not.toBeVisible({ timeout: 20_000 });
    });
    expect(genMs).toBeLessThan(12_000);

    // Card should now be in Invoice Ready with primary button "Send invoice"
    const invCol = page.locator('[data-board-status="invoiced"]');
    const movedCard = invCol.locator("article", { hasText: "PW-BOARD-PEND-1" });
    await expect(movedCard).toBeVisible({ timeout: 15_000 });
    await expect(movedCard.getByRole("button", { name: /send invoice/i })).toBeVisible();

    // Try moving Invoice Ready -> Sent via menu -> triggers Mark sent manually!
    const menu2 = await openCardMenu(page, "PW-BOARD-PEND-1");
    await menu2.getByRole("menuitem", { name: "Sent" }).click();
    const reasonDialog = page.getByRole("dialog");
    await expect(reasonDialog).toContainText("Mark sent manually");
    const continueBtn = reasonDialog.getByRole("button", { name: "Continue" });
    await expect(continueBtn).toBeDisabled();

    // Whitespace-only reason keeps Continue disabled
    await reasonDialog.getByPlaceholder("Explain this change…").fill("   ");
    await expect(continueBtn).toBeDisabled();

    // Test "Send invoice instead" switch!
    const { ms: sendOpenMs } = await measureMs("Switch from Mark sent manually -> Send invoice dialog", async () => {
      await reasonDialog.getByRole("button", { name: "Send invoice instead" }).click();
      await expect(page.getByRole("dialog")).toContainText("Send invoice");
    });
    console.log(`[TIMING] Open SendInvoiceDialog (single): ${sendOpenMs}ms`);
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

    // Now actually mark sent manually with a reason
    const menu3 = await openCardMenu(page, "PW-BOARD-PEND-1");
    await menu3.getByRole("menuitem", { name: "Sent" }).click();
    const reasonDialog2 = page.getByRole("dialog");
    await reasonDialog2.getByPlaceholder("Explain this change…").fill("Hand-delivered printed copy to Tariq");
    const { ms: moveSentMs } = await measureMs("Move Invoice Ready -> Sent manually", async () => {
      await reasonDialog2.getByRole("button", { name: "Continue" }).click();
      await expect(reasonDialog2).not.toBeVisible({ timeout: 15_000 });
    });
    expect(moveSentMs).toBeLessThan(8000);
    await expect(page.locator('[data-board-status="sent"] article', { hasText: "PW-BOARD-PEND-1" })).toBeVisible({ timeout: 15_000 });

    // Multi-invoice merge picker check on PW-BOARD-INV-M1
    await page.getByLabel(/search collections/i).fill("PW-BOARD-INV-M1");
    const multiCard = cardByRef(page, "PW-BOARD-INV-M1");
    await expect(multiCard).toBeVisible();
    const { ms: multiSendMs } = await measureMs("Open SendInvoiceDialog (multi-invoice party merge check)", async () => {
      await multiCard.getByRole("button", { name: /send invoice/i }).click();
      const sendDialog = page.getByRole("dialog");
      await expect(sendDialog).toContainText("Pending invoices");
      await expect(sendDialog).toContainText("COL-PW-M1");
      await expect(sendDialog).toContainText("COL-PW-M2");
    });
    console.log(`[TIMING] Open SendInvoiceDialog with merge candidates: ${multiSendMs}ms`);
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

    telemetry.assertClean("generate & send flow");
  });

  test("Partial & Full Payment validation, status transitions, and Paid immutability", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    await page.getByLabel(/search collections/i).fill("PW-BOARD-SENT-1");
    const sentCard = cardByRef(page, "PW-BOARD-SENT-1");
    await expect(sentCard).toBeVisible();

    // Open Record payment
    await sentCard.getByRole("button", { name: /record payment/i }).click();
    const payDialog = page.getByRole("dialog");
    await expect(payDialog).toContainText("Mark as paid");

    const amountInput = payDialog.locator("#confirm-payment-amount-" + (await payDialog.locator('input[id^="confirm-payment-amount-"]').getAttribute("id"))?.replace("confirm-payment-amount-", ""));
    const confirmBtn = payDialog.getByRole("button", { name: "Confirm payment" });

    // Edge case 1: Over-outstanding amount -> validation error, button disabled
    await amountInput.fill("25000");
    await expect(payDialog).toContainText(/Cannot exceed PKR 20,000/i);
    await expect(confirmBtn).toBeDisabled();

    // Edge case 2: Zero amount -> validation error, button disabled
    await amountInput.fill("0");
    await expect(payDialog).toContainText(/greater than zero/i);
    await expect(confirmBtn).toBeDisabled();

    // Edge case 3: Payment method toggle hides/shows bank destination dropdown
    const methodBtn = payDialog.getByRole("button", { name: "Payment method" });
    await methodBtn.click();
    await page.getByRole("option", { name: "Cash" }).click();
    await expect(payDialog.getByRole("button", { name: "Bank transfer destination" })).toHaveCount(0);

    // Record partial payment of 7,500 out of 20,000
    await amountInput.fill("7500");
    await payDialog.getByPlaceholder("Txn or cheque no").fill("PW-CASH-01");
    const { ms: partialPayMs } = await measureMs("Record partial payment", async () => {
      await confirmBtn.click();
      await expect(payDialog).not.toBeVisible({ timeout: 20_000 });
    });
    expect(partialPayMs).toBeLessThan(10_000);

    // Card should now be in Under Process with Rs 12,500 outstanding
    const procCard = page.locator('[data-board-status="in_process"] article', { hasText: "PW-BOARD-SENT-1" });
    await expect(procCard).toBeVisible({ timeout: 15_000 });
    await expect(procCard).toContainText("12,500");

    // Record remaining 12,500 -> moves to Paid
    await procCard.getByRole("button", { name: /record payment/i }).click();
    const payDialog2 = page.getByRole("dialog");
    await expect(payDialog2).toContainText("Outstanding PKR 12,500");
    await payDialog2.getByRole("button", { name: "Confirm payment" }).click();
    await expect(payDialog2).not.toBeVisible({ timeout: 20_000 });

    const paidCard = page.locator('[data-board-status="paid"] article', { hasText: "PW-BOARD-SENT-1" });
    await expect(paidCard).toBeVisible({ timeout: 15_000 });
    await expect(paidCard).toContainText("20,000");

    // Verify Paid immutability: Move menu disables open stages, enables Disputed
    const paidMenu = await openCardMenu(page, "PW-BOARD-SENT-1");
    await expect(paidMenu.getByRole("menuitem", { name: "Pending" })).toBeDisabled();
    await expect(paidMenu.getByRole("menuitem", { name: "Under Process" })).toBeDisabled();
    await expect(paidMenu.getByRole("menuitem", { name: "Disputed" })).toBeEnabled();
    await page.keyboard.press("Escape");

    telemetry.assertClean("payment flow");
  });

  test("Disputed -> Reopen, Drag-and-Drop between columns, and Bank Statement card constraints", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoBoard(page);

    // 1. Reopen Disputed card -> Pending
    await page.getByLabel(/search collections/i).fill("PW-BOARD-DISP-1");
    const dispMenu = await openCardMenu(page, "PW-BOARD-DISP-1");
    await dispMenu.getByRole("menuitem", { name: "Pending" }).click();
    const reasonDialog = page.getByRole("dialog");
    await expect(reasonDialog).toContainText("Reason required");
    await reasonDialog.getByPlaceholder("Explain this change…").fill("Resolved rate dispute with Farhan");
    await reasonDialog.getByRole("button", { name: "Continue" }).click();
    await expect(reasonDialog).not.toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-board-status="pending"] article', { hasText: "PW-BOARD-DISP-1" })).toBeVisible({ timeout: 15_000 });

    // 2. Drag & drop PW-BOARD-PEND-2 from Pending -> Under Process using handle
    await page.getByLabel(/search collections/i).fill("PW-BOARD-PEND-2");
    // Position board so both Pending's handle and Under Process sit inside the non-autoscroll viewport zone
    const scroller = page.getByRole("region", { name: "Collection board columns" });
    await scroller.evaluate((el) => { el.scrollLeft = 180; });
    const pendCard = cardByRef(page, "PW-BOARD-PEND-2");
    const handle = pendCard.locator(".collections-board-card-handle");
    const targetCol = page.locator('[data-board-status="in_process"]');
    await expect(handle).toBeVisible();

    const hBox = await handle.boundingBox();
    const tBox = await targetCol.boundingBox();
    expect(hBox && tBox).toBeTruthy();

    await page.mouse.move(hBox!.x + hBox!.width / 2, hBox!.y + hBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(hBox!.x + hBox!.width / 2 + 12, hBox!.y + hBox!.height / 2 + 8, { steps: 3 });
    await page.mouse.move(tBox!.x + tBox!.width / 2, tBox!.y + 150, { steps: 12 });
    await page.waitForTimeout(100);
    // Target column should show drop highlight and dragging must not select page text
    await expect(targetCol).toHaveAttribute("data-drop-target", "true");
    const selectedDuringDrag = await page.evaluate(() => window.getSelection()?.toString() ?? "");
    expect(selectedDuringDrag).toBe("");
    await page.mouse.up();

    await expect(targetCol.locator("article", { hasText: "PW-BOARD-PEND-2" })).toBeVisible({ timeout: 15_000 });

    // 3. Check Bank statement debit card constraints!
    await page.getByLabel(/search collections/i).fill("");
    const debitCol = page.locator('[data-board-status="c_s25dbq"]');
    if (await debitCol.count()) {
      const firstDebit = debitCol.locator("article").first();
      if (await firstDebit.count()) {
        const ref = await firstDebit.locator("p").nth(1).innerText();
        const debitMenu = await openCardMenu(page, ref.trim());
        // Should a Bank statement debit (Paid out expense) be allowed to move to Paid (customer payments)?!
        const paidItem = debitMenu.getByRole("menuitem", { name: "Paid" });
        const isPaidDisabled = await paidItem.isDisabled();
        console.log(`[UX/LOGIC CHECK] Bank statement debit card (${ref}) -> Paid disabled=${isPaidDisabled}`);
        expect(isPaidDisabled, "Bank statement debit (Paid out) should NOT be movable into Paid column").toBe(true);
        await page.keyboard.press("Escape");
      }
    }

    telemetry.assertClean("disputed, drag-drop & bank cards");
  });
});
