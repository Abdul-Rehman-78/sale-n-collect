-- Merged quota pool: one stored limit for the shared pool.
-- Companion to 20261107210236_email_quota_functions.sql, which already sums both lanes when
-- "poolMode" = 'merged' and checks p_limit against that sum. The SQL logic is unchanged. This
-- migration only stores the single pooled limit that policy.ts passes as p_limit in merged mode.
-- Lane limits ("manualLimit*", "automationLimit*") are kept, so switching back to split restores them.
--
-- Mirrors src/lib/email-center/quota/policy.ts. Keep the rules identical:
--   inherit   -> platform default for both lanes, each less the provider reserve, summed (computed at runtime)
--   unlimited -> no pool cap
--   custom    -> "pooledLimitValue" (whole number of at least 1)
--
-- Backfill (merged rows only). Mixed or malformed lanes fall back to the code defaults (50 each),
-- as resolveLaneLimit does. A platform default changed in AppSetting is not reflected here.
-- Re-running only touches rows still in the default state.

ALTER TABLE public."EmailQuotaPolicy"
  ADD COLUMN IF NOT EXISTS "pooledLimitMode" text NOT NULL DEFAULT 'inherit',
  ADD COLUMN IF NOT EXISTS "pooledLimitValue" integer;

ALTER TABLE public."EmailQuotaPolicy"
  DROP CONSTRAINT IF EXISTS email_quota_policy_pooled_limit_check;

ALTER TABLE public."EmailQuotaPolicy"
  DROP CONSTRAINT IF EXISTS email_quota_policy_pooled_value_check;

ALTER TABLE public."EmailQuotaPolicy"
  ADD CONSTRAINT email_quota_policy_pooled_limit_check
    CHECK ("pooledLimitMode" IN ('inherit', 'unlimited', 'custom')),
  ADD CONSTRAINT email_quota_policy_pooled_value_check
    CHECK (
      ("pooledLimitMode" = 'custom' AND "pooledLimitValue" >= 1)
      OR ("pooledLimitMode" <> 'custom' AND "pooledLimitValue" IS NULL)
    );

UPDATE public."EmailQuotaPolicy" AS p
   SET "pooledLimitMode" = CASE
         WHEN p."manualLimitMode" = 'unlimited' OR p."automationLimitMode" = 'unlimited' THEN 'unlimited'
         WHEN p."manualLimitMode" = 'inherit' AND p."automationLimitMode" = 'inherit' THEN 'inherit'
         ELSE 'custom'
       END,
       "pooledLimitValue" = CASE
         WHEN p."manualLimitMode" = 'unlimited' OR p."automationLimitMode" = 'unlimited' THEN NULL
         WHEN p."manualLimitMode" = 'inherit' AND p."automationLimitMode" = 'inherit' THEN NULL
         ELSE GREATEST(
           1,
           (CASE
              WHEN p."manualLimitMode" = 'custom' AND p."manualLimitValue" >= 1 THEN p."manualLimitValue"
              ELSE GREATEST(0, 50 - CEIL(50 * p."providerReservePercent" / 100.0)::integer)
            END)
           +
           (CASE
              WHEN p."automationLimitMode" = 'custom' AND p."automationLimitValue" >= 1 THEN p."automationLimitValue"
              ELSE GREATEST(0, 50 - CEIL(50 * p."providerReservePercent" / 100.0)::integer)
            END)
         )
       END
 WHERE p."poolMode" = 'merged'
   AND p."pooledLimitMode" = 'inherit'
   AND p."pooledLimitValue" IS NULL;

COMMENT ON COLUMN public."EmailQuotaPolicy"."pooledLimitMode" IS
  'Merged pool limit mode: inherit (sum of platform defaults less reserve), unlimited, or custom. Ignored when poolMode is split.';
COMMENT ON COLUMN public."EmailQuotaPolicy"."pooledLimitValue" IS
  'Merged pool daily limit when pooledLimitMode is custom. Null otherwise.';

-- Rollback (run manually if this migration must be reverted):
-- ALTER TABLE public."EmailQuotaPolicy" DROP CONSTRAINT IF EXISTS email_quota_policy_pooled_value_check;
-- ALTER TABLE public."EmailQuotaPolicy" DROP CONSTRAINT IF EXISTS email_quota_policy_pooled_limit_check;
-- ALTER TABLE public."EmailQuotaPolicy" DROP COLUMN IF EXISTS "pooledLimitValue";
-- ALTER TABLE public."EmailQuotaPolicy" DROP COLUMN IF EXISTS "pooledLimitMode";
