-- Structured deposit accounts (max 4 enforced in app code) shown in Record payment → Deposited to.
ALTER TABLE public."CompanyBankDetails"
  ADD COLUMN IF NOT EXISTS "bankAccounts" jsonb NOT NULL DEFAULT '[]'::jsonb;
