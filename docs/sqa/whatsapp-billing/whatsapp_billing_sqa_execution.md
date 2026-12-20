# WhatsApp Billing — SQA execution

**Date:** 25 October 2026  
**Route:** `/collections/whatsapp`  
**Catalog:** [whatsapp_billing_sqa_test_plan.md](whatsapp_billing_sqa_test_plan.md) (375 cases)  
**Results:** [whatsapp_billing_sqa_results.csv](whatsapp_billing_sqa_results.csv)  
**Harness:** Vitest against the in-memory billing database. A case is PASS when a test title contains its ID and that test passed. BLOCKED means the harness cannot run it (a second live process, a load profile, a killed database connection, or a browser-only control). DECISION means the product rule and the written expected result are not the same sentence, and the product rule was kept.

## Totals

| Status | Count | P0 | P1 | P2 |
| --- | ---: | ---: | ---: | ---: |
| PASS | 327 | 108 | 218 | 1 |
| DECISION | 10 | 6 | 4 | 0 |
| BLOCKED | 38 | 8 | 30 | 0 |
| FAIL | 0 | 0 | 0 | 0 |
| Catalog | 375 | 122 | 252 | 1 |

## Fixes from this run

**Duplicate notice rows on the first visit.** Two loads of an empty company could both see zero templates and insert two copies of each notice. Seeding now shares one in-flight job per company, and `(tenantId, name)` is unique. Migration `20261025120000_whatsapp_billing_template_name.sql` was applied on the dev database `jadeedx-erp-dev`. Covered by `SET-005`.

**A custom date range with the start after the end was treated as an empty audience.** The queue, the selection window, and automation save now reject that range with “Choose a valid start and end date.” Covered by `URL-013`.

**An oversized automation filter was clamped instead of rejected.** Filter JSON longer than 8,000 characters is rejected before it is saved. Covered by `AUT-009`.

**A later delivery receipt could overwrite a read receipt.** The status write claims the row only while the status is still the one just read, then reads again. Thirty overlapping delivered and read updates stay on read. Covered by `SEC-025`.

**A shared provider id must not update any row.** Six rows with the same provider id are left unchanged. Covered by `WH-016`.

Unsigned webhook posts stay rejected with 403 when `WHATSAPP_APP_SECRET` is unset (`WH-005`). That closes the fail-open risk in the investigation report.

## Decisions left as the product behaves

| Case | Product behavior |
| --- | --- |
| SET-016 | Billing queries use the server service role, which bypasses Postgres RLS. Tenant checks live in the billing actions and are covered by the ACL cases. |
| RUN-006 | Paid, deleted, opted-out, and invalid-phone invoices are removed when a fixed audience is refreshed. They are not sent, and they are not counted as a skip inside the provider loop. |
| AUT-013 | A paid invoice kept on a saved fixed rule is dropped at that same refresh. |
| RUN-020, RUN-021, RUN-022, RUN-023, RUN-024, RUN-025, RUN-031 | The written plan expects an hourly `GET /api/cron/whatsapp-billing` route. That route and the Vercel cron were removed. These tests pass because the route and the schedule are absent, and a due rule sends only from **Run now**. |

## Signed-in browser pass

Logged in on `http://localhost:3000` as **Abdullah Admin**. No reminder was sent.

- `/collections/whatsapp` opens on Pending cash. The queue lists open invoices with selection checkboxes.
- Search `Noor Solutions` leaves one row, `RCV-2026-000339`, outstanding Rs 5,000, 30 days overdue, and the filter chip “Search: Noor Solutions”.
- Message templates lists Final notice, Friendly reminder (selected), and Overdue notice. The preview is the `erp_party_document` sample, with company name Amekit Sales and Collect.
- Delivery history shows the Today strip for Asia/Karachi and the 5,000-row CSV note.
- The page is `html lang=en` and `dir=ltr`.

A Next.js hydration notice pointed at `src/components/app-shell.tsx` during this session. The billing tabs still rendered and the actions above completed.

## Still blocked

Eight P0 cases need a harness this run does not have:

`RUN-013`, `RUN-014`, `RUN-015` (two workers at once), `SEC-002` (script injection across the rendered PDF and the page), `SEC-011` (forty PDFs inside a 60-second cron), `SEC-019` (a Collections payment or void after a billing send), `SEC-020` (a sale or purchase document send on the shared template), `SEC-023` (killing the process after each send step).

The other blocked cases are P1 browser, locale, load, or cross-module checks. They are listed in the results CSV.
