CREATE TABLE IF NOT EXISTS public."CompanyBankDetails" (
  "tenantId" text PRIMARY KEY,
  "bankDetails" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public."CompanyBankDetails" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."CompanyBankDetails" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."CompanyBankDetails" TO service_role;

INSERT INTO public."CompanyBankDetails" AS current ("tenantId", "bankDetails")
SELECT
  "tenantId",
  E'MCB Islamic Bank Limited\nTitle: Muhammad Aslam Bhatti & Company\nAccount Number: 1621004869100001\nIBAN Number: PK93MCIB1621004869100001'
FROM public."Company"
WHERE "tenantId" = 'mabcmas-35f15d84'
ON CONFLICT ("tenantId") DO UPDATE
SET "bankDetails" = EXCLUDED."bankDetails", "updatedAt" = now()
WHERE COALESCE(current."bankDetails", '') = '';
