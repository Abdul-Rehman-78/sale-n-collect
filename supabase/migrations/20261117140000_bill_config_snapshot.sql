-- Electricity bill settings frozen when the bill is first posted. Later changes to bank details,
-- contacts or tariff do not change bills already issued. Stored as JSON text.
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "billConfigSnapshot" text;
