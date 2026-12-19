/**
 * Default card text of the backup generation bill (the designed invoice). These values print when
 * a company has not set its own. Companies can change them from Print Formats once that editor is
 * wired (see the backup bill settings).
 *
 * Pure: no DB or React imports, so the server render and the preview share it.
 */

export type BackupBillCardText = {
  securityTitle: string;
  securityPhones: string;
  securityHours: string;
  securityEmail: string;
  customerTitle: string;
  billingLine: string;
};

export type BackupBillPrintText = {
  urduHeading: string;
  urduNotice: string;
};

export const BACKUP_BILL_CARD_DEFAULTS: BackupBillCardText = {
  securityTitle: "Security Emergency",
  securityPhones: "0323-4256147 · 0423-5139711",
  securityHours: "(9:00 AM to 5:00 PM, except Sundays)",
  securityEmail: "Ateeq.aslam@thelakecity.com.pk",
  customerTitle: "Customer Services",
  billingLine: "For Billing · Phone: 111-000-096 · Ext-157",
};

export const BACKUP_BILL_PRINT_DEFAULTS: BackupBillPrintText = {
  urduHeading: "ضروری ہدایات",
  urduNotice:
    "- ہر ماہ کی 15 تاریخ تک چالان جمع نہ ہونے کی صورت میں کنکشن منقطع کر دیا جائے گا۔ اور بحالی کے لیے ری کنکشن (RCC) ادا کرنا پڑے گا۔ اگر آپ کو چالان پانچ (5) تاریخ تک موصول نہ ہو تو کسٹمر سروس سے رابطہ کریں۔",
};
