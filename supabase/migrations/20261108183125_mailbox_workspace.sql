-- Mailbox content is deliberately separate from tenant-wide transactional email logs.
CREATE TABLE public."MailboxAccount" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" text NOT NULL,
  name text NOT NULL, address text NOT NULL, provider text NOT NULL CHECK (provider IN ('gmail','imap')),
  visibility text NOT NULL CHECK (visibility IN ('private','shared')), "ownerId" text NOT NULL,
  "connectionKey" text, "encryptedCredentials" text, "lastSyncAt" timestamptz,
  "syncError" text NOT NULL DEFAULT '', "historyDays" integer NOT NULL DEFAULT 90,
  "createdAt" timestamptz NOT NULL DEFAULT now(), UNIQUE ("tenantId", "connectionKey")
);
CREATE TABLE public."MailboxMember" (
  "mailboxId" uuid REFERENCES public."MailboxAccount" ON DELETE CASCADE, "userId" text NOT NULL,
  PRIMARY KEY ("mailboxId", "userId")
);
CREATE TABLE public."MailboxFolder" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mailboxId" uuid NOT NULL REFERENCES public."MailboxAccount" ON DELETE CASCADE,
  path text NOT NULL, name text NOT NULL, role text NOT NULL DEFAULT '', UNIQUE ("mailboxId",path)
);
CREATE TABLE public."MailboxContent" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mailboxId" uuid NOT NULL REFERENCES public."MailboxAccount" ON DELETE CASCADE,
  "providerId" text NOT NULL, "threadId" text NOT NULL, folder text NOT NULL, subject text NOT NULL DEFAULT '',
  "fromName" text NOT NULL DEFAULT '', "fromEmail" text NOT NULL DEFAULT '', "toEmails" jsonb NOT NULL DEFAULT '[]', "ccEmails" jsonb NOT NULL DEFAULT '[]',
  snippet text NOT NULL DEFAULT '', text text NOT NULL DEFAULT '', html text NOT NULL DEFAULT '',
  "receivedAt" timestamptz NOT NULL, read boolean NOT NULL DEFAULT false, starred boolean NOT NULL DEFAULT false,
  attachments jsonb NOT NULL DEFAULT '[]', headers text NOT NULL DEFAULT '', "inReplyTo" text NOT NULL DEFAULT '',
  "rfcMessageId" text NOT NULL DEFAULT '', "assignedTo" text,
  UNIQUE ("mailboxId", "providerId")
);
CREATE INDEX ON public."MailboxContent" ("mailboxId", "receivedAt" DESC);
CREATE TABLE public."MailboxDraft" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mailboxId" uuid NOT NULL REFERENCES public."MailboxAccount" ON DELETE CASCADE,
  "to" jsonb NOT NULL DEFAULT '[]', cc jsonb NOT NULL DEFAULT '[]', bcc jsonb NOT NULL DEFAULT '[]', subject text NOT NULL DEFAULT '', html text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1, "inReplyTo" text NOT NULL DEFAULT '', "references" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public."MailboxOutbox" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mailboxId" uuid NOT NULL REFERENCES public."MailboxAccount" ON DELETE CASCADE,
  payload jsonb NOT NULL, subject text NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','cancelled','unknown','failed')),
  "notBefore" timestamptz NOT NULL, "claimedAt" timestamptz, "sentAt" timestamptz, "operationId" uuid NOT NULL UNIQUE,
  "rfcMessageId" text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public."MailboxOutbox" ("notBefore") WHERE status = 'queued';
