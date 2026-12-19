-- Run in a disposable database after the inbox, AI automation, and reply-timing migrations. Rolls back all fixtures.
BEGIN;
SELECT public.ingest_whatsapp_inbox('test-a','phone-a','923001234567','Client','wamid-1','{"type":"text","text":"Hello"}',now());
SELECT public.ingest_whatsapp_inbox('test-a','phone-a','923001234567','Client','wamid-1','{"type":"text","text":"Hello"}',now());
SELECT public.ingest_whatsapp_inbox('test-b','phone-b','923001234567','Other client','wamid-1','{"type":"text","text":"Private"}',now());
DO $$ DECLARE c uuid; attachment_id uuid; s bigint; page jsonb; next_page jsonb; thread jsonb; first_id uuid; claimed uuid; second_claim uuid; BEGIN
 IF (SELECT count(*) FROM "WhatsAppInboxMessage" WHERE "tenantId"='test-a')<>1 THEN RAISE EXCEPTION 'Duplicate inbound message'; END IF;
 IF public.unread_whatsapp_inbox('test-a','phone-a','user-a')<>1 THEN RAISE EXCEPTION 'Unread incorrect'; END IF;
 SELECT id INTO c FROM "WhatsAppConversation" WHERE "tenantId"='test-a'; SELECT max(seq) INTO s FROM "WhatsAppInboxMessage" WHERE "tenantId"='test-a';
 thread:=public.whatsapp_inbox_thread('test-a','phone-a',c,0,50);
 IF jsonb_array_length(thread->'messages')<>1 OR thread->'conversation'->>'id'<>c::text THEN RAISE EXCEPTION 'Batched thread snapshot is incorrect'; END IF;
 PERFORM public.read_whatsapp_inbox('test-a',c,'user-a',s);
 PERFORM public.read_whatsapp_inbox('test-a',c,'user-a',0);
 IF public.unread_whatsapp_inbox('test-a','phone-a','user-a')<>0 THEN RAISE EXCEPTION 'Read watermark regressed'; END IF;
 IF public.unread_whatsapp_inbox('test-a','phone-a','user-b')<>1 THEN RAISE EXCEPTION 'Read leaked between users'; END IF;
 IF public.unread_whatsapp_inbox('test-a','phone-b','user-b')<>0 THEN RAISE EXCEPTION 'Sender isolation failed'; END IF;
 IF public.list_whatsapp_inbox('test-a','phone-a','user-a','Private')->'conversations'<>'[]'::jsonb THEN RAISE EXCEPTION 'Search leaked across tenants'; END IF;
 IF public.list_whatsapp_inbox('test-a','phone-a','user-a','',true)->'conversations'<>'[]'::jsonb THEN RAISE EXCEPTION 'Unread filter failed'; END IF;
 IF (public.list_whatsapp_inbox('test-a','phone-a','user-b')->>'unread')::bigint<>1 THEN RAISE EXCEPTION 'Combined unread total is incorrect'; END IF;
 IF jsonb_array_length(public.list_whatsapp_inbox('test-a','phone-a','user-b','',true)->'conversations')<>1 THEN RAISE EXCEPTION 'Unread list count is incorrect'; END IF;
 INSERT INTO "WhatsAppConversation"("tenantId","phoneNumberId",recipient,"profileName","lastMessageAt",preview)
 VALUES('test-a','phone-a','923001234568','Second client',now()+interval '1 second','Second');
 page:=public.list_whatsapp_inbox('test-a','phone-a','user-a','',false,0,NULL,NULL,1);
 IF jsonb_array_length(page->'conversations')<>1 OR page->>'hasMore'<>'true' THEN RAISE EXCEPTION 'First cursor page is incorrect'; END IF;
 first_id:=(page->'conversations'->0->>'id')::uuid;
 next_page:=public.list_whatsapp_inbox('test-a','phone-a','user-a','',false,0,(page->'nextCursor'->>'lastMessageAt')::timestamptz,(page->'nextCursor'->>'id')::uuid,1);
 IF jsonb_array_length(next_page->'conversations')<>1 OR (next_page->'conversations'->0->>'id')::uuid=first_id THEN RAISE EXCEPTION 'Cursor page repeated or skipped a conversation'; END IF;
 INSERT INTO "WhatsAppInboxAttachment"("tenantId","phoneNumberId","storagePath",mime,filename)
 VALUES('test-a','phone-a','test-a/phone-a/lease','image/jpeg','lease.jpg') RETURNING id INTO attachment_id;
 UPDATE "WhatsAppInboxAttachment" SET "leaseUntil"=now()+interval '90 seconds' WHERE id=attachment_id AND ("leaseUntil" IS NULL OR "leaseUntil"<now()) RETURNING id INTO claimed;
 UPDATE "WhatsAppInboxAttachment" SET "leaseUntil"=now()+interval '90 seconds' WHERE id=attachment_id AND ("leaseUntil" IS NULL OR "leaseUntil"<now()) RETURNING id INTO second_claim;
 IF claimed IS NULL OR second_claim IS NOT NULL THEN RAISE EXCEPTION 'Incoming media lease was not exclusive'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='WhatsAppInboxMessage_broadcast' AND tgfoid='public.broadcast_whatsapp_inbox_message()'::regprocedure) THEN RAISE EXCEPTION 'Message broadcast trigger is missing'; END IF;
 IF position('requestId' in pg_get_functiondef('public.broadcast_whatsapp_inbox_message()'::regprocedure))=0 THEN RAISE EXCEPTION 'Optimistic send request ID missing from Broadcast payload'; END IF;
 INSERT INTO "WhatsAppInboxMessage"("tenantId","phoneNumberId","conversationId","requestId",direction,status,payload)
 VALUES('test-a','phone-a',c,'11111111-1111-4111-8111-111111111111','outbound','sending','{"type":"text","text":"optimistic"}');
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='WhatsAppInboxRead_broadcast' AND tgfoid='public.broadcast_whatsapp_inbox_read()'::regprocedure) THEN RAISE EXCEPTION 'Read marker broadcast trigger is missing'; END IF;
 PERFORM public.receipt_whatsapp_inbox('test-a','phone-a','wamid-early','read');
 INSERT INTO "WhatsAppInboxMessage"("tenantId","conversationId","phoneNumberId","providerMessageId",direction,status,payload) VALUES('test-a',c,'phone-a','wamid-early','outbound','sent','{}');
 PERFORM public.receipt_whatsapp_inbox('test-a','phone-a','wamid-early','sent');
 IF (SELECT status FROM "WhatsAppInboxMessage" WHERE "providerMessageId"='wamid-early')<>'read' THEN RAISE EXCEPTION 'Early receipt lost'; END IF;
 PERFORM public.receipt_whatsapp_inbox('test-a','phone-a','wamid-early','failed');
 IF (SELECT status FROM "WhatsAppInboxMessage" WHERE "providerMessageId"='wamid-early')<>'read' THEN RAISE EXCEPTION 'Read regressed to failed'; END IF;
