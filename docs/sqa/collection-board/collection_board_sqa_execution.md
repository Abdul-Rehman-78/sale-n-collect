# Collection Board SQA execution

**Date:** 2026-10-25  
**Package:** `Collection_Board_SQA_Package.zip` (239 cases, 20 defect records)  
**App:** local dev server, company admin session (Abdullah Admin), desktop board at `/collections/board`.

The package was written from the use-case document, not from this repository. This run inspected the live board, transition action, invoice generator, and payment path, then fixed the confirmed authorization and ledger gaps. Cases that need a second tenant, a staff session, fault injection, or a 5,000-row load were not executed in the browser.

## Fixes

| ID | Result |
|---|---|
| CB-BUG-001 | **Fixed.** Leaving Disputed or Written Off now uses the same admin, write-off permission, and reason gate as entering those stages. Staff are refused before any write. |
| CB-BUG-002 | **Fixed.** A fully paid receivable cannot move back to Pending, Invoice Ready, Sent, or Under Process. Disputed and Written Off remain available to an admin with a reason. There is no payment-reversal flow. |
| CB-BUG-003 | **Not reproduced.** Cancel and close already clear the reason. Opening Send invoice now clears it as well. |
| CB-BUG-004 | **Not reproduced.** Breadcrumb is `Collections / Collection Board`. Confirmed in the signed-in board. |
| CB-BUG-005 | **Addressed.** Drag stays pointer-only. Each card has a keyboard **Move to** menu that uses the same block rules as the server. Confirmed on the paid card for `RCV-2026-000005`: open stages are disabled; Disputed and Written Off stay available. |
| CB-BUG-006 | **Not reproduced on the board, hardened on lists.** Due today renders **Due today** (Al-Moiz, `RCV-2026-000002`). Overdue now uses the Asia/Karachi calendar date, so a due date of today is not overdue. |
| CB-BUG-007 | **Needs decision.** A user with receivable view can still mark Sent with a manual reason without `collections.invoice.send`. The reason is stored and no message is sent. |
| CB-BUG-008 | **Fixed.** Invoice Ready accepts a final statement that covers the receivable on a line, not only `invoice.receivableId`. |
| CB-BUG-009 | **Fixed.** Only a final invoice that has not been merged away counts. Draft and void do not. |
| CB-BUG-010 / 020 | **Fixed in the app.** The status and `amountPaid` update matches the status and paid amount just read. A lost race returns **This receivable changed** and writes nothing. Two database statements are still separate; a crash between them is covered by the rollback below, not by a Postgres transaction. |
| CB-BUG-011 | **Fixed for repeat clicks.** Generating again while a final invoice already covers the receivable returns that invoice. A new invoice is allowed after void. Two requests that pass the check in the same instant can still both insert; there is no partial unique index, because a merged statement briefly shares `receivableId` with its sources. |
| CB-BUG-012 | **Fixed.** A payment above outstanding is rejected. It is no longer reduced to the balance. |
| CB-BUG-013 | **Needs decision.** Pending can still move straight to Under Process. The board menu allows it. |
| CB-BUG-014 | **Left as designed.** The board loads the tenant’s receivables and shows 25 cards per column, with **Load 25 more**. A 50,000-row tenant was not seeded. |
| CB-BUG-015 | **Not reproduced on the board.** The board list comes from the server render. The detail sheet drops stale responses. |
| CB-BUG-016 | **Mitigated.** If the payment row or the history row fails after the status claim, the status and paid amount are put back and the payment row is removed. |
| CB-BUG-017 | **Not reproduced.** `canWriteoff` disables Disputed and Written Off for staff, including recovery. The server still enforces it. |
| CB-BUG-018 | **Labeled, not removed.** The Written Off column total is the written-off balance and is captioned **Written off**. Overview outstanding already excludes paid and written-off rows. |
| CB-BUG-019 | **Not reproduced.** A payment started on the board is stored with `via: board`. Pending Cash List bulk pay stays `via: checkbox`. |

## Checks

`npx vitest run` on the board, status, transition, invoice-coverage, and breadcrumb tests: **47 passed** in the collections files touched here (55 with the drag reducer and breadcrumb file).

Signed in on the local app:

- Breadcrumb reads Collection Board, and the sidebar item is current.
- Search `FERTILIZER` left one Paid card (`Rs 75,000`) and zero cards in the other six columns.
- The paid card’s Move to menu disables Pending, Invoice Ready, Sent, and Under Process.
- A due-today card shows **Due today**, not `0d overdue`.

No receivable was moved and no payment was recorded during the browser check.
