# SET / ACL / QUE — harness gaps and coverage notes

| Status | ID | Detail |
| --- | --- | --- |
| ALREADY_COVERED | SET-015 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | SET-005 | Parallel `ensureDefaultBillingTemplates` now shares one in-flight seed and the template name is unique per company. |
| DECISION | SET-016 | Billing tables are reached through the server service role, which bypasses RLS. Tenant isolation is enforced in the billing actions and is covered by the ACL cases. Postgres RLS would not bind that path. |
| BLOCKED | ACL-004 | View-only tab UI (hidden checkboxes/mutations) requires rendered workspace component. | — |
| BLOCKED | ACL-008 | Send-without-automate control visibility is UI-only; server automate mutations are denied for `U-SEND`. | — |
| BLOCKED | ACL-009 | Automate-without-send composer hiding is UI-only; server send actions denied for `U-AUTO`. | — |
| BLOCKED | ACL-019 | Collections module disable gate is not enforced in `actions/whatsapp-billing.ts` (permissions only). | — |
| BLOCKED | ACL-022 | Active-company switch with stale mounted tab needs multi-tenant browser session. | — |
| BLOCKED | QUE-026 | Accessible error alert and Try again control are client workspace behavior, not service API. | — |
| BLOCKED | QUE-027 | Distinct empty copy and Clear filters affordance are UI strings; service returns `total: 0` for empty/filtered sets. | — |
