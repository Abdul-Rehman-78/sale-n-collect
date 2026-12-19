# Add Inventory — defect investigation after the 24 October 2026 run

The original register in [add_inventory_bug_report.md](add_inventory_bug_report.md) listed 22 unverified risks and no confirmed defects. This note records what the Vitest run confirmed. Evidence is in [add_inventory_sqa_execution.md](add_inventory_sqa_execution.md).

| ID | Was | Result |
| --- | --- | --- |
| RISK-03 / RISK-04 | SKU and name races | **Fixed** for blank-SKU creates. The name is checked again inside the catalog write. A typed SKU still collides on SKU and does not update the existing row. |
| RISK-10 | Stock left on after the checkbox is cleared | **Not reproduced.** Stock off persists quantity 0. The field keeps a positive number only so turning Stock back on can restore it. |
| RISK-12 | One failure reported as a total failure | **Fixed.** A thrown save is a failed row. Later rows in the Quick entry batch still save. |
| RISK-13 | Missing Pieces unit | **Fixed** for Quick entry. Pieces is used when present, otherwise the first company unit. No units still fails the row. |
| RISK-08 | Stale HS lookup | **Not reproduced** in the row lookup clock. A newer name, a cancel, or a manual code drops the older result. Names under 3 characters do not call lookup. |
| Paste rate | Not in the original register | **Fixed.** A name-only paste no longer sets the sale rate to 0. |

The other risks were either covered by a passing case or left blocked because they need a browser, two live tenants, or a fault injected into the database. No open failing case remains in the harness.
