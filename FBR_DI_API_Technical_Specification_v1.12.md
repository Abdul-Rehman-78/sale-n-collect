# Technical Specification for DI API - Developer Markdown

> **Project:** Digital Invoicing (DI)  
> **Organization:** Pakistan Revenue Automation (Pvt.) Ltd. (PRAL) / FBR  
> **Source document:** *Technical Specification for DI API - User Manual*  
> **Version:** 1.12  
> **Status:** Issued  
> **Issue date:** 7-Apr-2025  
> **Last update:** 24-July-2025  
> **Category:** External  
> **Privacy level:** Public  
> **Conversion scope:** Text, tables, JSON examples, screenshots, diagrams and image-based instructions from all 51 pages were reviewed and converted into editable Markdown.

> **Source disclaimer:** The original document states that its information is intended solely for the PRAL Technical Specification for DI API and may not be reproduced or divulged outside intended organizations without PRAL's express written permission.

---

# 1. Document Information

| Field | Value |
|---|---|
| Document Name | Technical Specification for DI API |
| Project Name | Digital Invoicing (DI) |
| Version | 1.12 |
| Status | Issued |
| Author | Muhammad Umair Siddique |
| First Reviewer(s) | Mehboob Ur Rehman, Sohail Anjum |
| First Review Date | 7-Apr-2025 |
| Approver | SA&D Wing |
| Issue Date | 7-Apr-2025 |
| Updated by | Muhammad Umair Siddique |
| Last Update Date | 24-July-2025 |
| Update Reviewed by | Arslan Nazir |
| Distribution | SD Wing |
| Category | External |
| Privacy Level | Public |

## 1.1 Document Changelog

| Sr. | Review / Update Date | Reviewer(s) | Remarks |
| --- | --- | --- | --- |
| 1 | 7-Apr-25 | Mehboob Ur Rehman, Sohail Anjum | Initial Document |
| 2 | 09-May-25 | Naseem Ahmed Razzaq | Sample JSON & Error Codes Updated |
| 3 | 22-May-25 | Naseem Ahmed Razzaq | Sample JSON & Error Codes Updated |
| 4 | 01-Jun-25 | Naseem Ahmed Razzaq | Sample JSON for Sandbox & Production updated; ST ATL API production added |
| 5 | 03-Jun-25 | Arslan Nazir | Sales Error Codes; Purchase Error Codes; Scenarios for Sandbox Testing; Applicable Scenarios based on Business Activity |
| 6 | 10-Jun-25 | Adeel Abbasi | Fields description updated |
| 7 | 18-Jun-25 | Naseem Ahmed Razzaq | SRO URL updated |
| 8 | 24-Jun-25 | Naseem Ahmed Razzaq | Sample JSON updated |
| 9 | 25-Jun-25 | Adeel Abbasi | Fields description updated |
| 10 | 30-Jun-25 | Arslan Nazir | Minor change in applicable scenarios |
| 11 | 02-July-25 | Mehboob Ur Rehman | Sample JSON updated |
| 12 | 24-July-25 | Arslan Nazir | Descriptions of SN010, SN018 and SN019 updated; Error Codes 401 & 402 added |

---

# 2. Purpose

The document is intended to help Supply Chain Operators understand the methods for sharing Digital Invoice data with FBR.

The source states that:

- each ERP or equivalent software must register in the FBR system from which it intends to upload invoice data; and
- taxpayers integrate their ERP/System with the FBR Digital Invoicing System using the documented API integration details.

## 2.1 Figure 1 - Invoice Focalization Process

The image on page 5 shows the invoice flow between an ERP, the Digital Invoicing API and the FBR processing environment. The diagram also shows FBR-side invoice verification and pre-populated annex outputs.

```mermaid
flowchart LR
    ERP["ERP / Equivalent Software<br/>Supply Chain Operator"]
    API["Digital Invoicing API"]
    GW["FBR Fiscal Interface"]
    FBR["FBR Central Servers<br/>Sales Data Controller"]
    BUYER["Buyer Pre-Populated Annex-A"]
    SELLER["Seller Pre-Populated Annex-C"]
    VERIFY["Buyer / Seller<br/>Invoice Verification"]

    ERP -- "Invoice Data" --> API
    API -- "Invoice No." --> ERP

    API -- "Fiscal Invoice Data" --> GW
    GW -- "Invoice No. / Fiscal Invoice Data" --> FBR

    FBR --> BUYER
    FBR --> SELLER
    FBR --> VERIFY
```

### FBR Sales Data Controller functions shown in the figure

The page-5 diagram explicitly lists the following FBR-side functions:

1. Digital Sign
2. Encrypt
3. Save the Data
4. Invoice No.

---

# 3. Data Sharing Mode

Digital Invoicing data sharing is documented as **real-time** using an FBR Web API. Data is exchanged according to the object models defined in the specification.

---

# 4. Web API and Security

The Web API resides on the PRAL ESP (Enterprise Service Platform) and exposes methods for Digital Invoicing data sharing between Supply Chain Operators and FBR.

## 4.1 Security Token

The API requires a security token in the header of each request.

The source states:

- the token is issued by PRAL;
- API URLs are provided with the token;
- the security token has a validity of **5 years**; and
- a new token is requested upon expiry.

The Postman screenshot on page 6 shows the token passed in the `Authorization` header with the word `Bearer`.

```http
Authorization: Bearer <security-token>
```

## 4.2 Main API Groups

- Digital Invoicing API
- Digital Invoicing Reference APIs

## 4.3 Standard HTTP Status Codes

The specification repeatedly documents:

| HTTP Status | Meaning |
|---|---|
| 200 | OK |
| 401 | Unauthorized |
| 500 | Internal Server Error - Contact Administrator |

---

# 5. Digital Invoicing API

The specification defines two real-time invoice methods:

1. **Post Invoice Data**
2. **Validate Invoice Data**

The source notes that routing between Sandbox and Production is based on the security token being used. It also provides distinct sample Sandbox URLs ending in `_sb` and separate Production URLs; see **Source Observations** at the end of this file.

---

# 6. Post Invoice Data

## 6.1 Sandbox Endpoint

```text
https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb
```

## 6.2 Production Endpoint

```text
https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata
```

## 6.3 Sandbox Sample Payload

