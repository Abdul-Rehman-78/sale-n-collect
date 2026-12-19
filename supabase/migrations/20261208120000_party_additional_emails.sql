-- Extra email addresses for a client or vendor. "Party"."email" stays the primary address, so every
-- existing reader keeps working; document emails go to the primary plus these.
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "additionalEmails" text[] NOT NULL DEFAULT '{}';
