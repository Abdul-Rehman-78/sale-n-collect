-- CPU metering, second round: aggregated light operations and Supabase round trips per operation.
--
-- "calls" is how many calls a row stands for. Single heavy samples write calls = 1. Light operations
-- are summed in memory per label and flushed every CPU_METER_AGGREGATE_MS (default 60 s) as one row.
-- "meta.db" / "meta.dbMs" hold the Supabase round trips and their wall time under the operation.
--
-- Apply on the dev Supabase project before deploying a build with CPU_METER=1.

ALTER TABLE "CpuMeterSample" ADD COLUMN IF NOT EXISTS "calls" integer NOT NULL DEFAULT 1;

DROP VIEW IF EXISTS "CpuMeterSummary";

-- Top operations over the last 7 days. Top-level rows only (nested rows are inside another operation's
-- total). "maxCpuMs" uses single-call rows only, since an aggregated row is a sum.
--
-- Node CPU is process-wide, so a row that overlapped other requests (peakConcurrent > 1) also contains
-- their CPU. "totalCpuMs" is the raw sum; "cleanCpuMs" / "cleanCalls" only use rows that ran alone, and
-- "estCpuMs" scales the clean average to all calls. The view is ordered by "estCpuMs" (falling back to the
-- raw total when a label never ran alone) so overlapping requests do not make cheap, frequent labels
-- look like the hotspots.
CREATE VIEW "CpuMeterSummary" AS
WITH agg AS (
  SELECT
    "label",
    sum("calls")                                                                AS "calls",
    sum("cpuMs" + "childCpuMs")                                                 AS "total",
    max("cpuMs" + "childCpuMs") FILTER (WHERE "calls" = 1)                      AS "max",
    sum("childCpuMs")                                                           AS "chromium",
    sum("wallMs")                                                               AS "wall",
    sum("calls") FILTER (WHERE "peakConcurrent" = 1)                            AS "cleanCalls",
    sum("cpuMs" + "childCpuMs") FILTER (WHERE "peakConcurrent" = 1)             AS "cleanTotal",
    sum(coalesce(("meta" ->> 'db')::numeric, 0))                                AS "db"
  FROM "CpuMeterSample"
  WHERE "at" > now() - interval '7 days'
    AND NOT "nested"
  GROUP BY "label"
)
SELECT
  "label",
  "calls",
  round("total"::numeric, 0)                                                    AS "totalCpuMs",
  round(("total" / nullif("calls", 0))::numeric, 2)                             AS "avgCpuMs",
  round("max"::numeric, 0)                                                      AS "maxCpuMs",
  round("chromium"::numeric, 0)                                                 AS "chromiumCpuMs",
  round(("wall" / nullif("calls", 0))::numeric, 0)                              AS "avgWallMs",
  "cleanCalls"                                                                  AS "cleanSamples",
  "db"                                                                          AS "dbCalls",
  round(("db" / nullif("calls", 0))::numeric, 1)                                AS "avgDbCalls",
  round("cleanTotal"::numeric, 0)                                               AS "cleanCpuMs",
  round(coalesce("cleanTotal" / nullif("cleanCalls", 0) * "calls", "total")::numeric, 0) AS "estCpuMs"
FROM agg
ORDER BY coalesce("cleanTotal" / nullif("cleanCalls", 0) * "calls", "total") DESC;

REVOKE ALL ON TABLE "CpuMeterSummary" FROM anon, authenticated;
