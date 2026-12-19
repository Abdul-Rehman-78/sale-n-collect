import { expect, test } from "@playwright/test";
import {
  advanceToServerPreview,
  attachTelemetry,
  CSV_HEADER,
  csvBuffer,
  gotoPartiesPage,
  openImportWizard,
  uploadCsvBuffer,
} from "./helpers";

test.describe("02 - Preview, Validation Rules, Matching & Edge Cases (Clients + Vendors)", () => {
  test("(clients) fatal parse/header/duplicate errors and Step 2 50-row cap", async ({ page }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients", telemetry);
    const dialog = await openImportWizard(page, "clients", telemetry);

    // 1. 60 rows -> Step 2 previews only 50 rows and shows truncation note
    const rows60 = [CSV_HEADER];
    for (let i = 1; i <= 60; i += 1) {
      rows60.push(`PW-CSVIMP-Cap-${i},${1000000 + i},,,Registered,Punjab,03001234567,Street ${i}`);
    }
    await uploadCsvBuffer(dialog, "sixty.csv", csvBuffer(rows60, { bom: true, crlf: true }));
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /2\./);
    await expect(dialog.locator("table tbody tr")).toHaveCount(50);
    await expect(dialog).toContainText(/Showing the first 50 rows/i);

    // 2. Back -> header-only CSV (0 data rows)
    await dialog.getByRole("button", { name: /Back/i }).click();
    await uploadCsvBuffer(dialog, "headers-only.csv", CSV_HEADER);
    await advanceToServerPreview(dialog);
    await expect(dialog).toContainText(/Nothing to import/i);
    await expect(dialog.getByRole("button", { name: /^Next$/i })).toBeDisabled();

    // 3. Back -> Duplicate NTN+name in file
    await dialog.getByRole("button", { name: /Back/i }).click();
    await dialog.getByRole("button", { name: /Back/i }).click();
    await uploadCsvBuffer(
      dialog,
      "dup-ntn-file.csv",
      csvBuffer([
        CSV_HEADER,
        "PW-CSVIMP-Same,1234567-8,,,Registered,Punjab,,Lahore",
        "PW-CSVIMP-Same,12345678,,,Registered,Punjab,,Karachi",
      ]),
    );
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.getByRole("alert")).toContainText(/Duplicate NTN and name/i, {
      timeout: 15_000,
    });

    // 4. Duplicate CNIC+name via 13-digit CNIC in NTN col on row 1 and CNIC col on row 2
    await dialog.getByRole("button", { name: /Back/i }).click();
    await uploadCsvBuffer(
      dialog,
      "dup-cnic-cross-col.csv",
      csvBuffer([
        CSV_HEADER,
        "PW-CSVIMP-SameCnic,3520212345671,,,,Punjab,,Lahore",
        "PW-CSVIMP-SameCnic,,35202-1234567-1,,,Punjab,,Karachi",
      ]),
    );
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.getByRole("alert")).toContainText(/Duplicate CNIC/i, {
      timeout: 15_000,
    });

    // 5. Duplicate blank-NTN/blank-CNIC same name in same file should NOT create duplicate records
    await dialog.getByRole("button", { name: /Back/i }).click();
    await uploadCsvBuffer(
      dialog,
      "dup-blank-file.csv",
      csvBuffer([
        CSV_HEADER,
        "PW-CSVIMP-SameBlank,,,,Registered,Punjab,,Lahore",
        "PW-CSVIMP-SameBlank,,,,Registered,Punjab,,Karachi",
      ]),
    );
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    // Either fatal error or second row skipped — must NEVER show "2 to create"
    await expect(dialog).not.toContainText(/2 to create/i, { timeout: 15_000 });

    // 6. Unclosed quote error on Step 1 -> Step 2
    if (await dialog.locator('[aria-current="step"]').getAttribute("aria-label").then((v) => v?.includes("3."))) {
      await dialog.getByRole("button", { name: /Back/i }).click();
    }
    await dialog.getByRole("button", { name: /Back/i }).click();
    await uploadCsvBuffer(
      dialog,
      "unclosed-quote.csv",
      `${CSV_HEADER}\n"Unclosed Co,1234567,,,Registered,Punjab,,Lahore`,
    );
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.getByRole("alert")).toContainText(/Could not/i);

    telemetry.assertClean("02-clients-fatal-and-caps");
  });

  test("(clients) trailing blank newline, row-level validation, matching, DB duplicates, and sandbox protection", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "clients", telemetry);
    const dialog = await openImportWizard(page, "clients", telemetry);

    const lines = [
      CSV_HEADER,
      // Row 1: Create new client with quotes, commas, CNIC in NTN col, +966 Saudi phone
      `"PW-CSVIMP-NewA, ""Pvt""",3520299887761,,3277876543210,,Punjab,+966501234567,"Plot 1, Lahore"`,
      // Row 2: Create sharing NTN with another new client (allowed!)
      `PW-CSVIMP-ShareNtn-1,9192939,,,Registered,Sindh,03001234567,Karachi`,
      `PW-CSVIMP-ShareNtn-2,9192939,,,Registered,Sindh,03007654321,Karachi`,
      // Row 4: Update seeded NTN client (4412345 matched against stored 4412345-8)
      `PW-CSVIMP Update NTN Client,4412345,,,Registered,Punjab,+923001112233,New NTN Address`,
      // Row 5: Update seeded CNIC client (digits matched against formatted)
      `PW-CSVIMP Update CNIC Client,,3520276543211,,,Sindh,03002223344,New CNIC Address`,
      // Row 6: Update seeded blank-tax client
      `PW-CSVIMP Update BlankTax Client,,,,Registered,Punjab,,New BlankTax Address`,
      // Row 7: Cross-kind isolation: matches seeded VENDOR PW-CSVIMP Alpha Vendor / SharedParty -> should CREATE customer!
      `PW-CSVIMP Alpha Vendor,K554433-2,,,Registered,Khyber Pakhtunkhwa,,Peshawar`,
      // Row 8: Skip - missing name
      `,1234567,,,Registered,Punjab,,No Name`,
      // Row 9: Skip - invalid NTN
      `PW-CSVIMP-BadNtn,123,,,Registered,Punjab,,Lahore`,
      // Row 10: Skip - invalid CNIC
      `PW-CSVIMP-BadCnic,,12345,,Unregistered,Punjab,,Lahore`,
      // Row 11: Skip - invalid STRN
      `PW-CSVIMP-BadStrn,1234567,,STRN-BAD,Registered,Punjab,,Lahore`,
      // Row 12: Skip - invalid registration
      `PW-CSVIMP-BadReg,1234567,,,Active,Punjab,,Lahore`,
      // Row 13: Skip - invalid phone
      `PW-CSVIMP-BadPhone,1234567,,,Registered,Punjab,030012,Lahore`,
      // Row 14: Skip - DB duplicate name (seeded x2) -> reason must clearly indicate catalog/directory, not "in file"
      `PW-CSVIMP DupName Client,,,,Registered,Punjab,,Lahore`,
      // Row 15: Skip - DB duplicate NTN (seeded x2)
      `PW-CSVIMP DupNTN Client,6611223,,,Registered,Punjab,,Lahore`,
      // Row 16: Skip - FBR sandbox fixture buyer name
      `FERTILIZER MANUFAC IRS NEW,2046004,,3277876123456,Registered,Sindh,,Karachi`,
      // Trailing empty line (should be ignored, NOT counted as phantom skipped row!)
      "",
    ];

    await uploadCsvBuffer(dialog, "clients-edge.csv", csvBuffer(lines, { bom: true, crlf: true }));
    await advanceToServerPreview(dialog, telemetry, "clients mixed preview");

    // 4 creates (Rows 1,2,3,7), 3 updates (Rows 4,5,6), 9 skips (Rows 8..16 — NO phantom row 17!)
    await expect(dialog).toContainText("4 to create");
    await expect(dialog).toContainText("3 to update");
    await expect(dialog).toContainText("9 to skip");

    // DB duplicates must not falsely say "in file"
    const dupNameRow = dialog.locator("tbody tr", { hasText: "PW-CSVIMP DupName Client" });
    await expect(dupNameRow).toContainText(/Skip/i);
    await expect(dupNameRow).not.toContainText(/in file/i);

    const dupNtnRow = dialog.locator("tbody tr", { hasText: "PW-CSVIMP DupNTN Client" });
    await expect(dupNtnRow).toContainText(/Skip/i);
    await expect(dupNtnRow).not.toContainText(/in file/i);

    // Sandbox fixture skipped
    await expect(dialog.locator("tbody tr", { hasText: "FERTILIZER MANUFAC IRS NEW" })).toContainText(
      /Sandbox fixture/i,
    );

    await dialog.getByRole("button", { name: /Cancel|Back/i }).first().click();
    telemetry.assertClean("02-clients-review-matching");
  });

  test("(vendors) validation, alpha-NTN matching, DB duplicate CNIC, and cross-kind isolation", async ({
    page,
  }) => {
    const telemetry = attachTelemetry(page);
    await gotoPartiesPage(page, "vendors", telemetry);
    const dialog = await openImportWizard(page, "vendors", telemetry);

    const lines = [
      CSV_HEADER,
      // Row 1: Create new vendor
      `PW-CSVIMP-VendNew,8811223,,,Registered,Balochistan,03451234567,Quetta`,
      // Row 2: Update seeded vendor by NTN
      `PW-CSVIMP Update NTN Vendor,5512345-8,,,Registered,Punjab,03211112233,Updated Vendor Addr`,
      // Row 3: Update seeded Alpha NTN vendor (stored K554433-2, tested lowercase k554433-2 + kpk alias)
      `PW-CSVIMP Alpha Vendor,k554433-2,,,Registered,kpk,,Updated Alpha Addr`,
      // Row 4: Cross-kind isolation: matches seeded CUSTOMER PW-CSVIMP Update NTN Client -> CREATE vendor!
      `PW-CSVIMP Update NTN Client,4412345,,,Registered,Punjab,,Vendor Side Addr`,
      // Row 5: DB duplicate CNIC vendor (seeded x2)
      `PW-CSVIMP DupCNIC Vendor,,6110112345671,,,Islamabad Capital Territory,,Islamabad`,
      // Row 6: Skip on invalid phone
      `PW-CSVIMP-VendBadPhone,7766554,,,Registered,Punjab,abc123,Lahore`,
      // Row 7: Skip on unrecognized province
      `PW-CSVIMP-VendBadProv,7766559,,,Registered,Atlantis,03001234567,Lahore`,
    ];

    await uploadCsvBuffer(dialog, "vendors-edge.csv", csvBuffer(lines));
    await advanceToServerPreview(dialog, telemetry, "vendors mixed preview");

    await expect(dialog).toContainText("2 to create");
    await expect(dialog).toContainText("2 to update");
    await expect(dialog).toContainText("3 to skip");
    await expect(dialog.locator("tbody tr", { hasText: "PW-CSVIMP DupCNIC Vendor" })).not.toContainText(
      /in file/i,
    );
    await expect(dialog.locator("tbody tr", { hasText: "PW-CSVIMP-VendBadProv" })).toContainText(
      /province/i,
    );

    telemetry.assertClean("02-vendors-review-matching");
  });
});
