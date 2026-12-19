# Backup generation bill

This package is a server-rendered print template, not a browser form. It contains no JavaScript and requires no network access. Resolve the placeholders with invoice data before opening or printing `template.html`.

## Files

```
utility-bill/
  template.html
  styles.css
  template.manifest.json
  sample-data.json
  assets/
    logo-lake-city.png
    logo-fbr.png
    customer-service.png
    bank-stamp.png
  README.md
```

## Layout and printing

- Customer Copy is the full-width top section. Bank Copy and Office Copy are stacked beneath it, on the same sheet. This follows the user's subsequent screenshot and explicit one-page clarification, which replaces the initial instruction to put the two lower copies side by side.
- The customer section contains the company header, bill/buyer details, six bank accounts, meter readings, itemized charges, totals, payment note, disclaimer and contact details. The two detachable slips repeat the buyer, company, house number, meter number, invoice number/month, issue/due dates, accounts, QR code, stamp area and payment totals, following the reference's compact slips.
- CSS sets `@page { size: A4; margin: 8mm; }`. Print at 100% scale with browser headers and footers disabled. Preserve background graphics for the gray table headings. Use a current Chromium-compatible print renderer with CSS Grid and local file/image access enabled.
- The supplied sample was rendered and visually inspected as **one A4 page**, with all three copies present, no horizontal text overflow and all images loaded. The three QR image boxes are each exactly 25.4 × 25.4 mm at 100% print scale.
- This is a bounded invoice layout: six accounts, one ordinary charge line and the supplied footer lengths fit the verified sample. More rows, unusually long names/addresses, or expanded payment text can increase the height. The host must preflight the rendered page count and reject overlength content or shorten company text; do not clip content, auto-create extra pages or silently shrink it to unreadable text.

## Renderer contract

1. Load `template.manifest.json` and assemble the nested render object shown by `sample-data.json`. `defaults` uses flat dotted keys; set each value at that path only when company/party data does not provide it. Do not merge dotted keys as literal top-level data properties.
2. Use only escaped interpolation `{{path}}`, raw interpolation `{{{path}}}` when a future template needs pre-escaped HTML, truthy/list sections `{{#path}}...{{/path}}` and inverted sections `{{^path}}...{{/path}}`. This template needs no raw interpolation, helpers, partials, expressions or lambdas.
3. Inside object arrays, resolve names such as `{{bankName}}` and `{{description}}` against the current item. `{{.}}` is the current-item value path for the two arrays of phone/email strings. Preserve access to the outer render object from sections.
4. All scalar values in the render object are preformatted strings, including numbers and money. Use `DD-MMM-YYYY` for dates, `MMM-YY` for the billing period, and thousands separators without a currency prefix for money. Convert date/month controls before rendering. Missing optional scalar fields are empty strings; missing lists are empty arrays.
5. The template makes no financial calculations. Calculate amounts, rounding, reading differences and number-to-words conversion in the application, then supply the results. Positive adjustment increases the balance; negative adjustment reduces it. The manifest describes each calculation/source.
6. Escape every interpolated value, including attributes. Do not insert markup in ordinary data values. Retain UTF-8 encoding.

### Image paths and the required QR field

All packaged logos/badges and `seller.logoUrl` use relative paths under `assets/`. There are no external fonts or images; the font stack is Arial, Helvetica and system sans-serif. Permit only local `assets/` paths for the seller logo, with no parent-directory traversal or remote URLs.

The initial specification also explicitly requires `doc.fbrQrDataUrl` to be a **PNG data URL**. That field is the sole image-path exception: the template uses its escaped data URL in the three QR image elements. Validate it as `data:image/png;base64,...`; do not allow arbitrary URL schemes or raw HTML. This satisfies the specified QR value type without a remote image dependency. If your renderer forbids data URLs, it must first write the supplied PNG bytes beneath `assets/` and replace that field with the resulting relative path in its render-only object.

The sample QR is extracted unchanged from the supplied reference invoice, whose FBR invoice number matches the supplied example. It is reference artwork, not a newly issued QR code for a new transaction. Production invoices must use the invoice number returned by the issuing integration and generate the corresponding QR image upstream. Empty QR values omit the image without a broken-image icon; the host must reject an FBR-issued invoice at print preflight if its invoice number or corresponding QR is missing.

### Verified QR printing requirements

