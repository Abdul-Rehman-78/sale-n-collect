-- Links domain send logs to the email ledger (email control center, workstream H).
--
-- Each domain log keeps its own state machine (status, attempts, retry, idempotency
-- for its UI). emailMessageId records the EmailMessage.id that carried the send so
-- the document thread panel and reply linking can join the two.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS and CREATE INDEX IF NOT EXISTS.
--
-- Rollback (run manually if this change must be reverted):
--   DROP INDEX IF EXISTS public."DocumentEmailLog_emailMessageId_idx";
--   DROP INDEX IF EXISTS public."EmailBillingMessage_emailMessageId_idx";
--   DROP INDEX IF EXISTS public."CollectionDispatchLog_emailMessageId_idx";
--   ALTER TABLE public."DocumentEmailLog" DROP COLUMN IF EXISTS "emailMessageId";
--   ALTER TABLE public."EmailBillingMessage" DROP COLUMN IF EXISTS "emailMessageId";
--   ALTER TABLE public."CollectionDispatchLog" DROP COLUMN IF EXISTS "emailMessageId";

ALTER TABLE public."DocumentEmailLog"
  ADD COLUMN IF NOT EXISTS "emailMessageId" text DEFAULT '';

ALTER TABLE public."EmailBillingMessage"
  ADD COLUMN IF NOT EXISTS "emailMessageId" text DEFAULT '';

ALTER TABLE public."CollectionDispatchLog"
  ADD COLUMN IF NOT EXISTS "emailMessageId" text DEFAULT '';

CREATE INDEX IF NOT EXISTS "DocumentEmailLog_emailMessageId_idx"
  ON public."DocumentEmailLog" ("emailMessageId");

CREATE INDEX IF NOT EXISTS "EmailBillingMessage_emailMessageId_idx"
  ON public."EmailBillingMessage" ("emailMessageId");

CREATE INDEX IF NOT EXISTS "CollectionDispatchLog_emailMessageId_idx"
  ON public."CollectionDispatchLog" ("emailMessageId");
