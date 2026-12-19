-- Company-owned inbox. All access goes through authenticated server handlers.
CREATE UNIQUE INDEX IF NOT EXISTS "CompanyWhatsAppConnection_own_phone" ON public."CompanyWhatsAppConnection" ("phoneNumberId") WHERE "accountSource"='own' AND "phoneNumberId"<>'';
CREATE TABLE public."CompanyWhatsAppWebhook" (
 "tenantId" text PRIMARY KEY REFERENCES public."CompanyWhatsAppConnection"("tenantId") ON DELETE CASCADE,
 "webhookKey" uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), "appId" text NOT NULL,
 "appSecretEncrypted" text NOT NULL, "verifyTokenEncrypted" text NOT NULL,
 "phoneNumberId" text NOT NULL, "wabaId" text NOT NULL,
 "verifiedAt" timestamptz, "lastEventAt" timestamptz
);
CREATE TABLE public."WhatsAppConversation" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" text NOT NULL, "phoneNumberId" text NOT NULL,
 recipient text NOT NULL, "profileName" text NOT NULL DEFAULT '', "partyId" text,
 "lastMessageAt" timestamptz NOT NULL DEFAULT now(), "lastInboundAt" timestamptz,
 preview text NOT NULL DEFAULT '', UNIQUE("tenantId","phoneNumberId",recipient)
);
CREATE TABLE public."WhatsAppInboxMessage" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 "tenantId" text NOT NULL, "conversationId" uuid NOT NULL REFERENCES public."WhatsAppConversation"(id),
 "phoneNumberId" text NOT NULL, "providerMessageId" text, "requestId" uuid,
 direction text NOT NULL CHECK(direction IN ('inbound','outbound')), status text NOT NULL,
 payload jsonb NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), error text NOT NULL DEFAULT '',
 UNIQUE("tenantId","phoneNumberId","providerMessageId"), UNIQUE("tenantId","requestId")
);
CREATE INDEX ON public."WhatsAppInboxMessage"("conversationId",seq);
CREATE INDEX ON public."WhatsAppConversation"("tenantId","phoneNumberId","lastMessageAt" DESC);
CREATE TABLE public."WhatsAppInboxRead" (
 "tenantId" text NOT NULL, "conversationId" uuid NOT NULL REFERENCES public."WhatsAppConversation"(id),
 "userId" text NOT NULL, seq bigint NOT NULL DEFAULT 0, PRIMARY KEY("conversationId","userId")
);
CREATE TABLE public."WhatsAppInboxAttachment" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" text NOT NULL, "phoneNumberId" text NOT NULL,
 "mediaId" text, "storagePath" text NOT NULL, mime text NOT NULL, filename text NOT NULL,
 size bigint NOT NULL DEFAULT 0, state text NOT NULL DEFAULT 'pending', attempts integer NOT NULL DEFAULT 0,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public."WhatsAppInboxReceipt" (
 "tenantId" text NOT NULL, "phoneNumberId" text NOT NULL, "providerMessageId" text NOT NULL,
 status text NOT NULL, "receivedAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("tenantId","phoneNumberId","providerMessageId")
);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['CompanyWhatsAppWebhook','WhatsAppConversation','WhatsAppInboxMessage','WhatsAppInboxRead','WhatsAppInboxAttachment','WhatsAppInboxReceipt'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated',t);
 END LOOP; END $$;
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES ('whatsapp-inbox','whatsapp-inbox',false,104857600) ON CONFLICT(id) DO NOTHING;
CREATE FUNCTION public.ingest_whatsapp_inbox(p_tenant text,p_phone text,p_recipient text,p_name text,p_wamid text,p_payload jsonb,p_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid; inserted uuid; BEGIN
 INSERT INTO "WhatsAppConversation"("tenantId","phoneNumberId",recipient,"profileName") VALUES(p_tenant,p_phone,p_recipient,p_name)
 ON CONFLICT("tenantId","phoneNumberId",recipient) DO UPDATE SET "profileName"=CASE WHEN excluded."profileName"<>'' THEN excluded."profileName" ELSE "WhatsAppConversation"."profileName" END RETURNING id INTO c;
 INSERT INTO "WhatsAppInboxMessage"("tenantId","phoneNumberId","conversationId","providerMessageId",direction,status,payload,"createdAt") VALUES(p_tenant,p_phone,c,p_wamid,'inbound','received',p_payload,p_at)
 ON CONFLICT("tenantId","phoneNumberId","providerMessageId") DO NOTHING RETURNING id INTO inserted;
 IF inserted IS NOT NULL THEN
 UPDATE "WhatsAppConversation" SET preview=CASE WHEN p_at >= "lastMessageAt" OR "lastInboundAt" IS NULL THEN coalesce(p_payload->>'text',p_payload->>'type') ELSE preview END,
 "lastMessageAt"=greatest("lastMessageAt",p_at),"lastInboundAt"=greatest("lastInboundAt",p_at) WHERE id=c;
 END IF; END $$;
CREATE FUNCTION public.read_whatsapp_inbox(p_tenant text,p_conversation uuid,p_user text,p_seq bigint)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 INSERT INTO "WhatsAppInboxRead"("tenantId","conversationId","userId",seq)
 SELECT p_tenant,p_conversation,p_user,least(p_seq,coalesce(max(seq),0)) FROM "WhatsAppInboxMessage" WHERE "tenantId"=p_tenant AND "conversationId"=p_conversation
 ON CONFLICT("conversationId","userId") DO UPDATE SET seq=greatest("WhatsAppInboxRead".seq,excluded.seq);
$$;
CREATE FUNCTION public.receipt_whatsapp_inbox(p_tenant text,p_phone text,p_wamid text,p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old text; BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant||p_phone||p_wamid,0));
 SELECT status INTO old FROM "WhatsAppInboxReceipt" WHERE "tenantId"=p_tenant AND "phoneNumberId"=p_phone AND "providerMessageId"=p_wamid;
 IF old='read' OR (old='delivered' AND p_status<>'read') OR (old='failed' AND p_status='sent') THEN p_status:=old; END IF;
 INSERT INTO "WhatsAppInboxReceipt"("tenantId","phoneNumberId","providerMessageId",status) VALUES(p_tenant,p_phone,p_wamid,p_status)
 ON CONFLICT("tenantId","phoneNumberId","providerMessageId") DO UPDATE SET status=excluded.status;
 UPDATE "WhatsAppInboxMessage" SET status=p_status WHERE "tenantId"=p_tenant AND "phoneNumberId"=p_phone AND "providerMessageId"=p_wamid;
END $$;
REVOKE ALL ON FUNCTION public.ingest_whatsapp_inbox(text,text,text,text,text,jsonb,timestamptz),public.read_whatsapp_inbox(text,uuid,text,bigint),public.receipt_whatsapp_inbox(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_whatsapp_inbox(text,text,text,text,text,jsonb,timestamptz),public.read_whatsapp_inbox(text,uuid,text,bigint),public.receipt_whatsapp_inbox(text,text,text,text) TO service_role;
INSERT INTO public."OrgPermissionPolicy"(id,"tenantId","permissionKey",enabled,"createdAt","updatedAt")
SELECT gen_random_uuid()::text,c."tenantId",k,true,now()::text,now()::text FROM public."Company" c CROSS JOIN unnest(ARRAY['whatsapp.inbox.view','whatsapp.inbox.send']) k
ON CONFLICT("tenantId","permissionKey") DO NOTHING;
CREATE FUNCTION public.list_whatsapp_inbox(p_tenant text,p_phone text,p_user text,p_query text DEFAULT '',p_unread boolean DEFAULT false,p_offset integer DEFAULT 0)
RETURNS SETOF jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT to_jsonb(c)||jsonb_build_object('unread',u.total) FROM "WhatsAppConversation" c
 CROSS JOIN LATERAL (SELECT count(*) AS total FROM "WhatsAppInboxMessage" m WHERE m."conversationId"=c.id AND m.direction='inbound' AND m.seq>coalesce((SELECT r.seq FROM "WhatsAppInboxRead" r WHERE r."conversationId"=c.id AND r."userId"=p_user),0)) u
 WHERE c."tenantId"=p_tenant AND c."phoneNumberId"=p_phone AND (NOT p_unread OR u.total>0) AND (p_query='' OR strpos(lower(c."profileName"||' '||c.recipient||' '||c.preview),lower(p_query))>0)
 ORDER BY c."lastMessageAt" DESC,c.id LIMIT 26 OFFSET greatest(0,p_offset);
$$;
CREATE FUNCTION public.unread_whatsapp_inbox(p_tenant text,p_phone text,p_user text) RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT count(*) FROM "WhatsAppInboxMessage" m LEFT JOIN "WhatsAppInboxRead" r ON r."conversationId"=m."conversationId" AND r."userId"=p_user
 WHERE m."tenantId"=p_tenant AND m."phoneNumberId"=p_phone AND m.direction='inbound' AND m.seq>coalesce(r.seq,0);
$$;
REVOKE ALL ON FUNCTION public.list_whatsapp_inbox(text,text,text,text,boolean,integer),public.unread_whatsapp_inbox(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_whatsapp_inbox(text,text,text,text,boolean,integer),public.unread_whatsapp_inbox(text,text,text) TO service_role;

GRANT ALL ON public."CompanyWhatsAppWebhook",public."WhatsAppConversation",public."WhatsAppInboxMessage",public."WhatsAppInboxRead",public."WhatsAppInboxAttachment",public."WhatsAppInboxReceipt" TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public."WhatsAppInboxMessage_seq_seq" TO service_role;
