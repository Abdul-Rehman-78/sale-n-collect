import { describe, expect, it } from "vitest";
import {
  BACKUP_BILL_TEMPLATE_ID,
  billDefaultConfigFor,
  isBackupBillTemplateId,
  isBillTemplateId,
  utilityBillConfigFrom,
} from "@/lib/invoice-templates/utility-bill/config";
import { normalizeUtilityBillSettings, utilityBillSettingsInputFrom } from "@/lib/invoice-templates/utility-bill/settings";
import { BACKUP_BILL_CARD_DEFAULTS } from "@/lib/invoice-templates/utility-bill/backup-bill-defaults";
import { BACKUP_BILL_MANIFEST, billAssetBaseFor, billManifestFor } from "@/lib/invoice-templates/utility-bill/manifest";
import { renderBackupBillSampleHtml } from "@/lib/invoice-templates/utility-bill/sample";

describe("backup generation bill", () => {
  it("is registered as a bill template with its own manifest and assets", () => {
    expect(BACKUP_BILL_TEMPLATE_ID).toBe("inv_fbr_backup_generation_bill");
    expect(isBillTemplateId(BACKUP_BILL_TEMPLATE_ID)).toBe(true);
    expect(isBackupBillTemplateId(BACKUP_BILL_TEMPLATE_ID)).toBe(true);
    expect(billManifestFor(BACKUP_BILL_TEMPLATE_ID)).toBe(BACKUP_BILL_MANIFEST);
    expect(billAssetBaseFor(BACKUP_BILL_TEMPLATE_ID)).toBe("/invoice-templates/inv_fbr_backup_generation_bill/assets");
    expect(BACKUP_BILL_MANIFEST.key).toBe(BACKUP_BILL_TEMPLATE_ID);
  });

  it("renders the three copies with the sample figures and no unfilled placeholders", () => {
    const html = renderBackupBillSampleHtml();
    expect(html).toContain("Back up Generation Bill");
    expect(html).toContain('aria-label="Customer Copy"');
    expect(html).toContain('aria-label="Bank Copy"');
    expect(html).toContain('aria-label="Office Copy"');
    expect(html).toContain("REIT-11226");
    expect(html).toContain("MALIK &amp; AZ LLP");
    expect(html).toContain("201803163405");
    expect(html).toContain("305,174");
    expect(html).toContain("Security Emergency");
    expect(html).not.toMatch(/\{\{[^}]*\}\}/);
  });

  it("marks the sheet as the print-ready root the PDF renderer waits for", () => {
    // Chromium waits for [data-invoice-print] or main.sheet before printing; without it the PDF download fails.
    const html = renderBackupBillSampleHtml();
    expect(html).toMatch(/<[a-z]+[^>]*\sdata-invoice-print[\s>]/);
  });

  it("prints the sample logos from the template's own assets folder", () => {
    const html = renderBackupBillSampleHtml();
    expect(html).toContain("/invoice-templates/inv_fbr_backup_generation_bill/assets/logo-fbr.png");
    expect(html).toContain("/invoice-templates/inv_fbr_backup_generation_bill/assets/bank-stamp.png");
  });

  it("keeps the default card text when none is saved", () => {
    const config = utilityBillConfigFrom(null, BACKUP_BILL_TEMPLATE_ID);
    expect(config.card.securityTitle).toBe(BACKUP_BILL_CARD_DEFAULTS.securityTitle);
    expect(config.card.urduHeading).toBe("ضروری ہدایات");
  });

  it("uses a saved card field and keeps defaults for the rest", () => {
    const config = utilityBillConfigFrom({ card: { securityTitle: "Power Desk" } }, BACKUP_BILL_TEMPLATE_ID);
    expect(config.card.securityTitle).toBe("Power Desk");
    expect(config.card.securityEmail).toBe(BACKUP_BILL_CARD_DEFAULTS.securityEmail);
  });

  it("validates card text on save and rejects over-long fields", () => {
    const base = utilityBillSettingsInputFrom(billDefaultConfigFor(BACKUP_BILL_TEMPLATE_ID));
    const ok = normalizeUtilityBillSettings(base, BACKUP_BILL_TEMPLATE_ID);
    expect(ok.ok).toBe(true);
    const tooLong = normalizeUtilityBillSettings({ ...base, card: { ...base.card, securityTitle: "x".repeat(201) } }, BACKUP_BILL_TEMPLATE_ID);
    expect(tooLong.ok).toBe(false);
  });
});
