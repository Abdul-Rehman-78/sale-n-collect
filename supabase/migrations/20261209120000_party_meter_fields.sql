-- Meter number and meter type kept on each client (Party). Used for electricity bill clients; the bill
-- still reads its meter snapshot from the latest issued bill. tariffCategory is not used here because
-- it drives the commercial tax rules.
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "meterNo" text NOT NULL DEFAULT '';
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "meterType" text NOT NULL DEFAULT '';
