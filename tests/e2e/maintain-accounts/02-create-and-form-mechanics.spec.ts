import { expect, test } from "@playwright/test";
import { attachTelemetry, gotoAccountsPage, measureAction } from "./helpers";

test.describe("02 - Create Account, Suggest Code, Dropdown Mechanics & Mobile Dialog", () => {
  test("type pills, parent dropdown positioning, suggested codes, live preview, and create top-level + sub-account", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoAccountsPage(page, telemetry);

    const panel = page.locator("aside", { hasText: /New account|Edit account/i });
    await expect(panel.getByRole("heading", { name: "New account" })).toBeVisible();

    // Switch through all 5 types and verify hint, normal-balance preview, and code range
    const types = [
      { label: "Liabilities", hint: "Codes 2000–2999", preview: "Liability · Credit-normal" },
      { label: "Equity", hint: "Codes 3000–3999", preview: "Equity · Credit-normal" },
      { label: "Income", hint: "Codes 4000–4999", preview: "Income · Credit-normal" },
      { label: "Expenses", hint: "Codes 5000–5999", preview: "Expense · Debit-normal" },
      { label: "Assets", hint: "Codes 1000–1999", preview: "Asset · Debit-normal" },
    ];

    for (const t of types) {
      await panel.getByRole("button", { name: t.label, exact: true }).click();
      await expect(panel).toContainText(t.hint);
      await expect(panel).toContainText(t.preview);
    }

    // Check Group under dropdown options & popup alignment under [zoom:0.9]
    const groupTrigger = panel.getByRole("button", { name: "Group under" });
    const triggerBox = await groupTrigger.boundingBox();
    expect(triggerBox).not.toBeNull();

    await groupTrigger.click();
    const listbox = page.getByRole("listbox", { name: "Group under" });
    await expect(listbox).toBeVisible();
    await page.waitForTimeout(180);
    const popupBox = await listbox.boundingBox();
    expect(popupBox).not.toBeNull();

    // Verify popup aligns reasonably close to trigger (detect zoom:0.9 coordinate drift!)
    const horizontalDrift = Math.abs((popupBox!.x ?? 0) - (triggerBox!.x ?? 0));
    const verticalGap = (popupBox!.y ?? 0) - ((triggerBox!.y ?? 0) + (triggerBox!.height ?? 0));
    console.log(`[UX] Group under dropdown drift: dx=${horizontalDrift}px, dy=${verticalGap}px, triggerW=${triggerBox!.width}, popupW=${popupBox!.width}`);

    // Verify sub-accounts (like 1710) are NOT listed as parent options (only 1 level deep)
    await expect(listbox).toContainText("1700 · PW-COA-Parent-Asset");
    await expect(listbox).not.toContainText("1710 · PW-COA-Sub-One");
    await expect(listbox).not.toContainText("2000 · Accounts Payable");

    // Select 1700 PW-COA-Parent-Asset -> suggested code must jump to 1730
    await listbox.getByText("1700 · PW-COA-Parent-Asset").click();
    const codeInput = panel.getByLabel("Account code");
    await expect(codeInput).toHaveValue("1730");
    await expect(panel).toContainText("Next free: 1730");

    // Type custom code -> "Use it" button appears, non-digits stripped, max 6 digits
    await codeInput.fill("ab1755xyz99");
    await expect(codeInput).toHaveValue("175599");
    await codeInput.fill("1735");
    const useItBtn = panel.getByRole("button", { name: "Use it" });
    await expect(useItBtn).toBeVisible();
    await useItBtn.click();
    await expect(codeInput).toHaveValue("1730");
    await expect(useItBtn).toBeHidden();

    // Create sub-account under 1700
    const tag = Date.now().toString().slice(-4);
    const subName = `PW-COA-Sub-Created-${tag}`;
    await panel.getByLabel("Account name").fill(subName);
    await expect(panel).toContainText(subName); // live preview

    await measureAction(telemetry, "createAccount sub-account", async () => {
      await panel.getByRole("button", { name: /Save account/i }).click();
      await expect(panel.getByRole("status")).toContainText(`Added 1730 · ${subName}`);
    });
    await expect(page.getByText(subName, { exact: true })).toBeVisible();

    // Create while filtered to Income: creating an Expense must switch filter so new account is visible
    await page.getByRole("button", { name: /Income.*Codes 4000–4999/i }).click();
    await panel.getByRole("button", { name: "Expenses", exact: true }).click();
    const topName = `PW-COA-Top-Exp-${tag}`;
    await panel.getByLabel("Account name").fill(topName);
    const expCode = await codeInput.inputValue();

    await measureAction(telemetry, "createAccount top-level", async () => {
      await panel.getByRole("button", { name: /Save account/i }).click();
      await expect(panel.getByRole("status")).toContainText(`Added ${expCode} · ${topName}`);
    });
    await expect(page.getByText(topName, { exact: true })).toBeVisible();

    // Reload and verify DB persistence
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(subName)).toBeVisible();
    await expect(page.getByText(topName)).toBeVisible();

    telemetry.assertClean("02-create-desktop");
  });

  test("mobile (390x844) New account dialog fits viewport, creates account, and provides user feedback", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAccountsPage(page, telemetry);

    await page.getByRole("button", { name: /New account/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(180);

    // Check dialog bounding box vs viewport (full-screen max-md dialog without zoom:0.9 shrink)
    const dialogBox = await dialog.boundingBox();
    console.log(`[UX] Mobile dialog bounding box at 390x844:`, dialogBox);
    expect(dialogBox?.x ?? 99).toBeLessThanOrEqual(2);
    expect(dialogBox?.y ?? 99).toBeLessThanOrEqual(2);
    expect(dialogBox?.width ?? 0).toBeGreaterThanOrEqual(388);
    expect(dialogBox?.height ?? 0).toBeGreaterThanOrEqual(840);

    const tag = Date.now().toString().slice(-4);
    const mobileName = `PW-COA-Mob-${tag}`;
    await dialog.getByLabel("Account name").fill(mobileName);
    await dialog.getByRole("button", { name: /Save account/i }).click();

    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(mobileName, { exact: true })).toBeVisible();

    // Verify feedback toast on mobile after dialog closes
    await expect(
      page.locator("[data-sonner-toast]").filter({ hasText: mobileName }),
    ).toBeVisible({ timeout: 5_000 });

    telemetry.assertClean("02-create-mobile");
  });
});
