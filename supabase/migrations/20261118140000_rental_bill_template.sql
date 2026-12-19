-- Monthly rental bill: registers inv_fbr_rental_bill as an explicit-grant invoice template.
--
-- Same bill engine as the electricity bill (inv_fbr_utility_bill), without meter readings and
-- with no sales tax. The property number is optional and kept on the customer record
-- (Party.houseNo). Companies still override the defaults through TenantTemplateConfig.
-- Not applied automatically: apply to the dev Supabase project before enabling it for a company.

INSERT INTO "PlatformTemplate" (
  "id", "channel", "module", "category", "name", "description",
  "grantPolicy", "companyEditable", "metaTemplateName", "variables", "definition", "sortOrder"
) VALUES (
  'inv_fbr_rental_bill', 'invoice', 'sales', 'fbr_utility_bill', 'Monthly Rental Bill',
  'FBR sales invoice for monthly rent: optional property number, due date, arrears, late surcharge and bank accounts.',
  'explicit_grant', true, NULL,
  '["doc_number", "doc_date", "doc_due_date", "billing_period", "fbr_invoice_no", "buyer_name", "buyer_cnic_or_ntn", "buyer_address", "seller_name", "seller_ntn", "seller_address"]'::jsonb,
  '{
    "templateKey": "utility_bill",
    "heading": "MONTHLY RENTAL BILL",
    "dueDays": 11,
    "lateSurchargePercent": 10,
    "sellerLogo": "logo-lake-city.png",
    "electricity": {
      "description": "Monthly rent",
      "hsCode": "9972.0000",
      "uom": "Month",
      "rate": 0,
      "taxRate": 0
    },
    "bankAccounts": [
      { "bankName": "Soneri Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0303", "accountNo": "0030320007850547", "iban": "PK37SONE0030320007850547" },
      { "bankName": "Allied Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0062", "accountNo": "", "iban": "PK70ABPA0010035550910016" },
      { "bankName": "Bank Al Habib", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0356", "accountNo": "", "iban": "PK09BAHL0356008100000301" },
      { "bankName": "Faysal Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "3127", "accountNo": "", "iban": "PK69FAYS3127301900234171" },
      { "bankName": "Askari Bank Limited", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "0003", "accountNo": "", "iban": "PK40ASCM0003871650000910" },
      { "bankName": "United Bank", "accountTitle": "Lake City Management (Pvt) Ltd.", "branchCode": "2132", "accountNo": "", "iban": "PK74UNIL0109000336179438" }
    ],
    "customerServicePhones": ["0308-4449696", "0317-4215794", "111-000-096 (Ext-157 & 192)"],
    "complaintEmails": ["qazal@thelakecity.com.pk", "faizan@thelakecity.com.pk"],
    "payment": {
      "note": "Please share the evidence of online Payment on Emails mentioned below:",
      "disclaimer": "The Lake City Holdings/Management (Pvt) Ltd and its Management has no nexus whatsoever with the attached advertisement (if any), hence can not be held responsible for any claim"
    }
  }'::jsonb,
  306
)
ON CONFLICT ("id") DO UPDATE SET
  "channel" = EXCLUDED."channel",
  "module" = EXCLUDED."module",
  "category" = EXCLUDED."category",
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "grantPolicy" = EXCLUDED."grantPolicy",
  "companyEditable" = EXCLUDED."companyEditable",
  "variables" = EXCLUDED."variables",
  "definition" = COALESCE("PlatformTemplate"."definition", EXCLUDED."definition"),
  "sortOrder" = EXCLUDED."sortOrder",
  "updatedAt" = now();
