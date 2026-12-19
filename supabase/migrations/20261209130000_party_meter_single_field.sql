-- Meter No. and type are one field, kept as shown on the sheet (e.g. "201803163405 ,3/P").
-- Values already saved in "meterType" are appended to "meterNo" first, then the column is dropped.
UPDATE "Party"
SET "meterNo" = "meterNo" || ' ,' || "meterType"
WHERE "meterType" <> '' AND "meterNo" <> '';

ALTER TABLE "Party" DROP COLUMN IF EXISTS "meterType";
