-- Free-text note per extracted bank statement row. Editable at any time, including after the statement is applied.
ALTER TABLE public."CollectionBankStatementTransaction"
  ADD COLUMN IF NOT EXISTS "notes" text NOT NULL DEFAULT '';
