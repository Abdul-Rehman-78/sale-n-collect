-- Items can be a stocked product or a billed service. Existing rows are products.
ALTER TABLE "Item"
  ADD COLUMN IF NOT EXISTS "itemType" text NOT NULL DEFAULT 'product';

ALTER TABLE "Item"
  DROP CONSTRAINT IF EXISTS "Item_itemType_check";

ALTER TABLE "Item"
  ADD CONSTRAINT "Item_itemType_check" CHECK ("itemType" IN ('product', 'service'));
