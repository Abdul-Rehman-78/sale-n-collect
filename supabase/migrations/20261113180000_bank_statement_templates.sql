-- Bank statement templates: the LAKECITY_MALL_HBL layout, plus columns that record which template
-- read a statement and which client / receivable each credit was applied to.
-- Apply to dev first, then production. Additive only.

INSERT INTO "PlatformTemplate" (
  "id", "channel", "module", "category", "name", "description",
  "grantPolicy", "companyEditable", "metaTemplateName", "variables", "definition", "sortOrder"
) VALUES (
  'bank_stmt_lakecity_mall_hbl', 'invoice', 'collections', 'bank_statement', 'LAKECITY_MALL_HBL',
  'HBL account statement: Date, multi-line Description, Reference Number, Amount with Cr/Dr suffix, Balance.',
  'explicit_grant', true, NULL, '[]'::jsonb,
  '{"bankName": "HBL", "continuationRows": true, "locateByContent": true, "minWordLength": 3, "fingerprint": ["date", "description", "referencenumber", "amount", "balance"], "aliases": {"reference": ["Reference Number"], "amount": ["Amount"]}}'::jsonb,
  400
)
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE public."CollectionBankStatement"
  ADD COLUMN IF NOT EXISTS "templateId" text NOT NULL DEFAULT '';

ALTER TABLE public."CollectionBankStatementTransaction"
  ADD COLUMN IF NOT EXISTS "clientName" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "partyId" text,
  ADD COLUMN IF NOT EXISTS "receivableId" text;

-- Rollback:
-- ALTER TABLE public."CollectionBankStatementTransaction" DROP COLUMN IF EXISTS "receivableId", DROP COLUMN IF EXISTS "partyId", DROP COLUMN IF EXISTS "clientName";
-- ALTER TABLE public."CollectionBankStatement" DROP COLUMN IF EXISTS "templateId";
-- DELETE FROM "PlatformTemplate" WHERE "id" = 'bank_stmt_lakecity_mall_hbl';
