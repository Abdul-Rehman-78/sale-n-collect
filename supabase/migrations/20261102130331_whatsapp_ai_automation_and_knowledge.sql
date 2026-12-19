BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
DO $$ DECLARE vector_schema text; BEGIN
  SELECT n.nspname INTO vector_schema
  FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
  WHERE e.extname='vector';
  IF vector_schema IS NULL THEN
    EXECUTE 'CREATE EXTENSION vector WITH SCHEMA extensions';
  ELSIF vector_schema<>'extensions' THEN
    EXECUTE 'ALTER EXTENSION vector SET SCHEMA extensions';
  END IF;
END $$;
GRANT USAGE ON SCHEMA extensions TO service_role;

CREATE OR REPLACE FUNCTION public.is_valid_llm_capability_key(key TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT key = ANY (ARRAY[
    'purchase_import_text','purchase_import_vision','insights_narration',
    'insights_assistant','business_report_narration','name_translation',
    'whatsapp_auto_reply','knowledge_embedding'
  ]::text[]);
$$;

ALTER TABLE public."WhatsAppConversation"
  ADD COLUMN IF NOT EXISTS "aiMode" text NOT NULL DEFAULT 'active' CHECK ("aiMode" IN ('active','paused')),
  ADD COLUMN IF NOT EXISTS "aiStateVersion" bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastInboundMessageId" uuid,
  ADD COLUMN IF NOT EXISTS "needsHuman" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "handoffReason" text,
  ADD COLUMN IF NOT EXISTS "handoffReasonCode" text,
  ADD COLUMN IF NOT EXISTS "handoffRunId" uuid,
  ADD COLUMN IF NOT EXISTS "assignedTo" text,
  ADD COLUMN IF NOT EXISTS "aiReservedRunId" uuid;

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_ai_queue"
  ON public."WhatsAppConversation" ("tenantId","phoneNumberId","needsHuman","lastMessageAt" DESC);

CREATE TABLE public."CompanyWhatsAppAiSettings" (
  "tenantId" text PRIMARY KEY,
  "autoReplyEnabled" boolean NOT NULL DEFAULT false,
  "autoReplyActivatedAt" timestamptz,
  behavior jsonb NOT NULL DEFAULT '{}'::jsonb,
  "embeddingProvider" text NOT NULL DEFAULT 'gemini',
  "embeddingModel" text NOT NULL DEFAULT 'gemini-embedding-001',
  "embeddingDimensions" integer NOT NULL DEFAULT 768 CHECK ("embeddingDimensions" = 768),
  "updatedBy" text,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public."CompanyKnowledgeDocument" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  title text NOT NULL,
  "sourceKind" text NOT NULL CHECK ("sourceKind" IN ('file','faq')),
  "contentHash" text NOT NULL,
  "activeRevisionId" uuid,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','ready','failed','removing')),
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "contentHash", "sourceKind")
);
CREATE INDEX ON public."CompanyKnowledgeDocument" ("tenantId", status, "updatedAt" DESC);

CREATE TABLE public."CompanyKnowledgeReindex" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','failed','ready')),
  "oldEmbeddingProvider" text NOT NULL,
  "oldEmbeddingModel" text NOT NULL,
  "newEmbeddingProvider" text NOT NULL,
  "newEmbeddingModel" text NOT NULL,
  "documentCount" integer NOT NULL DEFAULT 0,
  error text,
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "CompanyKnowledgeReindex_one_active" ON public."CompanyKnowledgeReindex"("tenantId") WHERE status='processing';

