-- Registers the backup generation bill as a platform invoice template so company template
-- configuration (TenantTemplateConfig) can reference it. Superadmin grants it per company.

INSERT INTO public."PlatformTemplate" (
  id, channel, module, category, name, description, "grantPolicy", "companyEditable",
  "metaTemplateName", variables, definition, "sortOrder", "isActive"
)
VALUES (
  'inv_fbr_backup_generation_bill',
  'invoice',
  'sales',
  'fbr_utility_bill',
  'Backup Generation Bill',
  'FBR sales invoice for backup generation charges: tenant and outlet, meter readings, tax breakdown, advance, due dates, bank accounts and three printed copies.',
  'explicit_grant',
  true,
  NULL,
  '["doc_number","doc_date","doc_due_date","billing_period","reading_date","fbr_invoice_no","meter_no","meter_type","previous_reading","current_reading","consumed_units","buyer_name","buyer_cnic_or_ntn","buyer_address","tariff_category","seller_name","seller_ntn","seller_address"]'::jsonb,
  '{"dueDays":15,"heading":"BACKUP GENERATION BILL","templateKey":"utility_bill","sellerLogo":"logo-lake-city.png","lateSurchargePercent":10,"electricity":{"uom":"Unit","rate":57.97,"hsCode":"2716.0000","taxRate":18,"description":"Electricity"},"bankAccounts":[{"iban":"PK19BAHL5001186503088401","bankName":"Bank Al Habib","accountNo":"5001-1865-0308-8401-7","branchCode":"5001","accountTitle":"CDC - Trustee Lake City Mall Islamic Rental REIT"}],"complaintEmails":["qazal@thelakecity.com.pk","faizan@thelakecity.com.pk"],"customerServicePhones":["0308-4449696 · 0317-4215794"],"payment":{"note":"Please share deposit slip / ATM slip / Internet banking screen shot on Emails mentioned above","disclaimer":"Lake City Mall Islamic Rental REIT and its Management has no nexus whatsoever with the attach advertisement (if any), hence can not be held responsible for any claim"}}'::jsonb,
  307,
  true
)
ON CONFLICT (id) DO NOTHING;
