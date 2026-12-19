-- Optional stock-quantity pricing on catalog items (Add Inventory + invoice lines).
ALTER TABLE public."Item"
  ADD COLUMN IF NOT EXISTS "qtyPricingEnabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "qtyPricingQty" double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "qtyPricingRate" double precision NOT NULL DEFAULT 0;
