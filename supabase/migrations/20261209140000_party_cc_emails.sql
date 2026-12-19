-- Copy-to (CC) addresses for a client. "Party"."email" stays the primary address and "additionalEmails" the other
-- recipients; CC is kept separately so it is not sent as a normal recipient.
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "ccEmails" text[] NOT NULL DEFAULT '{}';
