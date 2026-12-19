-- Seed the four existing bank/wallet accounts for M Aslam Bhatti and Company (mabcmas-35f15d84).
INSERT INTO public."CompanyBankDetails" AS current ("tenantId", "bankDetails", "bankAccounts", "updatedAt")
SELECT
  "tenantId",
  E'MCB Islamic Bank Limited\nTitle: Muhammad Aslam Bhatti & Company\nAccount Number: 1621004869100001\nIBAN Number: PK93MCIB1621004869100001',
  '[
    {
      "id": "mcb-islamic-mab",
      "bankName": "MCB Islamic Bank Limited",
      "accountTitle": "Muhammad Aslam Bhatti & Company",
      "accountNumber": "1621004869100001",
      "iban": "PK93MCIB1621004869100001"
    },
    {
      "id": "meezan-mab",
      "bankName": "Meezan Bank",
      "accountTitle": "Muhammad Aslam Bhatti",
      "accountNumber": "",
      "iban": ""
    },
    {
      "id": "easypaisa-haris",
      "bankName": "EasyPaisa",
      "accountTitle": "Muhammad Haris",
      "accountNumber": "03234673966",
      "iban": ""
    },
    {
      "id": "jazzcash-haris",
      "bankName": "JazzCash",
      "accountTitle": "Muhammad Haris",
      "accountNumber": "03234673966",
      "iban": ""
    }
  ]'::jsonb,
  now()
FROM public."Company"
WHERE "tenantId" = 'mabcmas-35f15d84'
ON CONFLICT ("tenantId") DO UPDATE
SET
  "bankAccounts" = EXCLUDED."bankAccounts",
  "bankDetails" = CASE
    WHEN COALESCE(current."bankDetails", '') = '' THEN EXCLUDED."bankDetails"
    ELSE current."bankDetails"
  END,
  "updatedAt" = now()
WHERE jsonb_array_length(COALESCE(current."bankAccounts", '[]'::jsonb)) = 0;
