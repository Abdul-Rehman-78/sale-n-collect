-- Recurring Invoicing: test-data cleanup (REVIEW BEFORE RUNNING — not executed by any migration or script).
-- Tenant: mia-arabia-df404b6e. The database is shared by dev and production, so run section by section.
-- Everything is inside a transaction that ROLLBACKs by default; change the last line to COMMIT once the counts look right.

BEGIN;

-- 1) What would be removed. Hand-seeded rows have ids starting with 'rec-seed-'.
SELECT 'seed plans'      AS what, count(*) FROM "RecurringPlan"      WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';
SELECT 'seed runs'       AS what, count(*) FROM "RecurringBillingRun" WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';
SELECT 'seed receivables' AS what, count(*) FROM "Receivable"        WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';
SELECT 'seed collection invoices' AS what, count(*) FROM "CollectionInvoice" WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';

-- 2) Hand-seeded receivables and their invoices (RCV-REC-000 / RCV-REC-001, INV-REC-000 / INV-REC-001).
DELETE FROM "CollectionInvoiceLine" WHERE "invoiceId" IN (SELECT "id" FROM "CollectionInvoice" WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%');
DELETE FROM "CollectionInvoice"     WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';
DELETE FROM "ReceivableStatusHistory" WHERE "tenantId" = 'mia-arabia-df404b6e' AND "receivableId" LIKE 'rec-seed-%';
DELETE FROM "Receivable"            WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';

-- 3) Seeded plans (RecurringPlanService and RecurringBillingRun cascade from the plan).
--    Includes "Deleted Client (Test Flag)" (partyId 00000000-0000-4000-8000-000000000999 has no Party row).
DELETE FROM "RecurringPlan" WHERE "tenantId" = 'mia-arabia-df404b6e' AND "id" LIKE 'rec-seed-%';

-- 4) OPTIONAL — real Generate output from testing (November 2026). Left alone on purpose:
--    * COL-0031 / RCV-2026-000400 (jadeedx pvt, Rs 570) was actually sent over WhatsApp.
--    * Sale invoices SI-0064..SI-0068: SI-0065, SI-0067 and SI-0068 were posted and may already be known to FBR.
--      Do NOT delete posted sale invoices from here; cancel them from the Sales module instead.
--    Review with:
--      SELECT b."documentNo", b."invoiceMode", b."amount", r."referenceNo", r."status"
--      FROM "RecurringBillingRun" b LEFT JOIN "Receivable" r ON r."id" = b."receivableId"
--      WHERE b."tenantId" = 'mia-arabia-df404b6e' AND b."billingMonth" = '2026-11' ORDER BY b."documentNo";

-- 5) Plans created from the legacy monthly list (paused, description 'Migrated from monthly billing') are NOT test data.
--    Review and activate or delete them from the Recurring Invoicing page.

ROLLBACK; -- change to COMMIT only after reviewing the counts above