CREATE TABLE public."MailboxNote" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mailboxId" uuid NOT NULL REFERENCES public."MailboxAccount" ON DELETE CASCADE,
  "threadId" text NOT NULL, "userId" text NOT NULL, body text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
);
-- Custom ERP sessions are not Supabase Auth JWTs. Only the server DAL can access these rows.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['MailboxAccount','MailboxMember','MailboxFolder','MailboxContent','MailboxDraft','MailboxOutbox','MailboxNote'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
  END LOOP;
END $$;
CREATE FUNCTION public.claim_mailbox_outbox(batch_size integer DEFAULT 10)
RETURNS SETOF public."MailboxOutbox" LANGUAGE sql SET search_path = '' AS $$
  UPDATE public."MailboxOutbox" SET status = 'sending', "claimedAt" = now()
  WHERE id IN (SELECT id FROM public."MailboxOutbox" WHERE status='queued' AND "notBefore" <= now()
    ORDER BY "notBefore" FOR UPDATE SKIP LOCKED LIMIT least(greatest(batch_size,1),20)) RETURNING *;
$$;
REVOKE ALL ON FUNCTION public.claim_mailbox_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_mailbox_outbox(integer) TO service_role;
ALTER TABLE public."MailboxDraft" ADD COLUMN "attachmentIds" jsonb NOT NULL DEFAULT '[]';
CREATE TABLE public."MailboxAttachment" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mailboxId" uuid NOT NULL REFERENCES public."MailboxAccount" ON DELETE CASCADE,
 "objectPath" text NOT NULL UNIQUE, filename text NOT NULL, "contentType" text NOT NULL, size integer NOT NULL CHECK(size>0 AND size<=10485760),
 uploaded boolean NOT NULL DEFAULT false, "createdAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public."MailboxAttachment" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."MailboxAttachment" FROM anon, authenticated;
GRANT ALL ON public."MailboxAttachment" TO service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES('mailbox-files','mailbox-files',false,10485760) ON CONFLICT(id) DO NOTHING;
ALTER TABLE public."MailboxOutbox" ADD COLUMN "actorId" text NOT NULL;
-- A due-only wakeup avoids continuously invoking the application when its outbox is empty.
CREATE FUNCTION public.mailbox_outbox_invoke() RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base text; token text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."MailboxOutbox" WHERE status='queued' AND "notBefore"<=now()) THEN RETURN NULL; END IF;
 SELECT decrypted_secret INTO base FROM vault.decrypted_secrets WHERE name='app_public_url';
 SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name='email_tick_secret';
 IF coalesce(base,'')='' OR coalesce(token,'')='' THEN RAISE EXCEPTION 'Mailbox worker requires email tick Vault configuration'; END IF;
 RETURN net.http_post(url:=rtrim(base,'/')||'/api/mailbox/worker',body:='{}'::jsonb,headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),timeout_milliseconds:=60000);
END $$;
REVOKE ALL ON FUNCTION public.mailbox_outbox_invoke() FROM PUBLIC, anon, authenticated;
-- Same deployment prerequisites as the existing email scheduler: pg_cron, pg_net, Vault.
SELECT cron.schedule('mailbox-outbox','10 seconds',$cron$SELECT public.mailbox_outbox_invoke();$cron$);
ALTER TABLE public."MailboxAccount" ADD COLUMN "syncLeaseUntil" timestamptz, ADD COLUMN "nextSyncAt" timestamptz NOT NULL DEFAULT now();
CREATE FUNCTION public.mailbox_sync_invoke() RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base text; token text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."MailboxAccount" WHERE "nextSyncAt"<=now() AND ("syncLeaseUntil" IS NULL OR "syncLeaseUntil"<now())) THEN RETURN NULL; END IF;
 SELECT decrypted_secret INTO base FROM vault.decrypted_secrets WHERE name='app_public_url';
 SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name='email_tick_secret';
 IF coalesce(base,'')='' OR coalesce(token,'')='' THEN RAISE EXCEPTION 'Mailbox sync requires email tick Vault configuration'; END IF;
 RETURN net.http_post(url:=rtrim(base,'/')||'/api/mailbox/sync',body:='{}'::jsonb,headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),timeout_milliseconds:=120000);
END $$;
REVOKE ALL ON FUNCTION public.mailbox_sync_invoke() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('mailbox-sync','* * * * *',$cron$SELECT public.mailbox_sync_invoke();$cron$);
ALTER TABLE public."MailboxAccount" ADD COLUMN "canSend" boolean NOT NULL DEFAULT false;