- The official [FBR DI API technical specification v1.12, section 6, page 35](https://download1.fbr.gov.pk/Docs/20257301172130815TechnicalDocumentationforDIAPIV1.12.pdf) specifies a version-2 QR (25×25 modules), one inch square, and the FBR Digital Invoicing System logo. This is section 6 in that document, rather than section 9.1 cited in the supplied screenshot.
- CSS sets each of the three QR image boxes to **25.4×25.4 mm**, equivalent to 96×96 CSS px. Flex shrinking is disabled. The Customer Copy's original FBR logo also occupies a 25.4 mm square image box, matching the requested ERP convention; that logo size is a template choice, not an official minimum. The logo is not distorted. Lower slips retain the original QR/stamp arrangement.
- The reference PNG is 660×660 px, comprising a 25×25 active matrix at 20 px per module and a four-module white quiet zone on every side. Local barcode decoding confirms its exact payload is `7234288DIXSNND4710637`, matching `doc.fbrInvoiceNumber`. Preserve that quiet zone, black/white contrast, square aspect ratio and unmodified pixels.
- The host must validate every replacement PNG before printing: QR version 2, 25×25 active modules, a four-module quiet zone, and decoded payload equal to the corresponding FBR invoice number. The manifest records these image constraints. CSS can enforce physical image dimensions but cannot verify an arbitrary supplied barcode's encoding. Generate/validate PNGs in the application, without adding JavaScript to the print template. Reject payloads that cannot fit version 2 rather than silently increasing the version.
- There is an unresolved physical-size conflict: [S.R.O. 69(I)/2025, rule 150R(13)(b), page 3](https://download1.fbr.gov.pk/SROs/2025129141598258SRO69%28I%292025.pdf) states 7×7 mm. This template intentionally implements the **one-inch technical-spec setting requested by the user**. It does not claim to reconcile or certify both conflicting dimensions. Keep print scaling at 100%; changing it changes the physical QR size.

### Bank and meter layout

All three copies show one shared A/C Title, followed by one compact branch-code/IBAN row per bank, matching the original. These accounts must share the same `accountTitle`; the host must check that condition before rendering. The template uses the first account's title as the common heading and suppresses duplicate heading rows. It does not require new list flags or unsupported Mustache helpers. Separate account numbers are retained as bank-name tooltip metadata, while the printed rows reproduce the reference's branch/IBAN format.

The Customer Copy places the enlarged reading table on the left of the bank-stamp area. Its monetary section has the original charge/current-bill/payable groups. The supplied late surcharge remains visible as a short note beneath the itemized charges. Bank and Office copies have complete outer borders and a center divider; a positioned border layer prevents the Office Copy's vertical edges from disappearing in Chromium's PDF output. Lower bank rows stretch to the copy height so they finish with the adjacent payment column.

## Inputs and automatic values

`inputs` enumerates the fields available to the invoice creator. Each input key also appears in `variables`. A field with `auto` is hidden when its automatic value is available, and can be shown when missing or explicitly opened for override. `auto.from` paths refer to the application's upstream context, not extra template variables.

| Section | Fields the creator can fill | Automatic source / fallback |
| --- | --- | --- |
| Bill | Issue date, billing period, due date | Issue date uses `doc.creationDate`. Billing period is selected. Due date uses issue date plus `company.dueDays`, falling back to 11 days. |
| Meter | Reading date, meter number/type, previous/current readings | Meter number/type and previous reading come from `party.meter.*` when available. Reading date and current reading are entered. |
| Buyer | Tariff category only | `party.tariffCategory`; this is the explicitly requested buyer-field exception. All other buyer fields come from the selected party. |
| Charge lines | Description, HS code, UOM, rate, tax percentage | `company.electricity.*` hides these when configured; otherwise show the relevant controls. Optional unknown UOM/tax percentage can remain blank when authoritative amounts are supplied. |
| Charge lines | Quantity, value excluding tax, sales tax amount | Computed `doc.calculatedLine.*`, with manual fallback/override when unavailable. `repeatFor: "lines"` binds these controls to the selected line. The host exposes `doc.calculatedLine` as that current line's computed context. |
| Amounts | Arrears, adjustment, income tax, late surcharge | The first three default to zero. Surcharge uses `doc.calculatedLateSurcharge` from the company policy, otherwise its money control defaults to zero. No surcharge percentage is assumed. |

The document numbering service supplies `doc.number`. The issuing integration supplies the FBR invoice number; the application generates and validates its PNG QR. Meter consumption, line total and bill totals are automatic results described by each variable's `calculation`. Inputs are editable before rendering; hidden automatic controls do not appear on the printed invoice.

Seller identity, selected buyer identity, bank accounts, phones/emails and payment text come from company/party data or manifest defaults. They are not invoice-entry inputs. Company-editable sections are listed in `editableByCompany`; configure the seller identity/logo in the company record. `variables` includes each array container and each array item field using paths such as `lines.rate` and `bank.accounts.iban`; these describe item schemas, not extra root objects.

## Reference values and missing information

- The sample uses `SI-0024` as explicitly instructed, replacing the reference's internal invoice number `9711-2026`. The dates, FBR number, readings, amounts, six bank IBANs and branch codes match the supplied reference/instructions.
- These sample values are deliberately empty because they were not provided: `seller.strn`, `seller.province`, `buyer.address` (separate from the known house number), `meter.type`, `lines.uom`, `lines.taxRate` and `totals.amountInWords`.
- The reference does not print separate account numbers. The Soneri account number supplied by the pasted defaults is retained in sample data and bank-name tooltip metadata; the other five `accountNo` values stay empty. Their printed IBANs and branch codes are transcribed from the reference, with no account-number inference.
- `lines.description` uses the reference's Electricity label. Quantity 725 repeats the provided consumption. The energy value, GST, totals, income tax, arrears and adjustment are preserved exactly. The pasted rate `57.97` and the authoritative amount `42,030` are not recomputed: 725 × 57.97 is 42,029.25, so rounding/precision cannot be inferred from the printed values. No tax or surcharge percentage is invented.
- An amount-in-words value may be supplied by the application's conversion service; the example remains blank because none was provided.
- The reference tax-year label is omitted because the required variable set has no tax-year field. The Urdu construction/operational paragraph is not embedded as an image or approximated; the readable English payment note, disclaimer and contacts are retained as editable text. The known security contact block stays fixed text, as it has no defined variable in the requested schema.

## Asset provenance and checks

The Lake City logo, FBR Digital Invoicing badge and bank-stamp watermark are original images extracted from `130-M1 elec.pdf`. The 24/7 customer-service badge is cropped from that PDF's embedded footer artwork. No logos were generated or redrawn. Each PNG is under 200 KB and is listed in the manifest.

Package validation confirms equality between the manifest's 53 declared variable paths, the sample's nested paths, and the paths used by the template (including array item scopes). It also checks the supported placeholder syntax, all 21 input definitions, listed assets, and absence of scripts, event handlers and remote resources. Only the specified package files are included; temporary rendered HTML/PDF verification files are excluded.