END $$;
-- The AI migration atomically creates one audit run per accepted inbound and
-- retains the old active corpus until every staged embedding is complete.
INSERT INTO public."CompanyWhatsAppAiSettings"("tenantId","autoReplyEnabled") VALUES('test-ai',true);
SELECT public.ingest_whatsapp_inbox('test-ai','phone-ai','923001234569','AI client','wamid-ai-1','{"type":"text","text":"Need help"}',now());
SELECT public.ingest_whatsapp_inbox('test-ai','phone-ai','923001234569','AI client','wamid-ai-1','{"type":"text","text":"Need help"}',now());

DO $$ DECLARE c uuid; run_id uuid; second_run uuid; latest_run uuid; job_id uuid; document_id uuid; old_revision uuid; new_revision uuid; replacement_revision uuid; mismatched_revision uuid; embedding extensions.vector(768); decision jsonb; state_version bigint; BEGIN
  SELECT id INTO c FROM public."WhatsAppConversation" WHERE "tenantId"='test-ai' AND recipient='923001234569';
  SELECT id INTO run_id FROM public."WhatsAppAiRun" WHERE "tenantId"='test-ai' AND "inboundWaMessageId"='wamid-ai-1';
  IF run_id IS NULL OR (SELECT count(*) FROM public."WhatsAppAiRun" WHERE "tenantId"='test-ai' AND "inboundWaMessageId"='wamid-ai-1')<>1 THEN RAISE EXCEPTION 'Inbound audit was not deduplicated'; END IF;
  UPDATE public."WhatsAppAiRun" SET "timingsMs"='{"preflight":2,"metaSend":3,"customerResponse":25}'::jsonb WHERE id=run_id AND "tenantId"='test-ai';
  IF (SELECT "timingsMs"->>'customerResponse' FROM public."WhatsAppAiRun" WHERE id=run_id AND "tenantId"='test-ai')<>'25' THEN RAISE EXCEPTION 'AI timing samples were not persisted'; END IF;
  IF NOT (public.claim_whatsapp_ai_run('test-ai',run_id)->>'ok')::boolean THEN RAISE EXCEPTION 'AI run could not be claimed'; END IF;
  IF NOT public.complete_whatsapp_ai_handoff('test-ai',run_id,'Asked for a person','asks_human','{"kind":"handoff"}','[]') THEN RAISE EXCEPTION 'Handoff was not committed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public."WhatsAppConversation" WHERE id=c AND "tenantId"='test-ai' AND "aiMode"='paused' AND "needsHuman") THEN RAISE EXCEPTION 'Handoff did not pause AI'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public."WhatsAppConversationEvent" WHERE "tenantId"='test-ai' AND "conversationId"=c AND "eventType"='handoff') THEN RAISE EXCEPTION 'Handoff event was not recorded'; END IF;
  IF (public.claim_whatsapp_ai_run('test-other',run_id)->>'ok') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Cross-tenant AI run access was allowed'; END IF;
  PERFORM public.resume_whatsapp_ai('test-ai','phone-ai',c,'admin-a');
  PERFORM public.ingest_whatsapp_inbox('test-ai','phone-ai','923001234569','AI client','wamid-ai-2','{"type":"text","text":"Can I get help?"}',now()+interval '1 second');
  SELECT id INTO second_run FROM public."WhatsAppAiRun" WHERE "tenantId"='test-ai' AND "inboundWaMessageId"='wamid-ai-2';
  decision := public.claim_whatsapp_ai_run('test-ai',second_run);
  IF decision->>'ok'<>'true' THEN RAISE EXCEPTION 'Second AI run could not be claimed'; END IF;
  state_version := (decision->>'stateVersion')::bigint;
  PERFORM public.ingest_whatsapp_inbox('test-ai','phone-ai','923001234569','AI client','wamid-ai-3','{"type":"text","text":"One more question"}',now()+interval '2 seconds');
  SELECT id INTO latest_run FROM public."WhatsAppAiRun" WHERE "tenantId"='test-ai' AND "inboundWaMessageId"='wamid-ai-3';
  IF public.reserve_whatsapp_ai_send('test-ai',second_run,state_version) THEN RAISE EXCEPTION 'AI reserved a reply after a newer inbound arrived'; END IF;
  IF NOT public.pause_whatsapp_ai('test-ai','phone-ai',c,'admin-a','Human took over.','human_reply') THEN RAISE EXCEPTION 'Human takeover failed'; END IF;
  IF public.reserve_whatsapp_ai_send('test-ai',second_run,state_version) THEN RAISE EXCEPTION 'AI reserved a reply after human takeover'; END IF;
  PERFORM public.ingest_whatsapp_inbox('test-ai','phone-ai','923001234569','AI client','wamid-ai-old','{"type":"text","text":"Older delivery"}',now()-interval '1 second');
  IF (SELECT "lastInboundMessageId" FROM public."WhatsAppConversation" WHERE id=c)<>(SELECT "inboundMessageId" FROM public."WhatsAppAiRun" WHERE id=latest_run) THEN RAISE EXCEPTION 'Out-of-order inbound replaced the latest message'; END IF;

  embedding := (ARRAY[1.0::real] || array_fill(0::real, ARRAY[767]))::extensions.vector(768);
  document_id := gen_random_uuid(); old_revision := gen_random_uuid();
  INSERT INTO public."CompanyKnowledgeDocument"(id,"tenantId",title,"sourceKind","contentHash",status)
  VALUES(document_id,'test-ai','Business hours','faq','hours-hash','ready');
  INSERT INTO public."CompanyKnowledgeRevision"(id,"tenantId","documentId",status,title,filename,"mimeType","storagePath","contentHash","extractedText","embeddingProvider","embeddingModel","embeddingDimensions","chunkCount","indexedCount")
  VALUES(old_revision,'test-ai',document_id,'ready','Business hours','Business hours','text/plain','','hours-hash','Open Monday to Friday','gemini','gemini-embedding-001',768,1,1);
  UPDATE public."CompanyKnowledgeDocument" SET "activeRevisionId"=old_revision WHERE id=document_id AND "tenantId"='test-ai';
  INSERT INTO public."CompanyKnowledgeChunk"("tenantId","documentId","revisionId","chunkIndex",text,embedding,"contentHash")
  VALUES('test-ai',document_id,old_revision,0,'Open Monday to Friday',embedding,'hours-chunk');
  IF (SELECT count(*) FROM public.match_company_knowledge('test-other',embedding,6))<>0 THEN RAISE EXCEPTION 'Knowledge retrieval crossed company scope'; END IF;
  job_id := (public.begin_company_knowledge_reindex('test-ai','admin-a','cloudflare_workers_ai','@cf/baai/bge-base-en-v1.5')->>'jobId')::uuid;
  IF job_id IS NULL THEN RAISE EXCEPTION 'Reindex job did not start'; END IF;
  IF (SELECT "activeRevisionId" FROM public."CompanyKnowledgeDocument" WHERE id=document_id)<>old_revision THEN RAISE EXCEPTION 'Staged reindex replaced active content early'; END IF;
  SELECT id INTO new_revision FROM public."CompanyKnowledgeRevision" WHERE "tenantId"='test-ai' AND "reindexJobId"=job_id;
  decision := public.activate_company_knowledge_reindex('test-ai',job_id);
  IF decision->>'ok'<>'false' OR (SELECT "activeRevisionId" FROM public."CompanyKnowledgeDocument" WHERE id=document_id)<>old_revision THEN RAISE EXCEPTION 'Partially indexed reindex was activated'; END IF;
  UPDATE public."CompanyKnowledgeRevision" SET "chunkCount"=1,"indexedCount"=1 WHERE id=new_revision AND "tenantId"='test-ai';
  INSERT INTO public."CompanyKnowledgeChunk"("tenantId","documentId","revisionId","chunkIndex",text,embedding,"contentHash")
  VALUES('test-ai',document_id,new_revision,0,'Open Monday to Friday',embedding,'hours-chunk-new');
  decision := public.activate_company_knowledge_reindex('test-ai',job_id);
  IF decision->>'ok'<>'true' THEN RAISE EXCEPTION 'Complete reindex was not activated: %',decision; END IF;
  IF (SELECT "activeRevisionId" FROM public."CompanyKnowledgeDocument" WHERE id=document_id)<>new_revision THEN RAISE EXCEPTION 'New revision was not atomically activated'; END IF;
  IF (SELECT status FROM public."CompanyKnowledgeRevision" WHERE id=old_revision)<>'superseded' THEN RAISE EXCEPTION 'Old revision was not retired'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public."CompanyWhatsAppAiSettings" WHERE "tenantId"='test-ai' AND "embeddingProvider"='cloudflare_workers_ai' AND "embeddingModel"='@cf/baai/bge-base-en-v1.5') THEN RAISE EXCEPTION 'Embedding profile did not change atomically'; END IF;
  IF (SELECT count(*) FROM public.match_company_knowledge('test-ai',embedding,6))<>1 OR (SELECT count(*) FROM public.match_company_knowledge('test-other',embedding,6))<>0 THEN RAISE EXCEPTION 'Active retrieval profile or tenant filter is incorrect'; END IF;
  replacement_revision := gen_random_uuid();
  INSERT INTO public."CompanyKnowledgeRevision"(id,"tenantId","documentId","baseRevisionId",status,title,filename,"mimeType","storagePath","contentHash","extractedText","embeddingProvider","embeddingModel","embeddingDimensions","chunkCount","indexedCount")
  VALUES(replacement_revision,'test-ai',document_id,new_revision,'processing','Business hours','Business hours','text/plain','','replacement-hash','Updated hours','cloudflare_workers_ai','@cf/baai/bge-base-en-v1.5',768,1,1);
  decision := public.activate_company_knowledge_revision('test-ai',document_id,replacement_revision);
  IF decision->>'ok'<>'false' OR (SELECT "activeRevisionId" FROM public."CompanyKnowledgeDocument" WHERE id=document_id)<>new_revision THEN RAISE EXCEPTION 'Incomplete replacement replaced active content'; END IF;
  INSERT INTO public."CompanyKnowledgeChunk"("tenantId","documentId","revisionId","chunkIndex",text,embedding,"contentHash")
  VALUES('test-ai',document_id,replacement_revision,0,'Updated hours',embedding,'updated-hours');
  decision := public.activate_company_knowledge_revision('test-ai',document_id,replacement_revision);
  IF decision->>'ok'<>'true' OR (SELECT "activeRevisionId" FROM public."CompanyKnowledgeDocument" WHERE id=document_id)<>replacement_revision THEN RAISE EXCEPTION 'Complete replacement was not activated'; END IF;
  IF (SELECT status FROM public."CompanyKnowledgeRevision" WHERE id=new_revision)<>'superseded' THEN RAISE EXCEPTION 'Replacement did not retain a revision history'; END IF;
  mismatched_revision := gen_random_uuid();
  INSERT INTO public."CompanyKnowledgeRevision"(id,"tenantId","documentId",status,title,filename,"mimeType","storagePath","contentHash","extractedText","embeddingProvider","embeddingModel","embeddingDimensions","chunkCount","indexedCount")
  VALUES(mismatched_revision,'test-ai',document_id,'processing','Business hours','Business hours','text/plain','','old-hash','Open Monday to Friday','gemini','gemini-embedding-001',768,1,1);
  decision := public.activate_company_knowledge_revision('test-ai',document_id,mismatched_revision);
  IF decision->>'ok'<>'false' OR decision->>'reason'<>'embedding_profile_mismatch' THEN RAISE EXCEPTION 'An unpinned embedding revision was accepted'; END IF;
  PERFORM public.remove_company_knowledge_document('test-ai',document_id);
  IF (SELECT count(*) FROM public.match_company_knowledge('test-ai',embedding,6))<>0 THEN RAISE EXCEPTION 'Removed knowledge remained searchable'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public."CompanyKnowledgeChunk"'::regclass) OR has_table_privilege('authenticated','public."CompanyKnowledgeChunk"','SELECT') THEN RAISE EXCEPTION 'Knowledge RLS or grants are unsafe'; END IF;
  IF (SELECT public FROM storage.buckets WHERE id='company-whatsapp-knowledge') OR (SELECT file_size_limit FROM storage.buckets WHERE id='company-whatsapp-knowledge')<>26214400 THEN RAISE EXCEPTION 'Knowledge storage must remain private with a 25 MB limit'; END IF;
  INSERT INTO public."WhatsAppHandoffNotification"("tenantId","handoffRunId",channel,recipient,status)
  VALUES('test-ai',run_id,'email','handoff-test@example.com','pending');
  BEGIN
    INSERT INTO public."WhatsAppHandoffNotification"("tenantId","handoffRunId",channel,recipient,status)
    VALUES('test-ai',run_id,'email','handoff-test@example.com','pending');
    RAISE EXCEPTION 'Duplicate handoff notification was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM public."WhatsAppHandoffNotification" WHERE "handoffRunId"=run_id AND channel='email' AND recipient='handoff-test@example.com')<>1 THEN RAISE EXCEPTION 'Handoff notification attempts were not deduplicated'; END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='whatsapp_inbox_realtime' AND NOT rolcanlogin AND NOT rolinherit) THEN RAISE EXCEPTION 'Isolated Realtime role is missing or login-capable'; END IF;
 IF NOT pg_has_role('authenticator','whatsapp_inbox_realtime','MEMBER') THEN RAISE EXCEPTION 'Supabase authenticator cannot assume the isolated role'; END IF;
 IF NOT has_table_privilege('whatsapp_inbox_realtime','realtime.messages','SELECT') THEN RAISE EXCEPTION 'Realtime role cannot read Broadcast messages'; END IF;
 IF has_table_privilege('whatsapp_inbox_realtime','public."WhatsAppInboxMessage"','SELECT') THEN RAISE EXCEPTION 'Realtime role has ERP message table access'; END IF;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='realtime.messages'::regclass) THEN RAISE EXCEPTION 'Realtime message RLS is disabled'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='realtime' AND tablename='messages' AND 'whatsapp_inbox_realtime'=ANY(roles)) THEN RAISE EXCEPTION 'Topic authorization policy is missing'; END IF;