The source notes that the invoice header is added only once in the object model.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "....7 or 13 digit of seller NTN/CNIC....",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "....7 or 13 digit of buyer NTN/CNIC....",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Registered",
  "invoiceRefNo": "",
  "scenarioId": "SN001",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "product Description",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1.0000,
      "totalValues": 0.00,
      "valueSalesExcludingST": 1000.00,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 180.00,
      "salesTaxWithheldAtSource": 0.00,
      "extraTax": 0.00,
      "furtherTax": 120.00,
      "sroScheduleNo": "",
      "fedPayable": 0.00,
      "discount": 0.00,
      "saleType": "Goods at standard rate (default)",
      "sroItemSerialNo": ""
    }
  ]
}
```

## 6.4 Production Payload Difference

The production example uses the same overall invoice/item structure but:

- does **not** include `scenarioId`;
- shows `buyerRegistrationType` as `"Unregistered"`; and
- shows an example `sroScheduleNo` of `"SRO123"`.

## 6.5 Invoice Header Field Description

| JSON Field | Type | Required | Sample | Description |
| --- | --- | --- | --- | --- |
| invoiceType | string | Required | "Sale Invoice" | Sales Invoice or Debit Note |
| invoiceDate | date | Required | "2025-04-21" | Date of invoice issuance |
| sellerNTNCNIC | string | Required | "0786909" | Seller NTN/CNIC |
| sellerBusinessName | string | Required | "Company 8" | Seller business name |
| sellerProvince | string | Required | "Sindh" | Seller province; value comes from Province reference API |
| sellerAddress | string | Required | "Karachi" | Seller business address |
| buyerNTNCNIC | string | Required; optional for unregistered buyer | 1000000000000 | Buyer NTN/CNIC |
| buyerBusinessName | string | Required | "FERTILIZER MANUFAC IRS NEW" | Buyer business name |
| buyerProvince | string | Required | "Sindh" | Buyer province; value comes from Province reference API |
| buyerAddress | string | Required | "Karachi" | Buyer address |
| buyerRegistrationType | string | Required | "Unregistered" | Registered or Unregistered |
| invoiceRefNo | string | Required only for debit note | 7327556DI1744111990654 | Reference invoice number for debit note; source states 22 digits for NTN and 28 digits for CNIC |
| scenarioId | string | Required for Sandbox only | "SN001" | Sandbox scenario ID / number |

## 6.6 Invoice Item Field Description

| JSON Field | Type | Required | Sample | Description |
| --- | --- | --- | --- | --- |
| hsCode | string | Required | "0101.2100" | Harmonized System (HS) Code of the product |
| productDescription | string | Required | "product Description" | Details of product or service sold |
| rate | string | Required | 18% | Tax Rate; `ratE_DESC` from reference API 5.8 |
| uoM | string | Required | "Numbers, pieces, units" | Unit of Measurement; `uom` from reference API 5.6 |
| quantity | number (decimal) | Required | 1.0000 | Quantity of the item sold |
| totalValues | number (decimal) | Required | 0.00 | Total sales value including tax |
| valueSalesExcludingST | number (decimal) | Required | 1000.00 | Sales value excluding sales tax |
| fixedNotifiedValueOrRetailPrice | number (decimal) | Required | 0.00 | Notified fixed price or retail price, item based |
| salesTaxApplicable | number (decimal) | Required | 180.00 | Amount of Sales Tax / FED in sales-tax mode, excluding Further & Extra tax |
| salesTaxWithheldAtSource | number (decimal) | Required | 0.00 | Sales Tax withheld at source |
| extraTax | number (decimal) | Optional | 0.00 | Extra Tax, if applicable |
| furtherTax | number (decimal) | Optional | 120.00 | Further Tax, if applicable |
| sroScheduleNo | string | Optional | "SRO123" | SRO Schedule No. |
| fedPayable | number (decimal) | Optional | 0.00 | Federal excise duty payable |
| discount | number (decimal) | Optional | 70.00 | Discount, if applicable |
| saleType | string | Required | "Goods at standard rate (default)" | Type of Sale |
| sroItemSerialNo | string | Optional | "" | Item serial number in SRO |

## 6.7 Sample Valid Post Response

```json
{
  "invoiceNumber": "7000007DI1747119701593",
  "dated": "2025-05-13 12:01:41",
  "validationResponse": {
    "statusCode": "00",
    "status": "Valid",
    "error": "",
    "invoiceStatuses": [
      {
        "itemSNo": "1",
        "statusCode": "00",
        "status": "Valid",
        "invoiceNo": "7000007DI1747119701593-1",
        "errorCode": "",
        "error": ""
      }
    ]
  }
}
```

## 6.8 Sample Invalid Post Response - Header / Invoice-Level Error

```json
{
  "dated": "2025-05-13 13:09:05",
  "validationResponse": {
    "statusCode": "01",
    "status": "Invalid",
    "errorCode": "0052",
    "error": "Provide proper HS Code with invoice no. null",
    "invoiceStatuses": null
  }
}
```

## 6.9 Sample Invalid Post Response - Item-Level Error

```json
{
  "dated": "2025-05-13 13:10:00",
  "validationResponse": {
    "statusCode": "00",
    "status": "invalid",
    "error": "",
    "invoiceStatuses": [
      {
        "itemSNo": "1",
        "statusCode": "01",
        "status": "Invalid",
        "invoiceNo": null,
        "errorCode": "0046",
        "error": "Provide rate."
      }
    ]
  }
}
```

### Response interpretation documented by the source

| Field | Meaning |
|---|---|
| Invoice Number | Invoice Number issued by FBR System |
| Status Code | `00` = Valid, `01` = Invalid |
| Exception | Error details |
| Invoice Status | Item serial number, item status code, Valid/Invalid status, FBR invoice number, error code and remarks |

---

# 7. Validate Invoice Data

## 7.1 Sandbox Endpoint

```text
https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata_sb
```

## 7.2 Production Endpoint

```text
https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata
```

The Validate method uses the same documented invoice object model as the Post method.

## 7.3 Sample Valid Validate Response

```json
{
  "dated": "2025-05-13 13:13:07",
  "validationResponse": {
    "statusCode": "00",
    "status": "Valid",
    "errorCode": null,
    "error": "",
    "invoiceStatuses": [
      {
        "itemSNo": "1",
        "statusCode": "00",
        "status": "Valid",
        "errorCode": null,
        "error": ""
      }
    ]
  }
}
```

## 7.4 Sample Invalid Validate Response

```json
{
  "dated": "2025-05-13 13:13:54",
  "validationResponse": {
    "statusCode": "00",
    "status": "Invalid",
    "errorCode": null,
    "error": "",
    "invoiceStatuses": [
      {
        "itemSNo": "1",
        "statusCode": "01",
        "status": "Invalid",
        "errorCode": "0046",
        "error": "Provide rate."
      }
    ]
  }
}
```

### Important response-handling observation

The invalid examples in the source show that a top-level `validationResponse.statusCode` may be `"00"` while:

- `validationResponse.status` is `"Invalid"`; and
- an item in `invoiceStatuses` has `statusCode: "01"`.

Therefore, an implementation based strictly on the supplied examples should inspect the **top-level status string and every item status**, rather than treating top-level `statusCode == "00"` alone as proof that the complete invoice is valid.

---

# 8. Digital Invoicing Reference APIs

| Section | Reference API | Method | Endpoint | Input | Key Response Fields |
| --- | --- | --- | --- | --- | --- |
| 5.1 | Province Code | GET | https://gw.fbr.gov.pk/pdi/v1/provinces | No request input | stateProvinceCode, stateProvinceDesc |
| 5.2 | Document Type ID | GET | https://gw.fbr.gov.pk/pdi/v1/doctypecode | No request input | docTypeId, docDescription |
| 5.3 | Item / HS Code | GET | https://gw.fbr.gov.pk/pdi/v1/itemdesccode | No request input | hS_CODE, description |
| 5.4 | SRO Item ID | GET | https://gw.fbr.gov.pk/pdi/v1/sroitemcode | No request input | srO_ITEM_ID, srO_ITEM_DESC |
| 5.5 | Transaction Type ID | GET | https://gw.fbr.gov.pk/pdi/v1/transtypecode | No request input | transactioN_TYPE_ID, transactioN_DESC |
| 5.6 | UOM ID | GET | https://gw.fbr.gov.pk/pdi/v1/uom | No request input | uoM_ID, description |
| 5.7 | SRO Schedule | GET | https://gw.fbr.gov.pk/pdi/v1/SroSchedule | Query parameters shown: rate_id, date, origination_supplier_csv | srO_ID, srO_DESC |
| 5.8 | Sale Type to Rate | GET | https://gw.fbr.gov.pk/pdi/v2/SaleTypeToRate | Query: date, transTypeId, originationSupplier | ratE_ID, ratE_DESC, ratE_VALUE |
| 5.9 | HS Code with UOM | GET | https://gw.fbr.gov.pk/pdi/v2/HS_UOM | Query: hs_code, annexure_id | uoM_ID, description |
| 5.10 | SRO Item | GET | https://gw.fbr.gov.pk/pdi/v2/SROItem | Query: date, sro_id | srO_ITEM_ID, srO_ITEM_DESC |
| 5.11 | STATL | GET | https://gw.fbr.gov.pk/dist/v1/statl | Request object shown: `{"regno":"0788762","date":"2025-05-18"}` | status code, status |
| 5.12 | Registration Type (Get_Reg_Type) | GET | https://gw.fbr.gov.pk/dist/v1/Get_Reg_Type | Request object shown: `{"Registration_No":"0788762"}` | statuscode, REGISTRATION_NO, REGISTRATION_TYPE |

## 8.1 Province Code - Example

```json
[
  {
    "stateProvinceCode": 7,
    "stateProvinceDesc": "PUNJAB"
  },
  {
    "stateProvinceCode": 8,
    "stateProvinceDesc": "SINDH"
  }
]
```

## 8.2 Document Type - Example

```json
[
  {
    "docTypeId": 4,
    "docDescription": "Sale Invoice"
  },
  {
    "docTypeId": 9,
    "docDescription": "Debit Note"
  }
]
```

## 8.3 Item / HS Code - Example

```json
[
  {
    "hS_CODE": "8432.1010",
    "description": "NUCLEAR REACTOR, BOILERS, MACHINERY AND MECHANICAL APPLIANCES; PARTS THEREOF..."
  },
  {
    "hS_CODE": "0304.7400",
    "description": "FISH AND CRUSTACEANS, MOLLUSCS AND OTHER AQUATIC INVERTEBRATES..."
  }
]
```

## 8.4 SRO Item Code - v1 Example

```json
[
  {
    "srO_ITEM_ID": 724,
    "srO_ITEM_DESC": "9"
  },
  {
    "srO_ITEM_ID": 728,
    "srO_ITEM_DESC": "1"
  }
]
```

## 8.5 Transaction Type - Example

```json
[
  {
    "transactioN_TYPE_ID": 82,
    "transactioN_DESC": "DTRE goods"
  },
  {
    "transactioN_TYPE_ID": 87,
    "transactioN_DESC": "Special procedure cottonseed"
  },
  {
    "transactioN_TYPE_ID": 111,
    "transactioN_DESC": "Electricity Supplied to marble/granite industry"
  }
]
```

## 8.6 UOM - Example

```json
[
  {
    "uoM_ID": 77,
    "description": "Square Metre"
  },
  {
    "uoM_ID": 13,
    "description": "KG"
  }
]
```

## 8.7 SRO Schedule

Example URL shown by the source:

```text
https://gw.fbr.gov.pk/pdi/v1/SroSchedule?rate_id=413&date=04-Feb-2024&origination_supplier_csv=1
```

Example response:

```json
[
  {
    "srO_ID": 7,
    "srO_DESC": "Zero Rated Gas"
  },
  {
    "srO_ID": 8,
    "srO_DESC": "5th Schedule"
  }
]
```

## 8.8 Sale Type to Rate

Example URL shown by the source:

```text
https://gw.fbr.gov.pk/pdi/v2/SaleTypeToRate?date=24-Feb-2024&transTypeId=18&originationSupplier=1
```

Input parameters:

| Field | Description |
|---|---|
| date | Date |
| transTypeId | ID of the transaction type |
| originationSuppl | Province ID |

Example response:

```json
[
  {
    "ratE_ID": 734,
    "ratE_DESC": "18% along with rupees 60 per kilogram",
    "ratE_VALUE": 18
  },
  {
    "ratE_ID": 280,
    "ratE_DESC": "0%",
    "ratE_VALUE": 0
  }
]
```

## 8.9 HS Code with UOM

Example URL:

```text
https://gw.fbr.gov.pk/pdi/v2/HS_UOM?hs_code=5904.9000&annexure_id=3
```

Example response:

```json
[
  {
    "uoM_ID": 77,
    "description": "Square Meter"
  }
]
```

## 8.10 SRO Item - v2

Example URL:

```text
https://gw.fbr.gov.pk/pdi/v2/SROItem?date=2025-03-25&sro_id=389
```

Example response:

```json
[
  {
    "srO_ITEM_ID": 17853,
    "srO_ITEM_DESC": "50"
  },
  {
    "srO_ITEM_ID": 17854,
    "srO_ITEM_DESC": "51"
  }
]
```

## 8.11 STATL

Endpoint:

```text
https://gw.fbr.gov.pk/dist/v1/statl
```

Sample request:

```json
{"regno":"0788762","date":"2025-05-18"}
```

The source shows the following example response variants:

```json
{
  "status code": "01",
  "status": "In-Active"
}
```

or

```json
{
  "status code": "02",
  "status": "In-Active"
}
```

## 8.12 Registration Type - Get_Reg_Type

Endpoint:

```text
https://gw.fbr.gov.pk/dist/v1/Get_Reg_Type
```

Sample request:

```json
{"Registration_No":"0788762"}
```

Example response variants:

```json
{
  "statuscode": "01",
  "REGISTRATION_NO": "0788762",
  "REGISTRATION_TYPE": "unregistered"
}
```

or

```json
{
  "statuscode": "00",
  "REGISTRATION_NO": "0788762",
  "REGISTRATION_TYPE": "Registered"
}
```

---

# 9. Digital Invoicing Logo and QR Code Printing

The visual instruction on page 35 states that the **FBR Digital Invoicing System logo and QR code must be printed on each invoice issued by taxpayers**.

## 9.1 QR Specifications shown in the image

| Requirement | Source value |
|---|---|
| QR Code Version | 2.0 |
| Matrix | 25 x 25 |
| Printed dimensions | 1.0 x 1.0 inch |

The same page instructs implementers to use the **FBR Digital Invoicing System image** on printed receipts.

---

# 10. Sales Error Codes

The source provides a sales-error catalogue across pages 36-41.

| Code | MESSAGE_DESC | BRIEF_MSG_DESC / Meaning |
| --- | --- | --- |
| 0001 | Seller not registered for sales tax, please provide valid registration/NTN. | Seller is not registered for sales tax, please provide valid seller registration/NTN. |
| 0002 | Invalid Buyer Registration No or NTN | Buyer Registration Number or NTN is not in proper format; provide buyer registration number in 13 digits or NTN in 7 or 9 digits. |
| 0003 | Provide proper invoice type. | Invoice type is not valid or empty; provide valid invoice type. |
| 0005 | Please provide date in valid format 01-DEC-2021 | Invoice date is not in proper format; source says use `YYYY-MM-DD`, e.g. `2025-05-25`. |
| 0006 | Sale invoice not exist. | Sales invoice does not exist against STWH. |
| 0007 | Wrong Sale type is selected with invoice no (Invoice no) | Selected invoice type is not associated with proper registration number; select actual invoice type. |
| 0008 | ST withheld at source should either be zero or same as sales tax/fed in st mode. | ST withheld at source is not equal to zero or sales tax; enter zero or equal to sales tax. |
| 0009 | Provide Buyer registration No. | Buyer Registration Number cannot be empty; provide proper buyer registration number. |
| 0010 | Provide Buyer Name. | Buyer Name cannot be empty; provide valid buyer name. |
| 0012 | Provide Buyer Registration Type | Buyer Registration type cannot be empty; provide valid Buyer Registration type. |
| 0011 | Provide invoice type. | Invoice type cannot be empty; provide valid invoice type. |
| 0013 | Provide valid Sale type. | Sale type cannot be empty/null; provide valid sale type. |
| 0018 | Please provide Sales Tax/FED in ST Mode | Sales Tax/FED cannot be empty; provide valid Sales Tax/FED. |
| 0019 | Please provide HSCode | HS Code cannot be empty; provide valid HS Code. |
| 0020 | Please provide Rate | Rate field cannot be empty; provide Rate. |
| 0021 | Please provide Value of Sales Excl. ST /Quantity | Value of Sales Excl. ST /Quantity cannot be empty; provide valid value/quantity. |
| 0022 | Please provide ST withheld at Source or STS Withheld | ST withheld at Source or STS Withheld cannot be empty; provide a valid value. |
| 0023 | Please provide Sales Tax | Sales Tax cannot be empty; provide valid Sales Tax. |
| 0024 | Please provide ST withheld | Sales Tax withheld cannot be empty; provide valid Sales Tax withheld. |
| 0026 | Invoice Reference No. is required. | Invoice Reference No. is mandatory for debit/credit note; provide valid reference number. |
| 0027 | Reason is required. | Reason is mandatory for debit/credit note; provide valid reason. |
| 0028 | Reason Remarks are required. | Reason is selected as `Others`; provide valid remarks. |
| 0029 | Invoice date must be greater or equal to original invoice no. | Debit/Credit note date should be equal to or greater than original invoice date. |
| 0030 | Unregistered distributer type not allowed before date | Unregistered distributor type not allowed before system cut-off date. |
| 0031 | Provide Sales Tax | Sales Tax is not mentioned; provide Sales Tax. |
| 0032 | STWH can only be created for GOV/FTN Holders. | User is not FTN holder; STWH can only be created for GOV/FTN Holders without sales invoice. |
| 0034 | {0} only allowed within {1} days of invoice date of the original invoice | Debit/Credit note can only be added within 180 days of original invoice date. |
| 0035 | {0} date must be greater or equal to original invoice date. | Note date must be greater than or equal to original invoice date. |
| 0036 | Total {1} value of {0} invoice(s) is greater than {1} of original invoice. Value of Sales | Credit Note Value of Sale must be less than or equal to value of Sale in original invoice. |
| 0037 | Total {1} value of {0} invoice(s) is greater than {1} of original invoice. ST Withheld as WH Agent | Credit Note Value of ST Withheld must be less than or equal to ST Withheld in original invoice. |
| 0039 | Sale invoice not exist. | For registered users, STWH invoice fields must be same as sale invoice. |
| 0041 | Provide invoice No. | Invoice number cannot be empty; provide invoice number. |
| 0042 | Provide invoice date. | Invoice date cannot be empty; provide invoice date. |
| 0043 | Provide valid Date. | Invoice date is not valid; provide valid invoice date. |
| 0044 | Provide HS Code. | HS Code cannot be empty; provide HS Code. |
| 0046 | Provide rate. | Rate cannot be empty; provide valid rate as per selected Sales Type. |
| 0050 | Please provide valid Sales Tax withheld. For sale type 'Cotton ginners', Sales Tax Withheld must be equal to Sales Tax or zero | For Cotton ginners, Sales Tax Withheld must be equal to Sales Tax or zero. |
| 0052 | Please provide valid HS Code against invoice no: | HS Code does not match the provided sale type; provide valid HS Code against sale type. |
| 0053 | Provided buyer registration type is invalid | Buyer Registration Type is invalid; provide valid Buyer Registration Type. |
| 0055 | Please Provide ST Withheld as WH Agent | Sales tax withheld cannot be empty or invalid format; provide valid sales tax withheld. |
| 0056 | Buyer not exists in steel sector. | Buyer does not exist in steel sector. |
| 0057 | Reference Invoice does not exist. | Reference invoice for debit/credit note does not exist; provide valid Invoice Reference No. |
| 0058 | Self-invoicing not allowed | Buyer and Seller Registration number are same; this type of invoice is not allowed. |
| 0064 | Reference invoice already exist. | Credit note is already added to an invoice. |
| 0067 | {1} of {0} invoice is greater than {1} of original invoice. | Sales Tax value of Debit Note is greater than original invoice's sales tax. |
| 0068 | {1} of {0} invoice is less than {1} of original invoice. | Sales Tax value of Credit Note is less than original invoice's sales tax according to the rate. |
| 0070 | STWH cannot be created for unregistered buyers. | User is not registered; STWH is allowed only for registered user. |
| 0071 | Entry of {0} against the declared invoice is not allowed. | Credit note allowed to add only for specific users. |
| 0073 | Provide Sale Origination Province of Supplier | Sale Origination Province of Supplier cannot be empty; provide valid value. |
| 0074 | Provide Destination of Supply | Destination of Supply cannot be empty; provide valid Destination of Supply. |
| 0077 | Provide SRO/Schedule No. | SRO/Schedule Number cannot be empty; provide valid SRO/Schedule Number. |
| 0078 | Provide Item Sr. No. | Item serial number cannot be empty; provide valid item serial number. |
| 0079 | If Value of Sales Excl. ST greater than {0}. Rate {1} not allowed. | If sales value is greater than 20,000 then rate 5% is not allowed. |
| 0080 | Please provide Further Tax | Further Tax cannot be empty; provide valid Further Tax. |
| 0081 | Please provide Input Credit not Allowed | `Input Credit not Allowed` cannot be empty; provide the value. |
| 0082 | The Seller is not registered for sales tax. Please provide a valid registration/NTN. | The Seller is not registered for sales tax; provide a valid registration/NTN. |
| 0083 | Mismatch Seller Registration No. | Seller Reg No. does not match; provide valid Seller Registration Number. |
| 0085 | Please provide Total Value of Sales (In case of PFAD only) | Total Value of Sales is not provided; provide valid value for PFAD. |
| 0086 | You are not an EFS license holder who has imported Compressor Scrap in the last 12 months. | Same condition repeated in source brief. |
| 0087 | Petroleum Levy rates not configured properly. | Update Petroleum Levy rates properly. |
| 0088 | Alphanumeric and (-) contained invoice No. is allowed. (-) should be in between Alphanumeric string. | Invoice number must be valid alphanumeric format; example `Inv-001`. |
| 0089 | Please provide FED Charged | FED Charged cannot be empty; provide valid FED Charged. |
| 0090 | Please provide Fixed / notified value or Retail Price | Fixed/notified value or Retail Price cannot be empty; provide valid value. |
| 0091 | Extra tax must be empty. | Extra tax must be empty. |
| 0092 | Provide Valid Sale Type. | Purchase type cannot be empty; provide valid purchase type. |
| 0093 | Selected Sale Type are not allowed to Manufacturer. | Selected sale type is not allowed to Manufacturer; select proper sale type. |
| 0095 | Please provide Extra Tax | Extra Tax cannot be empty; provide valid extra tax. |
| 0096 | For selected HSCode only KWH UOM is allowed. | For provided HS Code, only KWH UOM is allowed. |
| 0097 | Provide UOM KG. | Provide UOM in KG. |
| 0098 | Please provide Quantity / Electricity Units | Quantity/Electricity Unit cannot be empty; provide valid value. |
| 0099 | Provide uom. | UOM is not valid; it must be according to given HS Code. |
| 0100 | Cotton Ginners allowed against registered buyers only. | Registered user cannot add sale invoice; source says only cotton ginner sale type is allowed for registered users. |
| 0101 | Please Use Toll Manufacturing Sale Type for Steel Sector. | Sale type is not selected properly; use Toll Manufacturing Sale Type for Steel Sector. |
| 0102 | Calculated tax not matched in 3rd schedule | Calculated sales tax does not match the 3rd Schedule calculation formula. |
| 0103 | The calculated tax for Potassium Chlorate does not match. | Calculated tax does not match for Potassium Chlorate according to the source rule. |
| 0104 | The calculated percentage sales tax does not match. | Calculated percentage of sales tax does not match; calculation must respect provided rate. |
| 0105 | The calculated sales tax for the quantity is incorrect. | Calculated sales tax for quantity is incorrect. |
| 0106 | The Buyer is not registered for sales tax. Please provide a valid registration/NTN. | Buyer is not registered for sales tax; provide a valid registration/NTN. |
| 0107 | Mismatch Buyer Registration No. | Buyer Reg No. does not match; provide valid Buyer Registration Number. |
| 0108 | Invalid Seller Registration No or NTN | Seller Reg No. is not valid; provide valid Seller Registration Number/NTN. |
| 0109 | Wrong invoice type is selected in invoice no | Invoice type is not selected properly; select proper invoice type. |
| 0111 | Wrong purchase type is selected with invoice no | Purchase type is not selected properly; provide proper purchase type. |
| 0113 | System is unable to parse date. Please provide date in valid format dd-MMM-yy. | Source brief says date should be in `YYYY-MM-DD`, e.g. `2025-05-25`. |
| 0300 | Provided decimal value is not valid at field | Source example lists invalid decimal values for Discount, Total Value, FED Payable, Extra Tax, Further Tax, SalesTaxWithheldAtSource and Quantity at item 1. |
| 0401 | The provided seller NTN/CNIC does not have a valid or authorized access token | Unauthorized access: seller registration number format/token association is invalid or token does not exist against seller registration number. |
| 0402 | The provided buyer NTN/CNIC does not have a valid or authorized access token | Unauthorized access: buyer registration number format/token association is invalid or token does not exist against buyer registration number. |

---

# 11. Purchase Error Codes

The source provides purchase error codes on pages 42-45. Some rows are repeated across the continuation pages; the table below keeps one entry per unique code.

| Code | MESSAGE_DESC | BRIEF_MSG_DESC / Meaning |
| --- | --- | --- |
| 0156 | Invalid NTN / Reg No. provided. | NTN/Reg. No is invalid/Null; provide valid NTN/Reg. No. |
| 0157 | The Buyer is not registered for sales tax. Please provide a valid registration/NTN. | Buyer is not registered for sales tax; provide valid Registration/NTN. |
| 0158 | Mismatch Buyer Registration No. | Buyer Reg No. does not match; provide valid Buyer Registration Number. |
| 0159 | FTN holder as seller not allowed for purchases. | FTN Holder as Seller is not allowed for purchases. |
| 0160 | Provide Buyer Name. | Buyer Name cannot be empty; provide valid buyer name. |
| 0161 | Invoice Date must be greater or equal to {0} | Invoice Date must be greater than or equal to original sale invoice date. |
| 0162 | Provide Sale Type. | Sale Type cannot be empty/Invalid; provide valid Sale Type. |
| 0163 | Selected Sale Type are not allowed to Manufacturer. | Provided Sale Type is not allowed for Manufacturer. |
| 0164 | For selected HSCode only KWH UOM is allowed. | For provided HS Code, only KWH UOM is allowed. |
| 0165 | Provide UOM KG. | Provide UOM in KG. |
| 0166 | Please provide Quantity / Electricity Units | Quantity/Electricity Unit cannot be empty; provide valid value. |
| 0167 | Provide Value of Sales Excl. ST | Value of Sales Excl. ST cannot be empty/Invalid; provide valid value. |
| 0168 | Cotton Ginners allowed against registered buyers only. | Only cotton ginner purchase type is allowed for registered users. |
| 0169 | STWH can only be created for GOV/FTN Holders. | User is not FTN holder; STWH can only be created for GOV/FTN Holders without purchase invoice. |
| 0170 | If Value of Sales Excl. ST greater than {0}. Rate {1} not allowed. | If Value of Sales Excl. ST is greater than 20,000 then rate 5% is not allowed. |
| 0171 | You are not an EFS license holder who has imported Compressor Scrap in the last 12 months. | Same condition repeated in source brief. |
| 0172 | Petroleum Levy rates not configured properly. | Update Petroleum Levy rates properly. |
| 0173 | Alphanumeric and (-) contained invoice No. is allowed. (-) should be in between Alphanumeric string. | Invoice number must be valid alphanumeric format; example `Inv-001`. |
| 0174 | Please provide Sales Tax | Sales Tax cannot be empty; provide valid Sales Tax. |
| 0175 | Please provide Fixed / notified value or Retail Price | Fixed/notified value or Retail Price cannot be empty; provide valid value. |
| 0176 | Please provide ST withheld at Source | ST withheld at Source cannot be empty; provide valid value. |
| 0177 | Please provide Further Tax | Further Tax cannot be empty; provide valid further tax. |

---

# 12. Scenarios for Sandbox Testing

| Scenario | Description | Sale Type / Purchase Type |
| --- | --- | --- |
| SN001 | Goods at standard rate to registered buyers | Goods at Standard Rate (default) |
| SN002 | Goods at standard rate to unregistered buyers | Goods at Standard Rate (default) |
| SN003 | Sale of Steel (Melted and Re-Rolled) | Steel Melting and re-rolling |
| SN004 | Sale by Ship Breakers | Ship breaking |
| SN005 | Reduced rate sale | Goods at Reduced Rate |
| SN006 | Exempt goods sale | Exempt Goods |
| SN007 | Zero rated sale | Goods at zero-rate |
| SN008 | Sale of 3rd schedule goods | 3rd Schedule Goods |
| SN009 | Cotton Spinners purchase from Cotton Ginners (Textile Sector) | Cotton Ginners |
| SN010 | Telecom services rendered or provided | Telecommunication services |
| SN011 | Toll Manufacturing sale by Steel sector | Toll Manufacturing |
| SN012 | Sale of Petroleum products | Petroleum Products |
| SN013 | Electricity Supply to Retailers | Electricity Supply to Retailers |
| SN014 | Sale of Gas to CNG stations | Gas to CNG stations |
| SN015 | Sale of mobile phones | Mobile Phones |
| SN016 | Processing / Conversion of Goods | Processing/ Conversion of Goods |
| SN017 | Sale of Goods where FED is charged in ST mode | Goods (FED in ST Mode) |
| SN018 | Services rendered or provided where FED is charged in ST mode | Services (FED in ST Mode) |
| SN019 | Services rendered or provided | Services |
| SN020 | Sale of Electric Vehicles | Electric Vehicle |
| SN021 | Sale of Cement /Concrete Block | Cement /Concrete Block |
| SN022 | Sale of Potassium Chlorate | Potassium Chlorate |
| SN023 | Sale of CNG | CNG Sales |
| SN024 | Goods sold that are listed in SRO 297(1)/2023 | Goods as per SRO.297(I)/2023 |
| SN025 | Drugs sold at fixed ST rate under serial 81 of Eighth Schedule Table 1 | Non-Adjustable Supplies |
| SN026 | Sale to End Consumer by retailers | Goods at Standard Rate (default) |
| SN027 | Sale to End Consumer by retailers | 3rd Schedule Goods |
| SN028 | Sale to End Consumer by retailers | Goods at Reduced Rate |

> **Source note:** Scenario IDs **SN026, SN027 and SN028** are applicable only if the taxpayer is registered as a **retailer** in the sales-tax profile.

---

# 13. Applicable Scenarios Based on Business Activity

The following matrix is transcribed from pages 47-51. Scenario lists are preserved as written in the source, including repeated scenario IDs where they appear.

| Sr. | Business Activity | Sector | Applicable Scenarios |
| --- | --- | --- | --- |
| 1 | Manufacturer | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024 |
| 2 | Manufacturer | Steel | SN003, SN004, SN011 |
| 3 | Manufacturer | FMCG | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN008 |
| 4 | Manufacturer | Textile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN009 |
| 5 | Manufacturer | Telecom | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN010 |
| 6 | Manufacturer | Petroleum | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN012 |
| 7 | Manufacturer | Electricity Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN013 |
| 8 | Manufacturer | Gas Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN014 |
| 9 | Manufacturer | Services | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN018, SN019 |
| 10 | Manufacturer | Automobile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN020 |
| 11 | Manufacturer | CNG Stations | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN023 |
| 12 | Manufacturer | Pharmaceuticals | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024 |
| 13 | Manufacturer | Wholesale / Retails | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |
| 16 | Importer | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024 |
| 17 | Importer | Steel | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN003, SN004, SN011 |
| 18 | Importer | FMCG | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN008 |
| 19 | Importer | Textile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN009 |
| 20 | Importer | Telecom | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN010 |
| 21 | Importer | Petroleum | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN012 |
| 22 | Importer | Electricity Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN013 |
| 23 | Importer | Gas Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN014 |
| 24 | Importer | Services | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN018, SN019 |
| 25 | Importer | Automobile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN020 |
| 26 | Importer | CNG Stations | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN023 |
| 27 | Importer | Pharmaceuticals | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN025 |
| 28 | Importer | Wholesale / Retails | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |
| 31 | Distributor | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |
| 32 | Distributor | Steel | SN003, SN004, SN011, SN026, SN027, SN028, SN008 |
| 33 | Distributor | FMCG | SN008, SN026, SN027, SN028, SN008 |
| 34 | Distributor | Textile | SN009, SN026, SN027, SN028, SN008 |
| 35 | Distributor | Telecom | SN010, SN026, SN027, SN028, SN008 |
| 36 | Distributor | Petroleum | SN012, SN026, SN027, SN028, SN008 |
| 37 | Distributor | Electricity Distribution | SN013, SN026, SN027, SN028, SN008 |
| 38 | Distributor | Gas Distribution | SN014, SN026, SN027, SN028, SN008 |
| 39 | Distributor | Services | SN018, SN019, SN026, SN027, SN028, SN008 |
| 40 | Distributor | Automobile | SN020, SN026, SN027, SN028, SN008 |
| 41 | Distributor | CNG Stations | SN023, SN026, SN027, SN028, SN008 |
| 42 | Distributor | Pharmaceuticals | SN025, SN026, SN027, SN028, SN008 |
| 43 | Distributor | Wholesale / Retails | SN001, SN002, SN026, SN027, SN028, SN008 |
| 46 | Wholesaler | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |
| 47 | Wholesaler | Steel | SN003, SN004, SN011, SN026, SN027, SN028, SN008 |
| 48 | Wholesaler | FMCG | SN008, SN026, SN027, SN028, SN008 |
| 49 | Wholesaler | Textile | SN009, SN026, SN027, SN028, SN008 |
| 50 | Wholesaler | Telecom | SN010, SN026, SN027, SN028, SN008 |
| 51 | Wholesaler | Petroleum | SN012, SN026, SN027, SN028, SN008 |
| 52 | Wholesaler | Electricity Distribution | SN013, SN026, SN027, SN028, SN008 |
| 53 | Wholesaler | Gas Distribution | SN014, SN026, SN027, SN028, SN008 |
| 54 | Wholesaler | Services | SN018, SN019, SN026, SN027, SN028, SN008 |
| 55 | Wholesaler | Automobile | SN020, SN026, SN027, SN028, SN008 |
| 56 | Wholesaler | CNG Stations | SN023, SN026, SN027, SN028, SN008 |
| 57 | Wholesaler | Pharmaceuticals | SN025, SN026, SN027, SN028, SN008 |
| 58 | Wholesaler | Wholesale / Retails | SN001, SN002, SN026, SN027, SN028, SN008 |
| 61 | Exporter | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024 |
| 62 | Exporter | Steel | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN003, SN004, SN011 |
| 63 | Exporter | FMCG | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN008 |
| 64 | Exporter | Textile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN009 |
| 65 | Exporter | Telecom | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN010 |
| 66 | Exporter | Petroleum | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN012 |
| 67 | Exporter | Electricity Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN013 |
| 68 | Exporter | Gas Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN014 |
| 69 | Exporter | Services | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN018, SN019 |
| 70 | Exporter | Automobile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN020 |
| 71 | Exporter | CNG Stations | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN023 |
| 72 | Exporter | Pharmaceuticals | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN025 |
| 73 | Exporter | Wholesale / Retails | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |
| 76 | Retailer | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |
| 77 | Retailer | Steel | SN003, SN004, SN011 |
| 78 | Retailer | FMCG | SN026, SN027, SN028, SN008 |
| 79 | Retailer | Textile | SN009, SN026, SN027, SN028, SN008 |
| 80 | Retailer | Telecom | SN010, SN026, SN027, SN028, SN008 |
| 81 | Retailer | Petroleum | SN012, SN026, SN027, SN028, SN008 |
| 82 | Retailer | Electricity Distribution | SN013, SN026, SN027, SN028, SN008 |
| 83 | Retailer | Gas Distribution | SN014, SN026, SN027, SN028, SN008 |
| 84 | Retailer | Services | SN018, SN019, SN026, SN027, SN028, SN008 |
| 85 | Retailer | Automobile | SN020, SN026, SN027, SN028, SN008 |
| 86 | Retailer | CNG Stations | SN023, SN026, SN027, SN028, SN008 |
| 87 | Retailer | Pharmaceuticals | SN025, SN026, SN027, SN028, SN008 |
| 88 | Retailer | Wholesale / Retails | SN026, SN027, SN028, SN008 |
| 91 | Service Provider | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN018, SN019 |
| 92 | Service Provider | Steel | SN003, SN004, SN011, SN018, SN019 |
| 93 | Service Provider | FMCG | SN008, SN018, SN019 |
| 94 | Service Provider | Textile | SN009, SN018, SN019 |
| 95 | Service Provider | Telecom | SN010, SN018, SN019 |
| 96 | Service Provider | Petroleum | SN012, SN018, SN019 |
| 97 | Service Provider | Electricity Distribution | SN013, SN018, SN019 |
| 98 | Service Provider | Gas Distribution | SN014, SN018, SN019 |
| 99 | Service Provider | Services | SN018, SN019 |
| 100 | Service Provider | Automobile | SN020, SN018, SN019 |
| 101 | Service Provider | CNG Stations | SN023, SN018, SN019 |
| 102 | Service Provider | Pharmaceuticals | SN025, SN018, SN019 |
| 103 | Service Provider | Wholesale / Retails | SN026, SN027, SN028, SN008, SN018, SN019 |
| 106 | Other | All Other Sectors | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024 |
| 107 | Other | Steel | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN003, SN004, SN011 |
| 108 | Other | FMCG | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN008 |
| 109 | Other | Textile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN009 |
| 110 | Other | Telecom | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN010 |
| 111 | Other | Petroleum | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN012 |
| 112 | Other | Electricity Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN013 |
| 113 | Other | Gas Distribution | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN014 |
| 114 | Other | Services | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN018, SN019 |
| 115 | Other | Automobile | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN020 |
| 116 | Other | CNG Stations | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN023 |
| 117 | Other | Pharmaceuticals | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN025 |
| 118 | Other | Wholesale / Retails | SN001, SN002, SN005, SN006, SN007, SN015, SN016, SN017, SN021, SN022, SN024, SN026, SN027, SN028, SN008 |

---

# 14. Developer-Oriented Integration Flow

The specification can be implemented as the following source-driven sequence:

```mermaid
flowchart TD
    A["Register ERP / equivalent software with FBR"]
    B["Obtain PRAL security token"]
    C["Configure Authorization: Bearer token"]
    D["Load / query reference data<br/>Province, Doc Type, HS, UOM, Transaction Type, Rate, SRO"]
    E["Build invoice header + item model"]
    F["Sandbox: attach scenarioId"]
    G["Call Validate Invoice Data"]
    H{"Invoice and all items valid?"}
    I["Correct field / tax / reference errors"]
    J["Call Post Invoice Data"]
    K["Persist FBR invoice number + validation response"]
    L["Print invoice with FBR DI logo + 1x1 inch QR"]

    A --> B --> C --> D --> E --> F --> G --> H
    H -- "No" --> I --> G
    H -- "Yes" --> J --> K --> L
