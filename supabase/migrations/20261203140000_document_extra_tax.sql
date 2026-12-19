-- Extra tax on electricity backup generation bills: a display amount like income tax,
-- included in the current bill and printed under GST.
ALTER TABLE public."Document" ADD COLUMN IF NOT EXISTS "extraTaxAmount" double precision NOT NULL DEFAULT 0;