END $$;
DO $$ DECLARE c uuid; resumed integer; BEGIN
 PERFORM public.ingest_whatsapp_inbox('test-auto','phone-auto','923001230001','Auto client','wamid-auto-1','{"type":"text","text":"Hello"}',now());
 SELECT id INTO c FROM public."WhatsAppConversation" WHERE "tenantId"='test-auto' AND recipient='923001230001';
 PERFORM public.pause_whatsapp_ai('test-auto','phone-auto',c,'admin-a','Customer asked for a person.','handoff');
 IF NOT EXISTS (SELECT 1 FROM public."WhatsAppConversation" WHERE id=c AND "aiMode"='paused' AND "needsHuman" AND "needsHumanSince" IS NOT NULL) THEN RAISE EXCEPTION 'Handoff did not set the needs-human clock'; END IF;

 -- Not due yet: nothing resumes.
 resumed := public.auto_resume_stale_whatsapp_ai('test-auto','phone-auto',c);
 IF resumed<>0 THEN RAISE EXCEPTION 'Auto-resume ran before 24 hours'; END IF;
 UPDATE public."WhatsAppConversation" SET "needsHumanSince"=now()-interval '23 hours' WHERE id=c;
 resumed := public.auto_resume_stale_whatsapp_ai('test-auto','phone-auto',c);
 IF resumed<>0 THEN RAISE EXCEPTION 'Auto-resume ran at 23 hours'; END IF;

 -- Due: AI comes back, the flag clears, and a resume event is recorded.
 UPDATE public."WhatsAppConversation" SET "needsHumanSince"=now()-interval '25 hours' WHERE id=c;
 resumed := public.auto_resume_stale_whatsapp_ai('test-auto','phone-auto',c);
 IF resumed<>1 THEN RAISE EXCEPTION 'Auto-resume did not run after 24 hours'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public."WhatsAppConversation" WHERE id=c AND "aiMode"='active' AND NOT "needsHuman" AND "needsHumanSince" IS NULL AND "handoffReason" IS NULL) THEN RAISE EXCEPTION 'Auto-resume did not restore AI state'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public."WhatsAppConversationEvent" WHERE "conversationId"=c AND "eventType"='resume' AND details->>'reason'='auto_resume_24h') THEN RAISE EXCEPTION 'Auto-resume event was not recorded'; END IF;

 -- A team reply restarts the clock, so an active conversation is not resumed underneath the agent.
 PERFORM public.pause_whatsapp_ai('test-auto','phone-auto',c,'admin-a','A team member replied.','human_reply');
 UPDATE public."WhatsAppConversation" SET "needsHumanSince"=now()-interval '25 hours' WHERE id=c;
 PERFORM public.pause_whatsapp_ai('test-auto','phone-auto',c,'admin-a','A team member replied.','human_reply');
 IF public.auto_resume_stale_whatsapp_ai('test-auto','phone-auto',c)<>0 THEN RAISE EXCEPTION 'Team reply did not restart the needs-human clock'; END IF;

 -- Another tenant cannot resume this conversation.
 UPDATE public."WhatsAppConversation" SET "needsHumanSince"=now()-interval '25 hours' WHERE id=c;
 IF public.auto_resume_stale_whatsapp_ai('test-other',NULL,NULL)<>0 THEN RAISE EXCEPTION 'Auto-resume crossed tenants'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public."WhatsAppConversation" WHERE id=c AND "aiMode"='paused' AND "needsHuman") THEN RAISE EXCEPTION 'Cross-tenant auto-resume changed the conversation'; END IF;

 -- A manual resume clears the clock.
 PERFORM public.resume_whatsapp_ai('test-auto','phone-auto',c,'admin-a');
 IF (SELECT "needsHumanSince" FROM public."WhatsAppConversation" WHERE id=c) IS NOT NULL THEN RAISE EXCEPTION 'Manual resume left the needs-human clock set'; END IF;
END $$;
ROLLBACK;
