# Digital Invoicing — Sale Module Error Code Reference
Source: PRAL "Error Message Guide (Sales)"

> This is the authoritative field-validation rule set for the FBR Digital Invoicing Sale API. Use it to build a **pre-submission validator** that checks every invoice/item locally before it's ever posted to the DI endpoint, so these error codes never come back from the server. Cross-reference field names with `digital-invoicing-manual.md` §3.

## How to use this file in Cursor

Ask Cursor to implement one validation function per error code below (or grouped by field), run them all against an invoice payload before submission, and surface a single list of failures with these exact error codes/messages so debugging maps directly back to FBR's own error taxonomy. Suggested structure:

```
validateInvoice(payload) -> { valid: bool, errors: [{code, field, message}] }
```

Group logically as: date rules, party/registration rules, HS Code/UoM rules, sale-type-specific rules, tax-amount recomputation rules, debit-note-specific rules, numeric-format rules.

---

## 1. Date Rules

| Code | Rule | Fix |
|---|---|---|
| 0042 | `invoiceDate` must not be empty | Always populate |
| 0043 | `invoiceDate` must not be greater than current date | Validate `invoiceDate <= today` |
| 0113 | `invoiceDate` must be in `YYYY-MM-DD` format | e.g. `2025-05-25` |
| 0029 | Debit note date must be **equal or greater** than original/reference invoice date | Compare debit note date vs referenced invoice date |
| 0034 | Debit note can only be added **within 180 days** of reference invoice date | `debitNoteDate - refInvoiceDate <= 180 days` |
| 0035 | Debit Note date must be greater or same as reference invoice date (duplicate of 0029, stricter check) | Same as above |

## 2. Party / Registration Rules

| Code | Rule | Fix |
|---|---|---|
| 0002 | Buyer registration no. must be proper format | CNIC = 13 digits, NTN = 7 digits, no special characters |
| 0010 | Buyer Name is mandatory | Always populate `buyerBusinessName` |
| 0012 | Buyer registration type must be valid | Use only allowed enum values from technical doc |
| 0053 | Buyer registration type must match Buyer's actual profile in FBR records | Don't just validate format — verify it matches what's on file for that NTN/CNIC |
| 0071 | Buyer NTN must be valid | Verify NTN checksum/existence if possible |
| 0100 | Buyer must be registered when `saleType = "Cotton Ginner"` | Reject unregistered buyer for this sale type |
| 0058 | Buyer and Seller registration number cannot be the same | Self-invoicing not allowed — reject if `buyerNTNCNIC === sellerNTNCNIC` |
| 0082 | Seller registration no. must belong to a registered person | Validate seller reg no. is populated/valid |
| 0108 | Seller registration No. must be proper format | CNIC = 13 digits, NTN = 7 digits, no special characters |
| 0073 | Seller province must be provided and valid | Use FBR's valid province list |
| 0074 | Buyer province must be provided and valid | Use FBR's valid province list |
| 0086 | Seller must be an EFS license holder who imported Compressor Scrap in last 12 months (specific sale type gate) | Only relevant for that specific scenario — gate accordingly |

## 3. Invoice Type / Sale Type Rules

| Code | Rule | Fix |
|---|---|---|
| 0003 | `invoiceType` must be valid | Validate against enum (e.g. "Sale Invoice", "Debit Note", etc.) |
| 0007 | `saleType` must be valid | Validate against enum from technical doc |
| 0013 | `saleType` must not be empty | Always populate |
| 0101 | Toll manufacturing cannot be declared as a "Services" sale type when HS Code `8805.2100` is used | Reject this specific HS Code + saleType=Services combo |
| 0093 | Manufacturers cannot add Non-adjustable supplies where SRO/Schedule No. = "Eighth Schedule Table I" and Item Sr. No. = "81" | Gate this specific combo for manufacturer sellers |

## 4. HS Code / UoM Rules

| Code | Rule | Fix |
|---|---|---|
| 0019 | HS Code must be provided and valid | Validate against HS Code reference list |
| 0044 | HS Code must not be empty | Same |
| 0052 | HS Code must match/be valid for the provided `saleType` | Cross-validate HS Code ↔ saleType pairing; Pakistan services use **Chapter 98** codes from `itemdesccode` (e.g. **9815.5000** engineering/technical consultancy), not **9983.x** |
| 0099 | UoM must be allowed for the provided HS Code | Cross-validate UoM ↔ HS Code pairing |
| 0097 | UoM must be `"KG"` when `saleType = "Potassium Chlorate"` | Hardcode this rule |
| 0060 | UoM must be `"SqY"` when `saleType = "Services"` and `rate` is `50/SqY` or `100/SqY` | Hardcode this rule |
| 0061 | UoM must be `"Bill of lading"` when `saleType = "Services (Fed in ST Mode)"` and `rate = 200/bill` | Hardcode this rule |
| 0062 | UoM must be `"MT"` when `saleType = "Steel melting and re-rolling"` | Hardcode this rule |
| 0098 | `quantity` must not be empty for goods sold at standard rate | Required for standard-rate goods sales |
| 0056 | For "Toll manufacturing" sale type, only buyers registered for the **steel sector** are allowed | Validate buyer's sector when saleType = Toll manufacturing |