CREATE TABLE public."CompanyKnowledgeRevision" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "documentId" uuid NOT NULL REFERENCES public."CompanyKnowledgeDocument"(id) ON DELETE CASCADE,
  "baseRevisionId" uuid REFERENCES public."CompanyKnowledgeRevision"(id) ON DELETE SET NULL,
  "reindexJobId" uuid REFERENCES public."CompanyKnowledgeReindex"(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','ready','failed','superseded','removing')),
  title text NOT NULL DEFAULT '',
  filename text NOT NULL,
  "mimeType" text NOT NULL,
  "storagePath" text NOT NULL,
  "contentHash" text NOT NULL,
  "extractedText" text,
  "embeddingProvider" text NOT NULL,
  "embeddingModel" text NOT NULL,
  "embeddingDimensions" integer NOT NULL CHECK ("embeddingDimensions" = 768),
  "preprocessVersion" integer NOT NULL DEFAULT 1,
  "chunkCount" integer NOT NULL DEFAULT 0,
  "indexedCount" integer NOT NULL DEFAULT 0,
  error text,
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public."CompanyKnowledgeRevision" ("tenantId","documentId","createdAt" DESC);

CREATE TABLE public."CompanyKnowledgeChunk" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "documentId" uuid NOT NULL REFERENCES public."CompanyKnowledgeDocument"(id) ON DELETE CASCADE,
  "revisionId" uuid NOT NULL REFERENCES public."CompanyKnowledgeRevision"(id) ON DELETE CASCADE,
  "chunkIndex" integer NOT NULL,
  text text NOT NULL,
  embedding extensions.vector(768) NOT NULL,
  "contentHash" text NOT NULL,
  UNIQUE ("revisionId","chunkIndex")
);
CREATE INDEX ON public."CompanyKnowledgeChunk" ("tenantId","revisionId");
CREATE INDEX IF NOT EXISTS "CompanyKnowledgeChunk_embedding_hnsw"
  ON public."CompanyKnowledgeChunk" USING hnsw (embedding extensions.vector_cosine_ops);

CREATE TABLE public."WhatsAppAiRun" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "phoneNumberId" text NOT NULL,
  "conversationId" uuid NOT NULL REFERENCES public."WhatsAppConversation"(id) ON DELETE CASCADE,
  "inboundMessageId" uuid NOT NULL REFERENCES public."WhatsAppInboxMessage"(id) ON DELETE CASCADE,
  "inboundWaMessageId" text NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processing','sending','answered','handed_off','skipped','failed','stale','unconfirmed')),
  "stateVersion" bigint NOT NULL,
  decision jsonb,
  "sourceRefs" jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("tenantId","phoneNumberId","inboundWaMessageId")
);
CREATE INDEX ON public."WhatsAppAiRun" ("tenantId","conversationId","createdAt" DESC);

