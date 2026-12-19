ALTER TABLE public."WhatsAppAiRun"
  ADD COLUMN IF NOT EXISTS "timingsMs" jsonb;

COMMENT ON COLUMN public."WhatsAppAiRun"."timingsMs" IS
  'AI processing timings and provider/model attempt durations; contains no message or recipient content.';

CREATE INDEX IF NOT EXISTS "WhatsAppAiRun_timing_samples_idx"
  ON public."WhatsAppAiRun" ("tenantId", "createdAt" DESC)
  WHERE "timingsMs" IS NOT NULL AND status IN ('answered','handed_off');
