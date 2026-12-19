import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import {
  advanceToServerPreview,
  attachTelemetry,
  commitFromReview,
  CSV_HEADER,
  csvBuffer,
  gotoPartiesPage,
  openImportWizard,
  TEST_TENANT_ID,
  uploadCsvBuffer,
} from "./helpers";
import { detUuid } from "./seed-party-import-data";

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

test.describe("03 - Commit, Step 5 Results, DB Persistence, XSS/Formula Guard, & Roundtrip", () => {
  test("(clients) commits mixed batch -> Step 5 results, preserves email on update, XSS safe, formula guard, & sale invoice lookup", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients", telemetry);

    const dialog = await openImportWizard(page, "clients", telemetry);
    const suffix = Date.now().toString().slice(-5);
    const createdName = `PW-CSVIMP-Persist-${suffix}`;
    const xssName = `PW-CSVIMP-XSS-${suffix} <img src=x onerror="window.__pwCsvXss=1">`;
    const formulaName = `=PWCSVFORMULA()`;

    await uploadCsvBuffer(
      dialog,
      "clients-commit.csv",
      csvBuffer([
        CSV_HEADER,
        // Create 1: full fields + STRN + CNIC
        `${createdName},,3520211122233,3277876123456,Registered,Punjab,+923005556677,"Plot 77, Gulberg, Lahore"`,
        // Create 2: XSS name + address
        `${xssName},3131313,,,Registered,Sindh,,<script>window.__pwCsvXss=2</script>Clifton`,
        // Create 3: Formula-guarded cell
        `'=PWCSVFORMULA(),3232323,,,Registered,Punjab,,'=1+1`,
        // Update 1: Update seeded NTN client -> must preserve email!
        `PW-CSVIMP Update NTN Client,4412345,,,Registered,Punjab,+923001112233,Committed Updated NTN Address`,
        // Skip 1: Bad phone -> forces Step 5 Results!
        `PW-CSVIMP-Skipped-${suffix},1234567,,,Registered,Punjab,03001,Bad phone`,
      ]),
    );

    await advanceToServerPreview(dialog, telemetry, "clients mixed commit preview");
    await expect(dialog).toContainText("3 to create");
    await expect(dialog).toContainText("1 to update");
    await expect(dialog).toContainText("1 to skip");

    // Step 4 Confirm wording check
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /4\./);
    await expect(dialog).toContainText(/3 to create, 1 to update, and 1 to skip/i);

    await dialog.getByRole("button", { name: /^Import$/i }).click();
    await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /5\./, {
      timeout: 30_000,
    });
    await expect(dialog).toContainText(/4 written · 1 skipped/i);
    await expect(dialog).toContainText(/Row 5/i);
    await dialog.getByRole("button", { name: /^Done$/i }).click();
    await expect(dialog).toBeHidden();

    // Verify table refreshed and XSS did NOT fire
    const xssFlag = await page.evaluate(() => (window as unknown as { __pwCsvXss?: number }).__pwCsvXss ?? 0);
    expect(xssFlag).toBe(0);

    const search = page.getByRole("searchbox", { name: /Search clients/i });
    await search.fill(createdName);
    const visibleTbody = page.locator("table:visible tbody");
    await expect(visibleTbody).toContainText(createdName);
    await expect(visibleTbody).toContainText("Plot 77, Gulberg, Lahore");

    // Verify DB formatting & email preservation directly
    const { data: persistedNew } = await sb
      .from("Party")
      .select("*")
      .eq("tenantId", TEST_TENANT_ID)
      .eq("name", createdName)
      .single();
    expect(persistedNew).toBeTruthy();
    expect(persistedNew.cnic).toBe("35202-1112223-3");
    expect(persistedNew.strn).toBe("32-77-8761-234-56");

    const { data: persistedFormula } = await sb
      .from("Party")
      .select("*")
      .eq("tenantId", TEST_TENANT_ID)
      .eq("name", formulaName)
      .single();
    expect(persistedFormula).toBeTruthy();
    expect(persistedFormula.address).toBe("=1+1");

    const { data: persistedUpdated } = await sb
      .from("Party")
      .select("*")
      .eq("id", detUuid("cust-upd-ntn"))
      .single();
    expect(persistedUpdated.address).toBe("Committed Updated NTN Address");
    expect(persistedUpdated.email).toBe("keep-my-email@example.com");

    // Export CSV -> formula cells must be guarded with leading apostrophe
    const [exportDl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Export CSV/i }).first().click(),
    ]);
    const exportedCsv = fs.readFileSync((await exportDl.path())!, "utf8");
    expect(exportedCsv).toContain("'=PWCSVFORMULA()");
    expect(exportedCsv).toContain("'=1+1");

    // Verify newly imported client appears on Sale Invoice customer picker
    await page.goto("/docs/sale_invoice/new", { waitUntil: "domcontentloaded" });
    const clientBtn = page.getByRole("button", { name: /^Client$/i }).first();
    await expect(clientBtn).toBeVisible({ timeout: 20_000 });
    await clientBtn.click();
    const pickerSearch = page.locator('input[placeholder*="Search" i]').last();
    if (await pickerSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await pickerSearch.fill(createdName);
    }
    await expect(page.getByText(createdName).first()).toBeVisible({ timeout: 15_000 });

    telemetry.assertClean("03-clients-commit-and-persist");
  });

  test("(vendors) clean all-valid commit auto-closes + toast, and Export -> Re-import roundtrip updates without creating duplicates", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors", telemetry);

    const suffix = Date.now().toString().slice(-5);
    const newVendor = `PW-CSVIMP-CleanVend-${suffix}`;

    // 1. Clean commit (0 skips) -> auto-closes modal & shows toast
    const dialog1 = await openImportWizard(page, "vendors", telemetry);
    await uploadCsvBuffer(
      dialog1,
      "clean-vendor.csv",
      csvBuffer([
        CSV_HEADER,
        `${newVendor},9090909,,,Registered,Punjab,03009990001,"Plot 9, Quaid-e-Azam Industrial Estate, Lahore"`,
      ]),
    );
    await advanceToServerPreview(dialog1);
    await expect(dialog1).toContainText("1 to create");
    await commitFromReview(dialog1, telemetry, "vendors clean commit");
    await expect(dialog1).toBeHidden({ timeout: 20_000 });
    await expect(page.locator("table:visible tbody")).toContainText(newVendor);

    // 2. Export Vendors CSV -> Re-import -> every unique row should be Update (0 creates)
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Export CSV/i }).first().click(),
    ]);
    const exported = fs.readFileSync((await dl.path())!, "utf8");

    const dialog2 = await openImportWizard(page, "vendors", telemetry);
    await uploadCsvBuffer(dialog2, "vendors-roundtrip.csv", exported);
    await advanceToServerPreview(dialog2, telemetry, "vendors roundtrip preview");
    await expect(dialog2).not.toContainText(/to create/i);
    await expect(dialog2).toContainText(/to update/i);
    await dialog2.getByRole("button", { name: /Cancel|Back/i }).first().click();

    // 3. Verify newly imported vendor appears on Purchase Invoice vendor picker
    await page.goto("/docs/purchase_invoice/new", { waitUntil: "domcontentloaded" });
    const vendorBtn = page.getByRole("button", { name: /^Vendor$/i }).first();
    await expect(vendorBtn).toBeVisible({ timeout: 20_000 });
    await vendorBtn.click();
    const pickerSearch = page.locator('input[placeholder*="Search" i]').last();
    if (await pickerSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await pickerSearch.fill(newVendor);
    }
    await expect(page.getByText(newVendor).first()).toBeVisible({ timeout: 15_000 });

    // 4. Verify the Customers import on Maintain → Clients opens cleanly
    await page.goto("/maintain/clients", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /Import CSV/i }).first().click();
    await expect(page.getByRole("button", { name: /Download template/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/matching catalog parties or items/i)).toHaveCount(0);

    telemetry.assertClean("03-vendors-clean-commit-roundtrip");
  });
});
