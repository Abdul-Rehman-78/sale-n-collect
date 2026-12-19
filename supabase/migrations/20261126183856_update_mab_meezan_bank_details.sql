-- Update Meezan Bank Limited account number and IBAN for M Aslam Bhatti and Company (mabcmas-35f15d84).
UPDATE public."CompanyBankDetails"
SET
  "bankAccounts" = '[
    {
      "id": "mcb-islamic-mab",
      "bankName": "MCB Islamic Bank Limited",
      "accountTitle": "Muhammad Aslam Bhatti & Company",
      "accountNumber": "1621004869100001",
      "iban": "PK93MCIB1621004869100001"
    },
    {
      "id": "meezan-mab",
      "bankName": "Meezan Bank Limited",
      "accountTitle": "Muhammad Aslam Bhatti",
      "accountNumber": "02930102829656",
      "iban": "PK47MEZN0002930102829656"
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
  "updatedAt" = now()
WHERE "tenantId" = 'mabcmas-35f15d84';
