-- WhatsApp AI auto-resume: a conversation flagged "needs human" goes back to the AI
-- once 24 hours pass since its latest needs-human trigger. The clock is stored on
-- the conversation and the check runs on touch (inbound message, inbox load, AI run).

ALTER TABLE public."WhatsAppConversation"
  ADD COLUMN IF NOT EXISTS "needsHumanSince" timestamptz;

-- Backfill flagged rows from their latest handoff, human reply or claim event; fall back to now().
UPDATE public."WhatsAppConversation" c
SET "needsHumanSince" = coalesce(
  (SELECT max(e."createdAt") FROM public."WhatsAppConversationEvent" e
    WHERE e."conversationId"=c.id AND e."eventType" IN ('handoff','human_reply','assign')),
  now())
WHERE c."needsHuman" AND c."needsHumanSince" IS NULL;

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_needs_human_since"
  ON public."WhatsAppConversation" ("tenantId","phoneNumberId","needsHumanSince")
  WHERE "needsHuman";

CREATE OR REPLACE FUNCTION public.complete_whatsapp_ai_handoff(p_tenant text,p_run uuid,p_reason text,p_code text,p_decision jsonb,p_sources jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public."WhatsAppAiRun"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public."WhatsAppAiRun" WHERE id=p_run AND "tenantId"=p_tenant FOR UPDATE;
  IF NOT FOUND OR r.status NOT IN ('processing','sending') THEN RETURN false; END IF;
  UPDATE public."WhatsAppConversation" SET "aiMode"='paused',"needsHuman"=true,"needsHumanSince"=now(),"handoffReason"=p_reason,"handoffReasonCode"=p_code,"handoffRunId"=p_run,"aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL
  WHERE id=r."conversationId" AND "tenantId"=p_tenant AND "lastInboundMessageId"=r."inboundMessageId";
  IF NOT FOUND THEN UPDATE public."WhatsAppAiRun" SET status='stale',"updatedAt"=now() WHERE id=p_run; RETURN false; END IF;
  UPDATE public."WhatsAppAiRun" SET status='handed_off',decision=p_decision,"sourceRefs"=coalesce(p_sources,'[]'::jsonb),"updatedAt"=now() WHERE id=p_run;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details)
  VALUES(p_tenant,r."phoneNumberId",r."conversationId",'handoff',jsonb_build_object('reason',p_reason,'reasonCode',p_code,'runId',p_run,'sourceRefs',coalesce(p_sources,'[]'::jsonb)));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.pause_whatsapp_ai(p_tenant text,p_phone text,p_conversation uuid,p_actor text,p_reason text,p_event text DEFAULT 'pause')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public."WhatsAppConversation" SET "aiMode"='paused',"needsHuman"=CASE WHEN p_event IN ('handoff','human_reply') THEN true ELSE "needsHuman" END,
    "needsHumanSince"=CASE WHEN p_event IN ('handoff','human_reply') THEN now() ELSE "needsHumanSince" END,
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
  UPDATE public."WhatsAppConversation" SET "aiMode"='active',"needsHuman"=false,"needsHumanSince"=NULL,"handoffReason"=NULL,"handoffReasonCode"=NULL,"handoffRunId"=NULL,"aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL
  WHERE id=p_conversation AND "tenantId"=p_tenant AND "phoneNumberId"=p_phone;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType","actorUserId")
  VALUES(p_tenant,p_phone,p_conversation,'resume',p_actor);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.claim_whatsapp_conversation(p_tenant text,p_phone text,p_conversation uuid,p_actor text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public."AppUser" WHERE id=p_actor AND "tenantId"=p_tenant AND active) THEN RETURN false; END IF;
  UPDATE public."WhatsAppConversation" SET "assignedTo"=p_actor,"aiMode"='paused',"needsHuman"=true,"needsHumanSince"=now(),
    "aiStateVersion"="aiStateVersion"+1,"aiReservedRunId"=NULL
  WHERE id=p_conversation AND "tenantId"=p_tenant AND "phoneNumberId"=p_phone;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details,"actorUserId")
  VALUES(p_tenant,p_phone,p_conversation,'assign',jsonb_build_object('assignedTo',p_actor),p_actor),
    (p_tenant,p_phone,p_conversation,'pause',jsonb_build_object('reason','Conversation claimed by a team member.'),p_actor);
  RETURN true;
END $$;

-- Resumes every flagged conversation whose needs-human clock is 24h or older.
-- Optionally scoped to one phone number and/or one conversation. Returns the number resumed.
CREATE OR REPLACE FUNCTION public.auto_resume_stale_whatsapp_ai(p_tenant text, p_phone text DEFAULT NULL, p_conversation uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_count integer;
BEGIN
  -- Self-heal flagged rows that never got a clock (should not happen after the backfill above).
  UPDATE public."WhatsAppConversation" SET "needsHumanSince"=now()
  WHERE "tenantId"=p_tenant AND "needsHuman" AND "needsHumanSince" IS NULL
    AND (p_phone IS NULL OR "phoneNumberId"=p_phone) AND (p_conversation IS NULL OR id=p_conversation);

  WITH resumed AS (
    UPDATE public."WhatsAppConversation" SET "aiMode"='active',"needsHuman"=false,"needsHumanSince"=NULL,
      "handoffReason"=NULL,"handoffReasonCode"=NULL,"handoffRunId"=NULL,"aiReservedRunId"=NULL,"aiStateVersion"="aiStateVersion"+1
    WHERE "tenantId"=p_tenant AND "needsHuman" AND "needsHumanSince" < now() - interval '24 hours'
      AND (p_phone IS NULL OR "phoneNumberId"=p_phone) AND (p_conversation IS NULL OR id=p_conversation)
    RETURNING id,"phoneNumberId"
  ), logged AS (
    INSERT INTO public."WhatsAppConversationEvent"("tenantId","phoneNumberId","conversationId","eventType",details)
    SELECT p_tenant,"phoneNumberId",id,'resume',jsonb_build_object('reason','auto_resume_24h') FROM resumed
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM resumed;
  RETURN coalesce(v_count,0);
END $$;

REVOKE ALL ON FUNCTION public.auto_resume_stale_whatsapp_ai(text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_resume_stale_whatsapp_ai(text,text,uuid) TO service_role;