## 5. Rate / Value Rules

| Code | Rule | Fix |
|---|---|---|
| 0020 | `rate` must not be empty/null | Always populate |
| 0046 | `rate` must be correct/valid for the selected `saleType` | Cross-validate rate ↔ saleType |
| 0079 | For "Electricity Supply to Retailers", if value > 20,000 per unit, a **5% rate is not allowed** | Reject 5% rate when per-unit value exceeds 20,000 |
| 0021 | `valueSalesExcludingST` must not be empty | Always populate |
| 0090 | `Fixed/Notified Value or Retail Price` is mandatory when `saleType = "3rd Schedule Goods"` | Required field gate |
| 0059 | Declared sale value must not be **less than the minimum notified price** for that item | Compare declared value vs minimum notified price table |
| 0077 | Valid `SRO/Schedule No.` is mandatory when `rate ≠ 18%` | Required field gate keyed off rate |
| 0078 | Valid `Item Sr. No.` is mandatory when `SRO/Schedule No.` is provided | Required field gate |
| 0091 | `extraTax` should not be set when sale is of **reduced rate goods** | Reject extraTax presence for reduced-rate goods |

## 6. Sales Tax Amount Rules (recompute & compare)

These all mean: **don't trust client-submitted tax figures — recompute server-side (or pre-submission) and compare.**

| Code | Rule |
|---|---|
| 0018 | `salesTax` must not be empty |
| 0023 | `salesTax` must not be empty (duplicate check, different context) |
| 0102 | For "3rd Schedule Goods": submitted sales tax amount must equal `Fixed/Notified Value or Retail Price × rate` |
| 0103 | For "Potassium Chlorate": submitted sales tax amount must equal the correct calculated value for that sale type's rate |
| 0104 | Submitted sales tax amount must equal `Sale Value × rate` |
| 0105 | Submitted sales tax amount must equal `Quantity × rate` |

**Implementation tip:** implement one canonical `computeExpectedSalesTax(item)` function that branches by `saleType`, and compare `abs(submitted - expected) < tolerance` before allowing submission.

## 7. Cotton Ginner–Specific Rules

| Code | Rule |
|---|---|
| 0008 | `salesTaxWithheldAtSource` (ST WHT) must either be zero **or** equal to sales tax/FED in ST mode, for `saleType = "Cotton Ginner"` |
| 0022 | `salesTaxWithheldAtSource` must not be empty when `saleType = "Cotton Ginner"` |
| 0050 | Same rule as 0008 (duplicate wording in guide) |
| 0100 | (see §2) Buyer must be registered for Cotton Ginner sale type |

## 8. Debit Note–Specific Rules

| Code | Rule |
|---|---|
| 0026 | `invoiceRefNo` (Invoice Reference No.) is mandatory for a debit note |
| 0027 | `reason` is mandatory for a debit note |
| 0028 | If `reason = "Others"`, remarks/`reasonRemarks` must be provided |
| 0029 / 0035 | Debit note date must be ≥ reference invoice date |
| 0034 | Debit note date must be within 180 days of reference invoice date |
| 0057 | The reference invoice for the debit note must actually exist — validate `invoiceRefNo` resolves to a real prior invoice before submission |
| 0067 | Debit note's quantity, sale value, and tax amounts must each be **less than or equal to** those of the referenced invoice (a debit note can only reduce, never exceed, the original) |

## 9. Numeric Format Rules (apply globally to all numeric fields)

| Code | Rule |
|---|---|
| 0300 | Numeric values must not be negative, null, empty, or of string type |
| 0302 | Numeric values must have at most **2 decimal places** (quantity may have up to **4**) |

---

## 10. Suggested Validator Grouping for Cursor Implementation

```
validators/
  dates.ts        -> 0042, 0043, 0113, 0029, 0034, 0035
  parties.ts       -> 0002, 0010, 0012, 0053, 0071, 0100, 0058, 0082, 0108, 0073, 0074, 0086
  saleType.ts       -> 0003, 0007, 0013, 0101, 0093
  hsCodeUom.ts      -> 0019, 0044, 0052, 0099, 0097, 0060, 0061, 0062, 0098, 0056
  rateValue.ts      -> 0020, 0046, 0079, 0021, 0090, 0059, 0077, 0078, 0091
  salesTaxCalc.ts   -> 0018, 0023, 0102, 0103, 0104, 0105
  cottonGinner.ts   -> 0008, 0022, 0050
  debitNote.ts      -> 0026, 0027, 0028, 0029, 0034, 0035, 0057, 0067
  numericFormat.ts  -> 0300, 0302
```

Each validator should return `{ code, field, message }` matching this doc's wording exactly, so failures are self-explanatory against FBR's own documentation, and so a human reviewing logs can search this file by code.
