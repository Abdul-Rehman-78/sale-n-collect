-- History of AI provider test-suite runs, so the AI Providers page can show
-- "verified 12 min ago" and flag keys that have not passed in a week.
-- Stores a key fingerprint and the last 4 characters only, never the key.

CREATE TABLE IF NOT EXISTS public."LlmTestRun" (
  "id" text PRIMARY KEY,
  "scope" text NOT NULL,
  "provider" text NOT NULL,
  "slotIndex" integer NOT NULL DEFAULT 0,
  "fingerprint" text NOT NULL DEFAULT '',
  "summary" text NOT NULL,
  "durationMs" integer NOT NULL DEFAULT 0,
  "result" jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "LlmTestRun_scope_provider_slot_createdAt"
  ON public."LlmTestRun" ("scope", "provider", "slotIndex", "createdAt" DESC);

ALTER TABLE public."LlmTestRun" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "llm_test_run_service_role" ON public."LlmTestRun";
CREATE POLICY "llm_test_run_service_role"
  ON public."LlmTestRun"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public."LlmTestRun" FROM anon, authenticated;
