import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoAccountsPage, measureAction } from "./helpers";

test.describe("03 - Edit Account, System Locks, Hierarchy Guards & Delete Edge Cases", () => {
  test("edit regular account, focus check after menu close, move parent, cancel edit, and system account lock", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    const panel = page.locator("aside", { hasText: /New account|Edit account/i });

    // 1. Open Edit on 1890 PW-COA-Deletable-Leaf
    await page.getByRole("button", { name: "Actions for PW-COA-Deletable-Leaf" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();

    await expect(panel.getByRole("heading", { name: "Edit account" })).toBeVisible();
    const nameInput = panel.getByLabel("Account name");
    await expect(nameInput).toHaveValue("PW-COA-Deletable-Leaf");

    // Wait 250ms for menu close animation/focus restoration and check if input actually kept focus!
    await page.waitForTimeout(250);
    const focusedDataAttr = await page.evaluate(() =>
      document.activeElement?.hasAttribute("data-account-name"),
    );
    console.log(`[UX] Name input retains focus after DropdownMenu Edit click: ${focusedDataAttr}`);
    expect(focusedDataAttr).toBe(true);

    // Cancel edit restores New account
    await panel.getByRole("button", { name: "Cancel edit" }).click();
    await expect(panel.getByRole("heading", { name: "New account" })).toBeVisible();
    await expect(nameInput).toHaveValue("");

    // 2. Edit PW-COA-Sub-Two: rename & move to Top level, then verify persistence
    await page.getByRole("button", { name: "Actions for PW-COA-Sub-Two" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await nameInput.fill("PW-COA-Sub-Two-Moved");
    await panel.getByRole("button", { name: "Group under" }).click();
    await page.getByRole("listbox", { name: "Group under" }).getByText("Top level").click();
    await panel.getByLabel("Account code").fill("1725");

    await measureAction(telemetry, "updateAccount move to top level", async () => {
      await panel.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Account updated")).toBeVisible();
    });

    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#main-content").getByText("PW-COA-Sub-Two-Moved")).toBeVisible();

    // Move it back under 1700 so fixtures stay consistent
    await page.getByRole("button", { name: "Actions for PW-COA-Sub-Two-Moved" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await nameInput.fill("PW-COA-Sub-Two");
    await panel.getByRole("button", { name: "Group under" }).click();
    await page.getByRole("listbox", { name: "Group under" }).getByText("1700 · PW-COA-Parent-Asset").click();
    await panel.getByLabel("Account code").fill("1720");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Account updated")).toBeVisible();

    // 3. Edit parent with sub-accounts (1700 PW-COA-Parent-Asset) -> type change disabled with helper explanation
    await page.getByRole("button", { name: "Actions for PW-COA-Parent-Asset" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(panel.getByRole("button", { name: "Expenses", exact: true })).toBeDisabled();
    await expect(panel).toContainText(/Move or delete its sub-accounts before changing the type/i);
    await panel.getByRole("button", { name: "Cancel edit" }).click();

    // 4. System account (1000 Cash in Hand): Delete disabled, only name editable
    await page.getByRole("button", { name: "Actions for Cash in Hand" }).click();
    const deleteSysItem = page.getByRole("menuitem", { name: /Delete \(system\)/i });
    await expect(deleteSysItem).toBeDisabled();
    await page.getByRole("menuitem", { name: "Edit" }).click();

    await expect(panel.getByRole("button", { name: "Liabilities", exact: true })).toBeDisabled();
    await expect(panel.getByRole("button", { name: "Group under" })).toBeDisabled();
    await expect(panel.getByLabel("Account code")).toBeDisabled();
    await expect(panel).toContainText(/only the name can change/i);

    await nameInput.fill("Cash in Hand Test");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Cash in Hand Test")).toBeVisible();

    // Restore original name immediately
    await page.getByRole("button", { name: "Actions for Cash in Hand Test" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await nameInput.fill("Cash in Hand");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Cash in Hand", { exact: true })).toBeVisible();

    telemetry.assertClean("03-edit");
  });

  test("delete edge cases: cancel confirm, parent with subs, journal-locked, bank-linked, and valid leaf delete", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    // 1. Delete cancel leaves account intact
    await page.getByRole("button", { name: "Actions for PW-COA-Deletable-Leaf" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("PW-COA-Deletable-Leaf")).toBeVisible();

    // 2. Delete parent with sub-accounts -> blocked with descriptive error
    await page.getByRole("button", { name: "Actions for PW-COA-Parent-Asset" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await dialog.getByRole("button", { name: "Delete account" }).click();
    await expect(
      page.getByText("Delete or move this account’s sub-accounts first."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("PW-COA-Parent-Asset")).toBeVisible();

    // 3. Delete account with JournalLine -> blocked
    await page.getByRole("button", { name: "Actions for PW-COA-Journal-Locked" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await dialog.getByRole("button", { name: "Delete account" }).click();
    await expect(
      page.getByText("This account already has journal entries, so it cannot be deleted."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("PW-COA-Journal-Locked")).toBeVisible();

    // 4. Delete account linked to Bank -> blocked
    await page.getByRole("button", { name: "Actions for PW-COA-Bank-Linked" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await dialog.getByRole("button", { name: "Delete account" }).click();
    await expect(
      page.getByText("A bank account is linked to this account."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("PW-COA-Bank-Linked")).toBeVisible();

    // 5. Delete valid leaf account 1890 -> succeeds and persists across reload
    await page.getByRole("button", { name: "Actions for PW-COA-Deletable-Leaf" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await measureAction(telemetry, "deleteAccount valid leaf", async () => {
      await dialog.getByRole("button", { name: "Delete account" }).click();
      await expect(page.getByText("Deleted 1890 · PW-COA-Deletable-Leaf")).toBeVisible({
        timeout: 15_000,
      });
    });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("PW-COA-Deletable-Leaf")).toHaveCount(0);

    telemetry.assertClean("03-delete");
  });
});
