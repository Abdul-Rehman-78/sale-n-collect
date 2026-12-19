-- Daily caps on plans: manual and automated email lanes, and Insights assistant questions.
-- NULL = unlimited (same convention as maxTeamMembers).
-- Applied to dev first. Do not apply to production until dev is verified.

ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "dailyManualEmailLimit" integer
  CHECK ("dailyManualEmailLimit" IS NULL OR "dailyManualEmailLimit" >= 1);

ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "dailyAutomationEmailLimit" integer
  CHECK ("dailyAutomationEmailLimit" IS NULL OR "dailyAutomationEmailLimit" >= 1);

ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "dailyAiQuestionLimit" integer
  CHECK ("dailyAiQuestionLimit" IS NULL OR "dailyAiQuestionLimit" >= 1);

-- Legacy keeps the Insights assistant at its previous 30 questions per day.
-- Email lanes stay as they are until the plan is next saved or assigned.
UPDATE "Plan"
SET "dailyAiQuestionLimit" = 30
WHERE "id" = 'plan_legacy' AND "dailyAiQuestionLimit" IS NULL;
