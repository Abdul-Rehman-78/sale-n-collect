# FBR Digital Invoicing - Sales Invoice Template

> Template based on PRAL/FBR **Technical Specification for DI API,
> Version 1.12**.\
> Use this as the data/template contract for generating a sales invoice
> and preparing the payload for FBR Digital Invoicing.

## 1. Invoice Header

  ----------------------------------------------------------------------------------
  Field            Template Value                         Required Notes
  ---------------- ------------------------- --------------------- -----------------
  Invoice Type     `{{invoiceType}}`                           Yes Normally
                                                                   `Sale Invoice`;
                                                                   API also supports
                                                                   `Debit Note`.

  Invoice Date     `{{invoiceDate}}`                           Yes Format:
                                                                   `YYYY-MM-DD`

  Invoice /        `{{internalInvoiceNo}}`       Application field Your own
  Internal Ref                                                     ERP/invoicing
                                                                   reference.

  FBR Invoice      `{{fbrInvoiceNumber}}`    After successful post Returned by FBR
  Number                                                           after a valid
                                                                   invoice is
                                                                   posted.

  Scenario ID      `{{scenarioId}}`                   Sandbox only Example: `SN001`

  Reference        `{{invoiceRefNo}}`              Debit Note only Reference FBR
  Invoice No.                                                      invoice number
                                                                   for the debit
                                                                   note.
  ----------------------------------------------------------------------------------

------------------------------------------------------------------------

## 2. Seller Information

  Field             Template Value               Required
  ----------------- -------------------------- ----------
  Seller NTN/CNIC   `{{sellerNTNCNIC}}`               Yes
  Business Name     `{{sellerBusinessName}}`          Yes
  Province          `{{sellerProvince}}`              Yes
  Address           `{{sellerAddress}}`               Yes

------------------------------------------------------------------------

## 3. Buyer Information

  Field               Template Value                     Required
  ------------------- ----------------------------- -------------
  Buyer NTN/CNIC      `{{buyerNTNCNIC}}`              Conditional
  Business Name       `{{buyerBusinessName}}`                 Yes
  Province            `{{buyerProvince}}`                     Yes
  Address             `{{buyerAddress}}`                      Yes
  Registration Type   `{{buyerRegistrationType}}`             Yes

**Registration Type:** `Registered` or `Unregistered`.

Buyer NTN/CNIC is optional when the buyer is unregistered.

------------------------------------------------------------------------

## 4. Invoice Items

Repeat the following row/block for every product or service.

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
              \# Description                HS Code        UOM                      Qty         Rate                Value Excl. ST                  Sales Tax        Further Tax        Extra Tax         Discount               Total
  -------------- -------------------------- -------------- ----------- ---------------- ------------ ----------------------------- -------------------------- ------------------ ---------------- ---------------- -------------------
    `{{itemNo}}` `{{productDescription}}`   `{{hsCode}}`   `{{uoM}}`     `{{quantity}}`   `{{rate}}`   `{{valueSalesExcludingST}}`   `{{salesTaxApplicable}}`   `{{furtherTax}}`   `{{extraTax}}`   `{{discount}}`   `{{totalValues}}`

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

### Complete FBR Item Fields

  -------------------------------------------------------------------------------------------------------------------
  JSON Field                          Template Value                                       Required Description
  ----------------------------------- --------------------------------------- --------------------- -----------------
  `hsCode`                            `{{hsCode}}`                                              Yes Harmonized System
                                                                                                    code

  `productDescription`                `{{productDescription}}`                                  Yes Product/service
                                                                                                    description

  `rate`                              `{{rate}}`                                                Yes Applicable tax
                                                                                                    rate, e.g. `18%`

  `uoM`                               `{{uoM}}`                                                 Yes Unit of
                                                                                                    measurement

  `quantity`                          `{{quantity}}`                                            Yes Quantity sold

  `totalValues`                       `{{totalValues}}`                                         Yes Total sales value
                                                                                                    including tax

  `valueSalesExcludingST`             `{{valueSalesExcludingST}}`                               Yes Sales value
                                                                                                    excluding sales
                                                                                                    tax

  `fixedNotifiedValueOrRetailPrice`   `{{fixedNotifiedValueOrRetailPrice}}`                     Yes Notified
                                                                                                    fixed/retail
                                                                                                    price

  `salesTaxApplicable`                `{{salesTaxApplicable}}`                                  Yes Sales Tax/FED in
                                                                                                    sales tax mode,
                                                                                                    excluding
                                                                                                    further/extra tax

  `salesTaxWithheldAtSource`          `{{salesTaxWithheldAtSource}}`                            Yes Sales tax
                                                                                                    withheld at
                                                                                                    source

  `extraTax`                          `{{extraTax}}`                                             No Extra tax, if
                                                                                                    applicable

  `furtherTax`                        `{{furtherTax}}`                                           No Further tax, if
                                                                                                    applicable

  `sroScheduleNo`                     `{{sroScheduleNo}}`                                        No SRO schedule
                                                                                                    number

  `fedPayable`                        `{{fedPayable}}`                                           No Federal excise
                                                                                                    duty payable

  `discount`                          `{{discount}}`                                             No Discount, if
                                                                                                    applicable

  `saleType`                          `{{saleType}}`                                            Yes Type of sale

  `sroItemSerialNo`                   `{{sroItemSerialNo}}`                                      No SRO item serial
                                                                                                    number
  -------------------------------------------------------------------------------------------------------------------

------------------------------------------------------------------------