```

---

# 15. Practical Parsing and Validation Rules Derived from the Specification

These points are directly grounded in the fields, examples and diagrams in the supplied specification:

- Keep the FBR security token out of the invoice payload and send it through the `Authorization` header.
- Treat `scenarioId` as a Sandbox-only field.
- Use the reference APIs for Province, Document Type, HS Code, SRO, Transaction Type, UOM and Rate values rather than assuming free-text values will be accepted.
- `buyerNTNCNIC` is documented as optional for an unregistered buyer.
- `invoiceRefNo` is required for a debit note.
- A posted valid invoice returns an FBR `invoiceNumber`; the source also shows item-level invoice numbering.
- Parse both `validationResponse` and every object inside `invoiceStatuses`.
- Map API error codes to user-facing validation messages before submission where possible.
- Select Sandbox test scenarios based on the taxpayer's Business Activity and Sector matrix.
- Invoice rendering must include the FBR Digital Invoicing logo and the documented QR specification.

---

# 16. Source Observations and Internal Inconsistencies

This section does **not** replace or correct the PRAL specification. It records issues visible inside Version 1.12 that an implementation team should verify with PRAL/FBR rather than silently guessing.

1. **Sandbox/Production routing wording vs sample URLs**  
   Section 4 states that DI data-acquisition URLs will remain the same and routing is based on the security token. However, the sample API sections publish separate Sandbox endpoints with `_sb` and separate Production endpoints without `_sb`.

2. **Top-level status code vs item validity**  
   Invalid response examples show top-level `statusCode: "00"` while the overall `status` is `"Invalid"` and an item has `statusCode: "01"`. Application logic should therefore not rely on the top-level numeric/string code alone.

3. **Field-name typo in source table**  
   The invoice-field table spells `buyerRegistrationType` as `buyeRegistrationType` in places, while JSON payload examples use `buyerRegistrationType`.

4. **Rate API parameter naming**  
   The example URL uses `originationSupplier`, while the input table shows `originationSuppl`.

5. **STATL example**  
   Page 33 shows both sample status codes `"01"` and `"02"` with the status text `"In-Active"`. The document does not explain a distinction between those two examples.

6. **Purchase error table repetition**  
   Pages 43-45 repeat several purchase error rows. This Markdown keeps a unique list rather than reproducing duplicated continuation rows.

7. **Source formatting / terminology**  
   Minor spelling and capitalization inconsistencies such as `Json`, `meth`, `HSCode`, `UOM`, `Sale Type`, and `Focalization` appear in the original document. This conversion normalizes headings for readability while retaining API field names and source semantics.

---

# 17. Implementation Checklist

- [ ] ERP/System registration completed with FBR/PRAL.
- [ ] Backend stores PRAL token securely.
- [ ] `Authorization: Bearer <token>` added to API requests.
- [ ] Sandbox and Production endpoint configuration separated.
- [ ] Province reference data integrated.
- [ ] Document Type reference data integrated.
- [ ] HS Code / item reference data integrated.
- [ ] Transaction Type reference data integrated.
- [ ] UOM reference data integrated.
- [ ] Rate lookup integrated.
- [ ] SRO Schedule and SRO Item lookups integrated where applicable.
- [ ] Buyer registration type lookup integrated.
- [ ] Invoice header validation implemented.
- [ ] Item-level validation implemented.
- [ ] Debit-note `invoiceRefNo` logic implemented.
- [ ] Sandbox `scenarioId` logic implemented.
- [ ] Applicable scenario matrix mapped to taxpayer Business Activity + Sector.
- [ ] Validate API integrated.
- [ ] Post API integrated.
- [ ] Nested validation/item-status parsing implemented.
- [ ] Sales error codes mapped.
- [ ] Purchase error codes mapped if purchase workflows use them.
- [ ] FBR invoice number persisted after successful posting.
- [ ] FBR DI logo included on printed invoice/receipt.
- [ ] QR Code Version 2.0, 25 x 25, 1.0 x 1.0 inch configured as documented.

---

# 18. Conversion Note

This Markdown was produced by reviewing all **51 pages** of the supplied Version 1.12 PDF, including:

- normal document text;
- JSON request/response examples;
- field-description tables;
- API endpoint/reference tables;
- Postman authorization screenshot;
- the page-5 invoice flow diagram;
- QR/logo printing visuals;
- sales/purchase error-code tables; and
- the multi-page Business Activity / Sandbox Scenario matrix.

The image content was translated into editable Markdown, Mermaid diagrams, structured tables and code blocks rather than being treated as decorative page imagery.
