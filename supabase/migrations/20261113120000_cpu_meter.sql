-- Opt-in CPU metering for Vercel Fluid Active CPU investigation.
--
-- Written only when CPU_METER=1 is set on the deployment (see src/lib/cpu-meter.ts).
-- Hobby keeps one hour of runtime logs and gates route-level CPU behind Observability Plus,
-- so samples are stored here instead.
--
-- Apply on the dev Supabase project first. Remove the rows (or drop the table) when done:
--   delete from "CpuMeterSample" where "at" < now() - interval '14 days';

CREATE TABLE IF NOT EXISTS "CpuMeterSample" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "at" timestamptz NOT NULL DEFAULT now(),
  "label" text NOT NULL,
  -- Node process CPU (user + system) spent between start and end, in ms.
  -- Includes other requests running concurrently on the same instance, see "peakConcurrent".
  "cpuMs" real NOT NULL,
  -- CPU used by headless Chromium and its helpers (Linux /proc), in ms. 0 when not applicable.
  "childCpuMs" real NOT NULL DEFAULT 0,
  "wallMs" real NOT NULL,
  -- Highest number of metered operations in flight on this instance while this one ran.
  -- 1 means "cpuMs" is attributable to this operation alone.
  "peakConcurrent" integer NOT NULL DEFAULT 1,
  -- True when this operation ran inside another metered operation (do not sum with its parent).
  "nested" boolean NOT NULL DEFAULT false,
  "ok" boolean NOT NULL DEFAULT true,
  "deploymentId" text,
  "meta" jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS "cpu_meter_sample_label_at_idx" ON "CpuMeterSample" ("label", "at" DESC);
CREATE INDEX IF NOT EXISTS "cpu_meter_sample_at_idx" ON "CpuMeterSample" ("at" DESC);

REVOKE ALL ON TABLE "CpuMeterSample" FROM anon, authenticated;
ALTER TABLE "CpuMeterSample" ENABLE ROW LEVEL SECURITY;

-- Top operations by total cost over the last 7 days. Top-level rows only, so nested
-- metering is not double counted. Read it with the service role / SQL editor.
CREATE OR REPLACE VIEW "CpuMeterSummary" AS
SELECT
  "label",
  count(*)                                        AS "calls",
  round(sum("cpuMs" + "childCpuMs")::numeric, 0)  AS "totalCpuMs",
  round(avg("cpuMs" + "childCpuMs")::numeric, 1)  AS "avgCpuMs",
  round(max("cpuMs" + "childCpuMs")::numeric, 0)  AS "maxCpuMs",
  round(sum("childCpuMs")::numeric, 0)            AS "chromiumCpuMs",
  round(avg("wallMs")::numeric, 0)                AS "avgWallMs",
  count(*) FILTER (WHERE "peakConcurrent" = 1)    AS "cleanSamples"
FROM "CpuMeterSample"
WHERE "at" > now() - interval '7 days'
  AND NOT "nested"
GROUP BY "label"
ORDER BY sum("cpuMs" + "childCpuMs") DESC;

REVOKE ALL ON TABLE "CpuMeterSummary" FROM anon, authenticated;
