-- CPU metering: resync CpuMeterSummary with the definition from
-- 20261113150000_cpu_meter_aggregates.sql. The live view had drifted and was missing
-- "cleanCpuMs"/"estCpuMs" (the concurrency-correction columns the summary is ordered by),
-- leaving callers stuck reading the raw, concurrency-inflated totals.

DROP VIEW IF EXISTS "CpuMeterSummary";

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