CREATE TABLE public."WhatsAppConversationEvent" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "phoneNumberId" text NOT NULL,
  "conversationId" uuid NOT NULL REFERENCES public."WhatsAppConversation"(id) ON DELETE CASCADE,
  "eventType" text NOT NULL CHECK ("eventType" IN ('handoff','pause','resume','assign','human_reply','internal_note')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  "actorUserId" text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public."WhatsAppConversationEvent" ("tenantId","conversationId","createdAt");

CREATE TABLE public."WhatsAppHandoffNotification" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL,
  "handoffRunId" uuid NOT NULL REFERENCES public."WhatsAppAiRun"(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email','whatsapp')),
  recipient text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','skipped','failed','unconfirmed')),
  error text,
  "providerMessageId" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("handoffRunId",channel,recipient)
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['CompanyWhatsAppAiSettings','CompanyKnowledgeDocument','CompanyKnowledgeReindex','CompanyKnowledgeRevision','CompanyKnowledgeChunk','WhatsAppAiRun','WhatsAppConversationEvent','WhatsAppHandoffNotification'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
  END LOOP;
END $$;

INSERT INTO storage.buckets(id,name,public,file_size_limit)
VALUES ('company-whatsapp-knowledge','company-whatsapp-knowledge',false,26214400)
ON CONFLICT(id) DO NOTHING;

-- Idempotent webhook insert plus audit run creation. Existing duplicate webhook
-- deliveries return inserted=false and never schedule a second AI attempt.
DROP FUNCTION IF EXISTS public.ingest_whatsapp_inbox(text,text,text,text,text,jsonb,timestamptz);
CREATE FUNCTION public.ingest_whatsapp_inbox(p_tenant text,p_phone text,p_recipient text,p_name text,p_wamid text,p_payload jsonb,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid; inserted uuid; inserted_seq bigint; v_version bigint; automation boolean;
BEGIN
  INSERT INTO public."WhatsAppConversation"("tenantId","phoneNumberId",recipient,"profileName")
  VALUES(p_tenant,p_phone,p_recipient,p_name)
  ON CONFLICT("tenantId","phoneNumberId",recipient) DO UPDATE SET
    "profileName"=CASE WHEN excluded."profileName"<>'' THEN excluded."profileName" ELSE public."WhatsAppConversation"."profileName" END
  RETURNING id INTO c;
  INSERT INTO public."WhatsAppInboxMessage"("tenantId","phoneNumberId","conversationId","providerMessageId",direction,status,payload,"createdAt")
  VALUES(p_tenant,p_phone,c,p_wamid,'inbound','received',p_payload,p_at)
  ON CONFLICT("tenantId","phoneNumberId","providerMessageId") DO NOTHING
  RETURNING id,seq INTO inserted,inserted_seq;
  IF inserted IS NOT NULL THEN
    UPDATE public."WhatsAppConversation" SET
      preview=CASE WHEN p_at >= "lastMessageAt" OR "lastInboundAt" IS NULL THEN coalesce(p_payload->>'text',p_payload->>'type') ELSE preview END,
      "lastMessageAt"=greatest("lastMessageAt",p_at), "lastInboundAt"=greatest("lastInboundAt",p_at),
      "lastInboundMessageId"=CASE WHEN "lastInboundAt" IS NULL OR p_at >= "lastInboundAt" THEN inserted ELSE "lastInboundMessageId" END,
      "aiStateVersion"="aiStateVersion"+1,
      "aiReservedRunId"=NULL
    WHERE id=c AND "tenantId"=p_tenant RETURNING "aiStateVersion" INTO v_version;
    SELECT "autoReplyEnabled" INTO automation FROM public."CompanyWhatsAppAiSettings" WHERE "tenantId"=p_tenant;
    INSERT INTO public."WhatsAppAiRun"("tenantId","phoneNumberId","conversationId","inboundMessageId","inboundWaMessageId","stateVersion",status,decision)
    VALUES(p_tenant,p_phone,c,inserted,p_wamid,v_version,CASE WHEN coalesce(automation,false) THEN 'received' ELSE 'skipped' END,
      CASE WHEN coalesce(automation,false) THEN NULL ELSE jsonb_build_object('reason','automation_disabled') END)
    ON CONFLICT("tenantId","phoneNumberId","inboundWaMessageId") DO NOTHING;
  END IF;
  RETURN jsonb_build_object('inserted',inserted IS NOT NULL,'conversationId',c,'messageId',inserted,'seq',inserted_seq,
    'aiRunId',(SELECT id FROM public."WhatsAppAiRun" WHERE "tenantId"=p_tenant AND "phoneNumberId"=p_phone AND "inboundWaMessageId"=p_wamid));
END $$;
REVOKE ALL ON FUNCTION public.ingest_whatsapp_inbox(text,text,text,text,text,jsonb,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_whatsapp_inbox(text,text,text,text,text,jsonb,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_whatsapp_ai_run(p_tenant text,p_run uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public."WhatsAppAiRun"%ROWTYPE; c public."WhatsAppConversation"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public."WhatsAppAiRun" WHERE id=p_run AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR r.status<>'received' THEN RETURN jsonb_build_object('ok',false,'reason','already_claimed'); END IF;
  SELECT * INTO c FROM public."WhatsAppConversation" WHERE id=r."conversationId" AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR c."lastInboundMessageId"<>r."inboundMessageId" OR c."aiMode"='paused' OR NOT EXISTS(SELECT 1 FROM public."CompanyWhatsAppAiSettings" s WHERE s."tenantId"=p_tenant AND s."autoReplyEnabled") THEN
    UPDATE public."WhatsAppAiRun" SET status='stale',error='conversation_or_settings_changed',"updatedAt"=now() WHERE id=p_run;
    RETURN jsonb_build_object('ok',false,'reason','stale');
  END IF;
  UPDATE public."WhatsAppAiRun" SET status='processing',"updatedAt"=now() WHERE id=p_run;
  RETURN jsonb_build_object('ok',true,'stateVersion',c."aiStateVersion");
END $$;

CREATE OR REPLACE FUNCTION public.reserve_whatsapp_ai_send(p_tenant text,p_run uuid,p_expected_version bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public."WhatsAppAiRun"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public."WhatsAppAiRun" WHERE id=p_run AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR r.status<>'processing' THEN RETURN false; END IF;
  UPDATE public."WhatsAppConversation" SET "aiReservedRunId"=p_run
  WHERE id=r."conversationId" AND "tenantId"=p_tenant AND "aiMode"='active'
    AND "aiStateVersion"=p_expected_version AND "lastInboundMessageId"=r."inboundMessageId"
    AND "aiReservedRunId" IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public."WhatsAppAiRun" SET status='sending',"updatedAt"=now() WHERE id=p_run;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.pause_whatsapp_ai(p_tenant text,p_phone text,p_conversation uuid,p_actor text,p_reason text,p_event text DEFAULT 'pause')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public."WhatsAppConversation" SET "aiMode"='paused',"needsHuman"=CASE WHEN p_event IN ('handoff','human_reply') THEN true ELSE "needsHuman" END,
    "aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL,
    "handoffReason"=CASE WHEN p_event='handoff' THEN p_reason ELSE "handoffReason" END
  WHERE id=p_conversation AND "tenantId"=p_tenant AND "phoneNumberId"=p_phone;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details,"actorUserId")
  VALUES(p_tenant,p_phone,p_conversation,p_event,jsonb_build_object('reason',p_reason),p_actor);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.resume_whatsapp_ai(p_tenant text,p_phone text,p_conversation uuid,p_actor text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public."WhatsAppConversation" SET "aiMode"='active',"needsHuman"=false,"handoffReason"=NULL,"handoffReasonCode"=NULL,"handoffRunId"=NULL,"aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL
  WHERE id=p_conversation AND "tenantId"=p_tenant AND "phoneNumberId"=p_phone;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType","actorUserId")
  VALUES(p_tenant,p_phone,p_conversation,'resume',p_actor);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.complete_whatsapp_ai_handoff(p_tenant text,p_run uuid,p_reason text,p_code text,p_decision jsonb,p_sources jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public."WhatsAppAiRun"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public."WhatsAppAiRun" WHERE id=p_run AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR r.status NOT IN ('processing','sending') THEN RETURN false; END IF;
  UPDATE public."WhatsAppConversation" SET "aiMode"='paused',"needsHuman"=true,"handoffReason"=p_reason,"handoffReasonCode"=p_code,"handoffRunId"=p_run,"aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL
  WHERE id=r."conversationId" AND "tenantId"=p_tenant AND "lastInboundMessageId"=r."inboundMessageId";
  IF NOT FOUND THEN UPDATE public."WhatsAppAiRun" SET status='stale',"updatedAt"=now() WHERE id=p_run; RETURN false; END IF;
  UPDATE public."WhatsAppAiRun" SET status='handed_off',decision=p_decision,"sourceRefs"=coalesce(p_sources,'[]'::jsonb),"updatedAt"=now() WHERE id=p_run;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details)
  VALUES(p_tenant,r."phoneNumberId",r."conversationId",'handoff',jsonb_build_object('reason',p_reason,'reasonCode',p_code,'runId',p_run,'sourceRefs',coalesce(p_sources,'[]'::jsonb)));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.match_company_knowledge(p_tenant text,p_embedding extensions.vector(768),p_take integer DEFAULT 6)
RETURNS TABLE("documentId" uuid,"revisionId" uuid,"chunkId" uuid,"chunkIndex" integer,title text,content text,score double precision)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
  SELECT c."documentId",c."revisionId",c.id,c."chunkIndex",d.title,c.text,1-(c.embedding OPERATOR(extensions.<=>) p_embedding)
  FROM public."CompanyKnowledgeChunk" c
  JOIN public."CompanyKnowledgeDocument" d ON d.id=c."documentId" AND d."tenantId"=c."tenantId" AND d."activeRevisionId"=c."revisionId" AND d.status='ready'
  JOIN public."CompanyKnowledgeRevision" r ON r.id=c."revisionId" AND r."tenantId"=c."tenantId" AND r.status='ready'
  JOIN public."CompanyWhatsAppAiSettings" s ON s."tenantId"=c."tenantId" AND r."embeddingProvider"=s."embeddingProvider" AND r."embeddingModel"=s."embeddingModel" AND r."embeddingDimensions"=s."embeddingDimensions"
  WHERE c."tenantId"=p_tenant
  ORDER BY c.embedding OPERATOR(extensions.<=>) p_embedding
  LIMIT least(6,greatest(1,coalesce(p_take,6)));
$$;

CREATE OR REPLACE FUNCTION public.assign_whatsapp_conversation(p_tenant text,p_phone text,p_conversation uuid,p_assignee text,p_actor text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public."AppUser" WHERE id=p_assignee AND "tenantId"=p_tenant AND active) THEN RETURN false; END IF;
  UPDATE public."WhatsAppConversation" SET "assignedTo"=p_assignee,"aiStateVersion"="aiStateVersion"+1
  WHERE id=p_conversation AND "tenantId"=p_tenant AND "phoneNumberId"=p_phone;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details,"actorUserId")
  VALUES(p_tenant,p_phone,p_conversation,'assign',jsonb_build_object('assignedTo',p_assignee),p_actor);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.claim_whatsapp_conversation(p_tenant text,p_phone text,p_conversation uuid,p_actor text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public."AppUser" WHERE id=p_actor AND "tenantId"=p_tenant AND active) THEN RETURN false; END IF;
  UPDATE public."WhatsAppConversation" SET "assignedTo"=p_actor,"aiMode"='paused',"needsHuman"=true,
    "aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL
  WHERE id=p_conversation AND "tenantId"=p_tenant AND "phoneNumberId"=p_phone;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details,"actorUserId")
  VALUES(p_tenant,p_phone,p_conversation,'assign',jsonb_build_object('assignedTo',p_actor),p_actor),
    (p_tenant,p_phone,p_conversation,'pause',jsonb_build_object('reason','Conversation claimed by a team member.'),p_actor);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.activate_company_knowledge_revision(p_tenant text,p_document uuid,p_revision uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public."CompanyKnowledgeDocument"%ROWTYPE; r public."CompanyKnowledgeRevision"%ROWTYPE; s public."CompanyWhatsAppAiSettings"%ROWTYPE; duplicate_id uuid; chunk_rows integer;
BEGIN
  SELECT * INTO d FROM public."CompanyKnowledgeDocument" WHERE id=p_document AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR d.status='removing' THEN RETURN jsonb_build_object('ok',false,'reason','document_unavailable'); END IF;
  SELECT * INTO r FROM public."CompanyKnowledgeRevision" WHERE id=p_revision AND "documentId"=p_document AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR r.status<>'processing' OR r."reindexJobId" IS NOT NULL OR r."indexedCount"<>r."chunkCount" OR r."chunkCount"=0 THEN
    RETURN jsonb_build_object('ok',false,'reason','incomplete');
  END IF;
  IF EXISTS(SELECT 1 FROM public."CompanyKnowledgeReindex" WHERE "tenantId"=p_tenant AND status='processing') THEN RETURN jsonb_build_object('ok',false,'reason','reindex_active'); END IF;
  INSERT INTO public."CompanyWhatsAppAiSettings"("tenantId") VALUES(p_tenant) ON CONFLICT("tenantId") DO NOTHING;
  SELECT * INTO s FROM public."CompanyWhatsAppAiSettings" WHERE "tenantId"=p_tenant FOR UPDATE;
  IF r."embeddingProvider"<>s."embeddingProvider" OR r."embeddingModel"<>s."embeddingModel" OR r."embeddingDimensions"<>s."embeddingDimensions" THEN
    RETURN jsonb_build_object('ok',false,'reason','embedding_profile_mismatch');
  END IF;
  SELECT count(*) INTO chunk_rows FROM public."CompanyKnowledgeChunk" WHERE "tenantId"=p_tenant AND "documentId"=p_document AND "revisionId"=p_revision;
  IF chunk_rows<>r."chunkCount" THEN RETURN jsonb_build_object('ok',false,'reason','incomplete'); END IF;
  SELECT id INTO duplicate_id FROM public."CompanyKnowledgeDocument"
    WHERE "tenantId"=p_tenant AND "sourceKind"=d."sourceKind" AND "contentHash"=r."contentHash" AND id<>p_document LIMIT 1;
  IF duplicate_id IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'reason','duplicate','documentId',duplicate_id); END IF;
  IF d."activeRevisionId" IS NOT NULL THEN
    UPDATE public."CompanyKnowledgeRevision" SET status='superseded',"updatedAt"=now()
    WHERE id=d."activeRevisionId" AND "tenantId"=p_tenant;
  END IF;
  UPDATE public."CompanyKnowledgeRevision" SET status='ready',"updatedAt"=now() WHERE id=p_revision AND "tenantId"=p_tenant;
  UPDATE public."CompanyKnowledgeDocument" SET "activeRevisionId"=p_revision,"contentHash"=r."contentHash",status='ready',title=r.title,"updatedAt"=now()
  WHERE id=p_document AND "tenantId"=p_tenant;
  RETURN jsonb_build_object('ok',true,'documentId',p_document,'revisionId',p_revision);
END $$;

CREATE OR REPLACE FUNCTION public.activate_company_knowledge_reindex(p_tenant text,p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public."CompanyKnowledgeReindex"%ROWTYPE; expected integer; ready_count integer; complete_chunks integer;
BEGIN
  SELECT * INTO j FROM public."CompanyKnowledgeReindex" WHERE id=p_job AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR j.status<>'processing' THEN RETURN jsonb_build_object('ok',false,'reason','job_not_active'); END IF;
  PERFORM 1 FROM public."CompanyWhatsAppAiSettings" WHERE "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public."CompanyWhatsAppAiSettings" s WHERE s."tenantId"=p_tenant AND s."embeddingProvider"=j."oldEmbeddingProvider" AND s."embeddingModel"=j."oldEmbeddingModel") THEN
    RETURN jsonb_build_object('ok',false,'reason','profile_changed');
  END IF;
  PERFORM 1 FROM public."CompanyKnowledgeDocument" WHERE "tenantId"=p_tenant ORDER BY id FOR UPDATE;
  SELECT count(*) INTO expected FROM public."CompanyKnowledgeDocument" WHERE "tenantId"=p_tenant AND status='ready' AND "activeRevisionId" IS NOT NULL;
  SELECT count(*) INTO ready_count
  FROM public."CompanyKnowledgeDocument" d
  JOIN public."CompanyKnowledgeRevision" r ON r."documentId"=d.id AND r."tenantId"=d."tenantId"
  WHERE d."tenantId"=p_tenant AND d.status='ready' AND r."reindexJobId"=p_job AND r."baseRevisionId"=d."activeRevisionId"
    AND r.status='processing' AND r."chunkCount">0 AND r."indexedCount"=r."chunkCount"
    AND r."embeddingProvider"=j."newEmbeddingProvider" AND r."embeddingModel"=j."newEmbeddingModel";
  SELECT count(*) INTO complete_chunks
  FROM public."CompanyKnowledgeRevision" r
  WHERE r."tenantId"=p_tenant AND r."reindexJobId"=p_job AND r.status='processing'
    AND (SELECT count(*) FROM public."CompanyKnowledgeChunk" c WHERE c."tenantId"=p_tenant AND c."revisionId"=r.id)=r."chunkCount";
  IF expected<>j."documentCount" OR ready_count<>j."documentCount" OR complete_chunks<>j."documentCount" THEN
    RETURN jsonb_build_object('ok',false,'reason','incomplete','expected',j."documentCount",'ready',ready_count,'completeChunks',complete_chunks);
  END IF;
  UPDATE public."CompanyKnowledgeRevision" old SET status='superseded',"updatedAt"=now()
  FROM public."CompanyKnowledgeRevision" replacement
  WHERE replacement."tenantId"=p_tenant AND replacement."reindexJobId"=p_job AND old.id=replacement."baseRevisionId";
  UPDATE public."CompanyKnowledgeRevision" SET status='ready',"updatedAt"=now()
  WHERE "tenantId"=p_tenant AND "reindexJobId"=p_job AND status='processing';
  UPDATE public."CompanyKnowledgeDocument" d SET "activeRevisionId"=r.id,"updatedAt"=now()
  FROM public."CompanyKnowledgeRevision" r
  WHERE d."tenantId"=p_tenant AND r."tenantId"=p_tenant AND r."reindexJobId"=p_job AND r."documentId"=d.id;
  UPDATE public."CompanyWhatsAppAiSettings" SET "embeddingProvider"=j."newEmbeddingProvider","embeddingModel"=j."newEmbeddingModel","embeddingDimensions"=768,"updatedAt"=now()
  WHERE "tenantId"=p_tenant;
  UPDATE public."CompanyKnowledgeReindex" SET status='ready',error=NULL,"updatedAt"=now() WHERE id=p_job AND "tenantId"=p_tenant;
  RETURN jsonb_build_object('ok',true,'jobId',p_job,'documentCount',ready_count);
END $$;

CREATE OR REPLACE FUNCTION public.begin_company_knowledge_reindex(p_tenant text,p_actor text,p_provider text,p_model text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public."CompanyWhatsAppAiSettings"%ROWTYPE; j uuid; n integer;
BEGIN
  INSERT INTO public."CompanyWhatsAppAiSettings"("tenantId") VALUES(p_tenant) ON CONFLICT("tenantId") DO NOTHING;
  SELECT * INTO s FROM public."CompanyWhatsAppAiSettings" WHERE "tenantId"=p_tenant FOR UPDATE;
  IF s."embeddingProvider"=p_provider AND s."embeddingModel"=p_model THEN RETURN jsonb_build_object('ok',true,'unchanged',true); END IF;
  IF EXISTS(SELECT 1 FROM public."CompanyKnowledgeReindex" WHERE "tenantId"=p_tenant AND status='processing') THEN
    RETURN jsonb_build_object('ok',false,'reason','reindex_active');
  END IF;
  PERFORM 1 FROM public."CompanyKnowledgeDocument" WHERE "tenantId"=p_tenant ORDER BY id FOR UPDATE;
  SELECT count(*) INTO n FROM public."CompanyKnowledgeDocument" WHERE "tenantId"=p_tenant AND status='ready' AND "activeRevisionId" IS NOT NULL;
  IF n=0 THEN
    UPDATE public."CompanyWhatsAppAiSettings" SET "embeddingProvider"=p_provider,"embeddingModel"=p_model,"embeddingDimensions"=768,"updatedAt"=now() WHERE "tenantId"=p_tenant;
    RETURN jsonb_build_object('ok',true,'noDocuments',true);
  END IF;
  INSERT INTO public."CompanyKnowledgeReindex"("tenantId","oldEmbeddingProvider","oldEmbeddingModel","newEmbeddingProvider","newEmbeddingModel","documentCount","createdBy")
  VALUES(p_tenant,s."embeddingProvider",s."embeddingModel",p_provider,p_model,n,p_actor) RETURNING id INTO j;
  INSERT INTO public."CompanyKnowledgeRevision"("tenantId","documentId","baseRevisionId","reindexJobId",status,title,filename,"mimeType","storagePath","contentHash","extractedText","embeddingProvider","embeddingModel","embeddingDimensions","preprocessVersion","createdBy")
  SELECT old."tenantId",d.id,old.id,j,'processing',old.title,old.filename,old."mimeType",old."storagePath",old."contentHash",old."extractedText",p_provider,p_model,768,old."preprocessVersion",p_actor
  FROM public."CompanyKnowledgeDocument" d
  JOIN public."CompanyKnowledgeRevision" old ON old.id=d."activeRevisionId" AND old."tenantId"=d."tenantId" AND old.status='ready'
  WHERE d."tenantId"=p_tenant AND d.status='ready';
  IF (SELECT count(*) FROM public."CompanyKnowledgeRevision" WHERE "tenantId"=p_tenant AND "reindexJobId"=j)<>n THEN
    UPDATE public."CompanyKnowledgeReindex" SET status='failed',error='One or more active knowledge revisions are unavailable.',"updatedAt"=now() WHERE id=j;
    RETURN jsonb_build_object('ok',false,'reason','active_revision_missing','jobId',j);
  END IF;
  RETURN jsonb_build_object('ok',true,'jobId',j,'documentCount',n);
END $$;

CREATE OR REPLACE FUNCTION public.remove_company_knowledge_document(p_tenant text,p_document uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public."CompanyKnowledgeDocument" SET status='removing',"activeRevisionId"=NULL,"updatedAt"=now()
  WHERE id=p_document AND "tenantId"=p_tenant;
  RETURN FOUND;
END $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'claim_whatsapp_ai_run(text,uuid)',
    'reserve_whatsapp_ai_send(text,uuid,bigint)',
    'pause_whatsapp_ai(text,text,uuid,text,text,text)',
    'assign_whatsapp_conversation(text,text,uuid,text,text)',
    'claim_whatsapp_conversation(text,text,uuid,text)',
    'resume_whatsapp_ai(text,text,uuid,text)',
    'complete_whatsapp_ai_handoff(text,uuid,text,text,jsonb,jsonb)',
    'match_company_knowledge(text,extensions.vector,integer)',
    'activate_company_knowledge_revision(text,uuid,uuid)',
    'activate_company_knowledge_reindex(text,uuid)',
    'begin_company_knowledge_reindex(text,text,text,text)',
    'remove_company_knowledge_document(text,uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated',f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_ai_run(text,uuid),public.reserve_whatsapp_ai_send(text,uuid,bigint),public.pause_whatsapp_ai(text,text,uuid,text,text,text),public.resume_whatsapp_ai(text,text,uuid,text),public.complete_whatsapp_ai_handoff(text,uuid,text,text,jsonb,jsonb),public.match_company_knowledge(text,extensions.vector,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.assign_whatsapp_conversation(text,text,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_conversation(text,text,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.activate_company_knowledge_revision(text,uuid,uuid),public.remove_company_knowledge_document(text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.activate_company_knowledge_reindex(text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.begin_company_knowledge_reindex(text,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.broadcast_whatsapp_ai_conversation_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW."aiMode" IS NOT DISTINCT FROM OLD."aiMode"
    AND NEW."needsHuman" IS NOT DISTINCT FROM OLD."needsHuman"
    AND NEW."assignedTo" IS NOT DISTINCT FROM OLD."assignedTo"
    AND NEW."handoffReason" IS NOT DISTINCT FROM OLD."handoffReason"
    AND NEW."handoffReasonCode" IS NOT DISTINCT FROM OLD."handoffReasonCode"
    AND NEW."aiStateVersion" IS NOT DISTINCT FROM OLD."aiStateVersion" THEN RETURN NEW; END IF;
  PERFORM public.broadcast_whatsapp_inbox_event(NEW."tenantId",NEW."phoneNumberId",'conversation.updated',jsonb_build_object(
    'conversationId',NEW.id,'id',NEW.id,'recipient',NEW.recipient,'profileName',NEW."profileName",'partyId',NEW."partyId",
    'lastMessageAt',NEW."lastMessageAt",'lastInboundAt',NEW."lastInboundAt",'preview',NEW.preview,
    'aiMode',NEW."aiMode",'aiStateVersion',NEW."aiStateVersion",'needsHuman',NEW."needsHuman",
    'handoffReason',NEW."handoffReason",'handoffReasonCode',NEW."handoffReasonCode",'assignedTo',NEW."assignedTo",
    'conversation',jsonb_build_object('id',NEW.id,'recipient',NEW.recipient,'profileName',NEW."profileName",'partyId',NEW."partyId",
      'lastMessageAt',NEW."lastMessageAt",'lastInboundAt',NEW."lastInboundAt",'preview',NEW.preview,'aiMode',NEW."aiMode",
      'aiStateVersion',NEW."aiStateVersion",'needsHuman',NEW."needsHuman",'handoffReason',NEW."handoffReason",
      'handoffReasonCode',NEW."handoffReasonCode",'assignedTo',NEW."assignedTo")));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "WhatsAppConversation_ai_broadcast" ON public."WhatsAppConversation";
CREATE TRIGGER "WhatsAppConversation_ai_broadcast" AFTER UPDATE OF "aiMode","aiStateVersion","needsHuman","handoffReason","handoffReasonCode","assignedTo"
ON public."WhatsAppConversation" FOR EACH ROW EXECUTE FUNCTION public.broadcast_whatsapp_ai_conversation_state();
REVOKE ALL ON FUNCTION public.broadcast_whatsapp_ai_conversation_state() FROM PUBLIC,anon,authenticated;

INSERT INTO public."OrgPermissionPolicy"(id,"tenantId","permissionKey",enabled,"createdAt","updatedAt")
SELECT gen_random_uuid()::text,c."tenantId",k,true,now()::text,now()::text FROM public."Company" c CROSS JOIN unnest(ARRAY['settings.ai.view','settings.ai.manage','settings.ai.knowledge','whatsapp.inbox.assign']) k
ON CONFLICT("tenantId","permissionKey") DO NOTHING;

COMMIT;
