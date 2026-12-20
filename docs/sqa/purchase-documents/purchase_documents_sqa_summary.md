# Amekit Sales and Collect — Purchase Documents SQA summary

**Run date:** 2026-10-24  
**Source package:** `JadeedX_Purchase_Documents_SQA_Package.zip` (382 designed scenarios).  
**Build:** local `npm run dev` on the working tree. No production data was posted.

| Result | Count |
|---|---:|
| Designed scenarios | 382 |
| Pass | 21 |
| Fail | 0 |
| Blocked (spec policy, not changed) | 12 |
| Not applicable | 2 |
| Not run | 347 |

P0: 13 pass, 0 fail, 9 blocked, 78 not run.

This is not a release certification. The three concurrency gaps (duplicate document numbers, a partial stock or journal write, and two posts of the same draft) are fixed on the dev database. The migration is in the repo and has not been applied to production. The blocked rows match the written purchase-document spec and need a finance or product decision before the behavior changes. Live stock, payable, permission, and import cases were not posted in a disposable company.

Row-level notes are in `purchase_documents_sqa_results.csv`. Method and code evidence are in `purchase_documents_sqa_execution.md`.