## 5. Invoice Totals

  Summary                                                              Amount
  --------------------------------------------- -----------------------------
  Total Value Excluding Sales Tax                   `{{subtotalExcludingST}}`
  Sales Tax                                               `{{totalSalesTax}}`
  Further Tax                                           `{{totalFurtherTax}}`
  Extra Tax                                               `{{totalExtraTax}}`
  FED Payable                                           `{{totalFedPayable}}`
  Sales Tax Withheld at Source                    `{{totalSalesTaxWithheld}}`
  Discount                                                `{{totalDiscount}}`
  **Grand Total / Total Value Including Tax**            **`{{grandTotal}}`**

------------------------------------------------------------------------

## 6. FBR Verification / Printing Area

**FBR Invoice No.:** `{{fbrInvoiceNumber}}`\
**FBR Submission Date/Time:** `{{fbrDated}}`\
**Validation Status:** `{{fbrValidationStatus}}`\
**QR Code:** `{{fbrQRCode}}`\
**Digital Invoicing Logo:** `{{fbrDigitalInvoicingLogo}}`

> Populate FBR-generated information only after the invoice is
> successfully posted/validated.

------------------------------------------------------------------------

## 7. FBR API Payload Template

``` json
{
  "invoiceType": "{{invoiceType}}",
  "invoiceDate": "{{invoiceDate}}",
  "sellerNTNCNIC": "{{sellerNTNCNIC}}",
  "sellerBusinessName": "{{sellerBusinessName}}",
  "sellerProvince": "{{sellerProvince}}",
  "sellerAddress": "{{sellerAddress}}",
  "buyerNTNCNIC": "{{buyerNTNCNIC}}",
  "buyerBusinessName": "{{buyerBusinessName}}",
  "buyerProvince": "{{buyerProvince}}",
  "buyerAddress": "{{buyerAddress}}",
  "buyerRegistrationType": "{{buyerRegistrationType}}",
  "invoiceRefNo": "{{invoiceRefNo}}",
  "scenarioId": "{{scenarioId}}",
  "items": [
    {
      "hsCode": "{{hsCode}}",
      "productDescription": "{{productDescription}}",
      "rate": "{{rate}}",
      "uoM": "{{uoM}}",
      "quantity": {{quantity}},
      "totalValues": {{totalValues}},
      "valueSalesExcludingST": {{valueSalesExcludingST}},
      "fixedNotifiedValueOrRetailPrice": {{fixedNotifiedValueOrRetailPrice}},
      "salesTaxApplicable": {{salesTaxApplicable}},
      "salesTaxWithheldAtSource": {{salesTaxWithheldAtSource}},
      "extraTax": {{extraTax}},
      "furtherTax": {{furtherTax}},
      "sroScheduleNo": "{{sroScheduleNo}}",
      "fedPayable": {{fedPayable}},
      "discount": {{discount}},
      "saleType": "{{saleType}}",
      "sroItemSerialNo": "{{sroItemSerialNo}}"
    }
  ]
}
```

### Production Payload Note

`scenarioId` is required for sandbox testing and should not be included
as a production-only requirement. The production examples in the PRAL
specification omit it.

------------------------------------------------------------------------

## 8. Recommended Application Flow

1.  Create invoice in the invoicing/ERP system.
2.  Resolve FBR reference data such as province, HS code, UOM, tax rate,
    sale type and applicable SRO information.
3.  Build the invoice payload.
4.  Validate the invoice against the FBR validation endpoint.
5.  Show validation errors to the user and correct the invoice if
    necessary.
6.  Post the valid invoice to FBR in real time.
7.  Save the FBR-issued invoice number and response.
8.  Generate/print the final invoice with the required FBR Digital
    Invoicing logo and QR code.

------------------------------------------------------------------------

## 9. Validation Status Handling

  Status Code   Meaning
  ------------- ---------
  `00`          Valid
  `01`          Invalid

Common HTTP responses documented by PRAL include:

    HTTP Code Meaning
  ----------- -----------------------
        `200` OK
        `401` Unauthorized
        `500` Internal Server Error

------------------------------------------------------------------------

## 10. Template Variables

``` text
{{invoiceType}}
{{invoiceDate}}
{{internalInvoiceNo}}
{{invoiceRefNo}}
{{scenarioId}}

{{sellerNTNCNIC}}
{{sellerBusinessName}}
{{sellerProvince}}
{{sellerAddress}}

{{buyerNTNCNIC}}
{{buyerBusinessName}}
{{buyerProvince}}
{{buyerAddress}}
{{buyerRegistrationType}}

{{itemNo}}
{{hsCode}}
{{productDescription}}
{{rate}}
{{uoM}}
{{quantity}}
{{totalValues}}
{{valueSalesExcludingST}}
{{fixedNotifiedValueOrRetailPrice}}
{{salesTaxApplicable}}
{{salesTaxWithheldAtSource}}
{{extraTax}}
{{furtherTax}}
{{sroScheduleNo}}
{{fedPayable}}
{{discount}}
{{saleType}}
{{sroItemSerialNo}}

{{subtotalExcludingST}}
{{totalSalesTax}}
{{totalFurtherTax}}
{{totalExtraTax}}
{{totalFedPayable}}
{{totalSalesTaxWithheld}}
{{totalDiscount}}
{{grandTotal}}

{{fbrInvoiceNumber}}
{{fbrDated}}
{{fbrValidationStatus}}
{{fbrQRCode}}
{{fbrDigitalInvoicingLogo}}
```

------------------------------------------------------------------------

## Implementation Notes

-   FBR Digital Invoicing data sharing is real-time through the Web API.
-   API requests require an authorization security token.
-   Province, document type, HS/item data, UOM, rate and other
    tax/reference values should be sourced from the relevant FBR
    reference APIs rather than maintained as arbitrary free-text values
    where applicable.
-   Keep monetary fields numeric/decimal in the API payload.
-   Keep the printed invoice template separate from the API payload
    model so the UI/PDF design can change without changing the FBR
    integration contract.
