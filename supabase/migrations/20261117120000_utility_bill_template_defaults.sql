-- Electricity backup generation bill: customer house number and the bundle's defaults.
--
-- 1. Party.houseNo: printed as "House No." on the bill. Filled from the bill's buyer section.
-- 2. PlatformTemplate definition for inv_fbr_utility_bill: the defaults from the template bundle
--    (bank accounts, contacts, payment text, surcharge and due days, electricity tariff). Company
--    overrides still come from TenantTemplateConfig.overrideDefinition.

ALTER TABLE public."Party" ADD COLUMN IF NOT EXISTS "houseNo" text NOT NULL DEFAULT '';

UPDATE "PlatformTemplate"
SET "definition" = '{
  "templateKey": "utility_bill",
  "heading": "BACKUP GENERATION BILL",
  "dueDays": 11,
  "lateSurchargePercent": 8.5,
  "sellerLogo": "logo-lake-city.png",
  "electricity": {
    "description": "Electricity",
    "hsCode": "2716.0000",
    "uom": "",
    "rate": 57.97,
    "taxRate": 18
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
    "updatedAt" = now()
WHERE "id" = 'inv_fbr_utility_bill';
