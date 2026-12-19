# WhatsApp Billing SQA gaps — URL / SEL / CON

| Status | ID | Notes |
| --- | --- | --- |
| PASS | URL-001 | `sqa-url-sel-con.test.ts` |
| PASS | URL-002 | `sqa-url-sel-con.test.ts` |
| PASS | URL-003 | `sqa-url-sel-con.test.ts` |
| PASS | URL-004 | `sqa-url-sel-con.test.ts` (search + page reset; selection clear via `audienceFilterKey` contract) |
| PASS | URL-005 | `sqa-url-sel-con.test.ts` |
| PASS | URL-006 | `sqa-url-sel-con.test.ts` |
| ALREADY_COVERED | URL-007 | `src/lib/collections/whatsapp-billing/sqa-package.test.ts` |
| PASS | URL-008 | `sqa-url-sel-con.test.ts` (source: 300ms debounce) |
| PASS | URL-009 | `sqa-url-sel-con.test.ts` |
| PASS | URL-010 | `sqa-url-sel-con.test.ts` |
| PASS | URL-011 | `sqa-url-sel-con.test.ts` |
| PASS | URL-012 | `sqa-url-sel-con.test.ts` (source: drawer validation copy) |
| PASS | URL-013 | `listBillingWorkspace` throws `Choose a valid start and end date.` when custom from is after to. |
| PASS | URL-014 | `sqa-url-sel-con.test.ts` |
| PASS | URL-015 | `sqa-url-sel-con.test.ts` |
| PASS | URL-016 | `sqa-url-sel-con.test.ts` |
| PASS | URL-017 | `sqa-url-sel-con.test.ts` |
| PASS | URL-018 | `sqa-url-sel-con.test.ts` |
| PASS | URL-019 | `sqa-url-sel-con.test.ts` |
| PASS | URL-020 | `sqa-url-sel-con.test.ts` |
| PASS | URL-021 | `sqa-url-sel-con.test.ts` |
| PASS | URL-022 | `sqa-url-sel-con.test.ts` |
| PASS | URL-023 | `sqa-url-sel-con.test.ts` |
| PASS | URL-024 | `sqa-url-sel-con.test.ts` |
| BLOCKED | URL-025 | Drawer draft discard without Apply requires React drawer state (`pending-queue.tsx`) |
| PASS | URL-026 | `sqa-url-sel-con.test.ts` (source: Reset preserves `pageSize`) |
| PASS | URL-027 | `sqa-url-sel-con.test.ts` |
| PASS | URL-028 | `sqa-url-sel-con.test.ts` (source: `replaceState` on filter commit) |
| PASS | URL-029 | `sqa-url-sel-con.test.ts` |
| BLOCKED | URL-030 | Out-of-order fetch completion / stale UI response needs browser race harness |
| PASS | SEL-001 | `sqa-url-sel-con.test.ts` (source: `disabled={!canSelect \|\| !row.selectable}`) |
| PASS | SEL-002 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-003 | `sqa-url-sel-con.test.ts` (source: header `mixed={somePage && !allPage}`) |
| PASS | SEL-004 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-005 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-006 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-007 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-008 | `sqa-url-sel-con.test.ts` (source: cap toast copy) |
| PASS | SEL-009 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-010 | `sqa-url-sel-con.test.ts` (source: capped toast copy) |
| PASS | SEL-011 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-012 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-013 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-014 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-015 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-016 | `sqa-url-sel-con.test.ts` (source: `disabled={loading \|\| selecting}`) |
| PASS | SEL-017 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-018 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-019 | `sqa-url-sel-con.test.ts` (source: tab `keepMounted` + selection state) |
| PASS | SEL-020 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-021 | `sqa-url-sel-con.test.ts` |
| PASS | SEL-022 | `sqa-url-sel-con.test.ts` |
| PASS | CON-001 | `sqa-url-sel-con.test.ts` |
| PASS | CON-002 | `sqa-url-sel-con.test.ts` |
| PASS | CON-003 | `sqa-url-sel-con.test.ts` |
| PASS | CON-004 | `sqa-url-sel-con.test.ts` |
| PASS | CON-005 | `sqa-url-sel-con.test.ts` |
| PASS | CON-006 | `sqa-url-sel-con.test.ts` |
| PASS | CON-007 | `sqa-url-sel-con.test.ts` |
| PASS | CON-008 | `sqa-url-sel-con.test.ts` |
| PASS | CON-009 | `sqa-url-sel-con.test.ts` (source: `contactsReady` / recipient `ready`) |
| PASS | CON-010 | `sqa-url-sel-con.test.ts` |
| PASS | CON-011 | `sqa-url-sel-con.test.ts` |
| BLOCKED | CON-012 | Shared `Receivable.contactPhone` with Pending Cash List is cross-module UI |
| PASS | CON-013 | `sqa-url-sel-con.test.ts` |
| PASS | CON-014 | `sqa-url-sel-con.test.ts` |
| BLOCKED | CON-015 | Contact dialog cancel/backdrop without Save is client-only (`contact-dialogs.tsx`) |
| PASS | CON-016 | `sqa-url-sel-con.test.ts` (source: invoice details eligibility copy) |
| PASS | CON-017 | `sqa-url-sel-con.test.ts` |
