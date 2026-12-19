# DI Scenarios for Sandbox Testing (PRAL / FBR Digital Invoicing)

Reference: *DI Scenarios Description for Sandbox Testing*, Document Version 1.11, PRAL © 2025.

This file lists all 28 sandbox scenarios (SN001–SN028) with their description and a sample request JSON payload, for use when implementing/testing against the DI API sandbox.

---

## SN001: Sale of Standard Rate Goods to Registered Buyers

Sale of goods at the standard sales tax rate to sales-tax-registered buyers (who can claim input tax credit).

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-10",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerNTNCNIC": "8885801",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "2046004",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "scenarioId": "SN001",
  "buyerRegistrationType": "Registered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 400,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 180,
      "salesTaxWithheldAtSource": 0,
      "extraTax": "",
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Goods at standard rate (default)",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN002: Sale of Standard Rate Goods to Unregistered Buyers

B2C sale of standard-rate goods to a buyer not registered for sales tax; no input tax credit for buyer.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-10",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerNTNCNIC": "8885801",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1234567",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "scenarioId": "SN002",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 400,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 180,
      "salesTaxWithheldAtSource": 0,
      "extraTax": "",
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Goods at standard rate (default)",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN003: Sale of Steel (Melted and Re-Rolled) — Billets, Ingots, Long Bars

Steel sector, traded by re-rollers/manufacturers; distinct tax treatment/SRO may apply.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerBusinessName": "Company 7",
  "sellerNTNCNIC": "8885801",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "3710505701479",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "sellerAddress": "Karachi",
  "invoiceRefNo": "0",
  "scenarioId": "SN003",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "7214.1010",
      "productDescription": "",
      "rate": "18%",
      "uoM": "MT",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": "205000.00",
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": "36900",
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Steel melting and re-rolling",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN004: Sale of Steel Scrap by Ship Breakers

Scrap steel recovered from dismantled ships; sector-specific tax treatment.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-26",
  "sellerNTNCNIC": "4130276175937",
  "sellerBusinessName": "Company 8",
  "sellerAddress": "Karachi",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "3710505701479",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250421-001",
  "scenarioId": "SN004",
  "items": [
    {
      "hsCode": "7204.1010",
      "productDescription": "",
      "rate": "18%",
      "uoM": "MT",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": "175000",
      "salesTaxApplicable": "31500",
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Ship breaking",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN005: Sales of Reduced Rate Goods (Eighth Schedule)

Goods taxed at a reduced rate (basic food/medicine/essentials) per Eighth Schedule.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-06-30",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "B2",
  "sellerAddress": "Karachi",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "scenarioId": "SN005",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0102.2930",
      "productDescription": "product Description41",
      "rate": "1%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1.0000,
      "totalValues": 0.00,
      "valueSalesExcludingST": 1000.00,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 10,
      "salesTaxWithheldAtSource": 50.23,
      "extraTax": "",
      "furtherTax": 120.00,
      "sroScheduleNo": "EIGHTH SCHEDULE Table 1",
      "fedPayable": 50.36,
      "discount": 56.36,
      "saleType": "Goods at Reduced Rate",
      "sroItemSerialNo": "82"
    }
  ]
}
```

---

## SN006: Sale of Exempt Goods (Sixth Schedule)

Goods exempt from sales tax entirely (agricultural products, medicines, basic necessities).

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-07-01",
  "sellerBusinessName": "Company 8",
  "sellerNTNCNIC": "8885801",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "2046004",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250515-001",
  "scenarioId": "SN006",
  "buyerRegistrationType": "Registered",
  "items": [
    {
      "hsCode": "0102.2930",
      "productDescription": "product Description41",
      "rate": "Exempt",
      "uoM": "Numbers, pieces, units",
      "quantity": 1.0000,
      "totalValues": 0.00,
      "valueSalesExcludingST": 10,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 0,
      "salesTaxWithheldAtSource": 50.23,
      "extraTax": "",
      "furtherTax": 120.00,
      "sroScheduleNo": "6th Schd Table I",
      "fedPayable": 50.36,
      "discount": 56.36,
      "saleType": "Exempt goods",
      "sroItemSerialNo": "100"
    }
  ]
}
```

---

## SN007: Sale of Zero-Rated Goods (Fifth Schedule)

Goods taxed at 0%; seller can still claim input tax credit. Often exports.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerBusinessName": "Company 7",
  "sellerNTNCNIC": "8885801",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "3710505701479",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "sellerAddress": "Karachi",
  "scenarioId": "SN007",
  "buyerRegistrationType": "Unregistered",
  "invoiceRefNo": "0",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "0%",
      "uoM": "Numbers, pieces, units",
      "quantity": 100,
      "totalValues": 0,
      "valueSalesExcludingST": 100,
      "salesTaxApplicable": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "327(I)/2008",
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Goods at zero-rate",
      "sroItemSerialNo": "1"
    }
  ]
}
```

---

## SN008: Sale of 3rd Schedule Goods

Taxed on printed retail price, not transaction value; tax typically paid by manufacturer/importer.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 7",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "3710505701479",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "sellerAddress": "Karachi",
  "invoiceRefNo": "0",
  "scenarioId": "SN008",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 100,
      "totalValues": 145,
      "valueSalesExcludingST": 0,
      "fixedNotifiedValueOrRetailPrice": 1000,
      "salesTaxApplicable": 180,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "3rd Schedule Goods",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN009: Purchase From Registered Cotton Ginners

Registered-buyer only. Cotton trade taxation; may involve reverse charge/input tax mechanisms.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-15",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "2046004",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "scenarioId": "SN009",
  "buyerRegistrationType": "Registered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 0,
      "totalValues": 2500,
      "valueSalesExcludingST": 2500,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 450,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Cotton ginners",
      "sroItemSerialNo": ""
    }
  ]
}
```
> Note: `buyerRegistrationType` must be **Registered only** for this scenario.

---

## SN010: Sale Of Telecom Services by Mobile Operators

Telecom services (calls, data, SMS); may involve FED + GST, province-dependent.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-15",
  "sellerBusinessName": "Company 8",
  "sellerNTNCNIC": "8885801",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250515-001",
  "scenarioId": "SN010",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "17%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1000,
      "totalValues": 0,
      "valueSalesExcludingST": 100,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 17,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Telecommunication services",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN011: Sale of Steel through Toll Manufacturing (Billets, Ingots, Long Bars)

Third party processes raw steel on behalf of a principal; processor invoices conversion charges.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-26",
  "sellerNTNCNIC": "4130276175937",
  "sellerBusinessName": "Company 8",
  "sellerAddress": "Karachi",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "3710505701479",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "dataSource": "",
  "scenarioId": "SN011",
  "items": [
    {
      "hsCode": "7214.9990",
      "productDescription": "",
      "rate": "18%",
      "uoM": "MT",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": "205000",
      "salesTaxApplicable": "36900",
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Toll Manufacturing",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN012: Sale Of Petroleum Products

Petrol, diesel, lubricants; distinct rates, possible FED and multi-layer tax.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-15",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250515-001",
  "scenarioId": "SN012",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "1.43%",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 132,
      "valueSalesExcludingST": 100,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 1.43,
      "salesTaxWithheldAtSource": 2,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "1450(I)/2021",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Petroleum Products",
      "sroItemSerialNo": "4"
    }
  ]
}
```

---

## SN013: Sale Of Electricity to Retailers

Wholesale electricity sale to retailers; tax treatment differs from retail-to-consumer sale.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-15",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250515-001",
  "scenarioId": "SN013",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "5%",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 212,
      "valueSalesExcludingST": 1000,
      "fixedNotifiedValueOrRetailPrice": 0.00,
      "salesTaxApplicable": 50,
      "salesTaxWithheldAtSource": 11,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "1450(I)/2021",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Electricity Supply to Retailers",
      "sroItemSerialNo": "4"
    }
  ]
}
```

---

## SN014: Sale of Gas to CNG Stations

Natural gas sold to CNG filling stations; distinct tax/compliance rules.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-15",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250515-001",
  "scenarioId": "SN014",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "salesTaxApplicable": 180,
      "salesTaxWithheldAtSource": 0,
      "fixedNotifiedValueOrRetailPrice": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Gas to CNG stations",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN015: Sale of Mobile Phones

Standard sales tax plus possible additional duties on high-value handsets; uses Ninth Schedule.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-15",
  "sellerBusinessName": "Company 8",
  "sellerNTNCNIC": "8885801",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250515-001",
  "scenarioId": "SN015",
  "buyerRegistrationType": "Unregistered",
  "additional1": "",
  "additional2": "",
  "additional3": "",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 0,
      "valueSalesExcludingST": 1234,
      "salesTaxApplicable": 222.12,
      "salesTaxWithheldAtSource": 0,
      "fixedNotifiedValueOrRetailPrice": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "NINTH SCHEDULE",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Mobile Phones",
      "sroItemSerialNo": "1(A)"
    }
  ]
}
```

---

## SN016: Processing / Conversion of Goods

Value-added services (dyeing, packaging, machining) — service tax, not goods tax.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-16",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000078",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "scenarioId": "SN016",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "5%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": 100,
      "salesTaxApplicable": 5,
      "salesTaxWithheldAtSource": 0,
      "fixedNotifiedValueOrRetailPrice": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Processing/Conversion of Goods",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN017: Sale of Goods Where FED Is Charged in ST Mode

FED collected via the sales tax system rather than separately.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-10",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "7000009",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "scenarioId": "SN017",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "2710.1240",
      "productDescription": "White Spirit / Mineral Turpentine Oil",
      "rate": "18% and Rs. 80 per Liter",
      "uoM": "Liter",
      "quantity": 1,
      "valueSalesExcludingST": 100,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 118,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "fedPayable": 0,
      "discount": 0,
      "totalValues": 0,
      "saleType": "Goods (FED in ST Mode)",
      "sroScheduleNo": "",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN018: Sale Of Services Where FED Is Charged in ST Mode

Services (advertisement, franchise, insurance) liable to FED but invoiced under sales tax framework.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-06-14",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000056",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250421-001",
  "scenarioId": "SN018",
  "buyerRegistrationType": "Unregistered",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "8%",
      "uoM": "Numbers, pieces, units",
      "quantity": 20,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "salesTaxApplicable": 80,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Services (FED in ST Mode)",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN019: Sale of Services (as per ICT Ordinance)

IT/consultancy/software development services taxed under ICT Ordinance.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250421-001",
  "buyerRegistrationType": "Unregistered",
  "scenarioId": "SN019",
  "items": [
    {
      "hsCode": "0101.2900",
      "productDescription": "TEST",
      "rate": "5%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": 100,
      "salesTaxApplicable": 5,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "ICTO TABLE I",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Services",
      "sroItemSerialNo": "1(ii)(ii)(a)"
    }
  ]
}
```

---

## SN020: Sale of Electric Vehicles

Reduced sales tax/exemption for EVs; must declare category distinctly (not hybrid/combustion).

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Unregistered",
  "scenarioId": "SN020",
  "invoiceRefNo": "SI-20250421-001",
  "items": [
    {
      "hsCode": "0101.2900",
      "productDescription": "TEST",
      "rate": "1%",
      "uoM": "Numbers, pieces, units",
      "quantity": 122,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 10,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "6th Schd Table III",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Electric Vehicle",
      "sroItemSerialNo": "20"
    }
  ]
}
```

---

## SN021: Sale of Cement / Concrete Block

Taxed at standard rate; subject to input-output ratio tracking (construction regulation).

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "SI-20250421-001",
  "buyerRegistrationType": "Unregistered",
  "scenarioId": "SN021",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "Rs.3",
      "uoM": "Numbers, pieces, units",
      "quantity": 12,
      "totalValues": 0,
      "valueSalesExcludingST": 123,
      "salesTaxApplicable": 36,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Cement /Concrete Block",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN022: Sale of Potassium Chlorate

Sensitive chemical (matchstick manufacturing); fixed tax per kilogram + percentage.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Unregistered",
  "scenarioId": "SN022",
  "invoiceRefNo": "SI-20250421-001",
  "items": [
    {
      "hsCode": "3104.2000",
      "productDescription": "TEST",
      "rate": "18% along with rupees 60 per kilogram",
      "uoM": "KG",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": 100,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 78,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "EIGHTH SCHEDULE Table 1",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Potassium Chlorate",
      "sroItemSerialNo": "56"
    }
  ]
}
```

---

## SN023: Sale of CNG

Regulated pricing; may include FED + sales tax; high-frequency automated dispensing invoices.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Unregistered",
  "scenarioId": "SN023",
  "invoiceRefNo": "SI-20250421-001",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "Rs.200",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 0,
      "valueSalesExcludingST": 234,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 24600,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "581(1)/2024",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "CNG Sales",
      "sroItemSerialNo": "Region-I"
    }
  ]
}
```

---

## SN024: Sale Of Goods Listed in SRO 297(1)/2023

Reduced/conditional/fixed-rate goods (solar equipment, medical devices, energy-efficient appliances).

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-04-21",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Unregistered",
  "scenarioId": "SN024",
  "invoiceRefNo": "SI-20250421-001",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "25%",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 250,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "297(I)/2023-Table-I",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Goods as per SRO.297(|)/2023",
      "sroItemSerialNo": "12"
    }
  ]
}
```

---

## SN025: Drugs Sold at Fixed ST Rate Under Serial 81 Of Eighth Schedule Table 1

Pharmaceutical products at fixed rate to keep medicines affordable.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-16",
  "sellerNTNCNIC": "8885801",
  "sellerBusinessName": "Company 8",
  "sellerAddress": "Karachi",
  "sellerProvince": "Sindh",
  "buyerNTNCNIC": "1000000000078",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Unregistered",
  "invoiceRefNo": "",
  "scenarioId": "SN025",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "0%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": 100,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": "",
      "furtherTax": 0,
      "sroScheduleNo": "EIGHTH SCHEDULE Table 1",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Non-Adjustable Supplies",
      "sroItemSerialNo": "81"
    }
  ]
}
```

---

## SN026: Sale Of Goods at Standard Rate to End Consumers by Retailers

Retail POS sale of standard-rate goods directly to consumers.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-16",
  "sellerNTNCNIC": "7000008",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000078",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Registered",
  "scenarioId": "SN026",
  "invoiceRefNo": "SI-20250421-001",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 123,
      "totalValues": 0,
      "valueSalesExcludingST": 1000,
      "fixedNotifiedValueOrRetailPrice": 0,
      "salesTaxApplicable": 180,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Goods at standard rate (default)",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN027: Sale Of 3rd Schedule Goods to End Consumers by Retailers

3rd Schedule goods (e.g. branded FMCGs); tax based on MRP, not discounted transaction value.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-10",
  "sellerNTNCNIC": "7000008",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "7000006",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "buyerRegistrationType": "Registered",
  "invoiceRefNo": "",
  "scenarioId": "SN027",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "test",
      "rate": "18%",
      "uoM": "Numbers, pieces, units",
      "quantity": 1,
      "totalValues": 0,
      "valueSalesExcludingST": 0,
      "fixedNotifiedValueOrRetailPrice": 100,
      "salesTaxApplicable": 18,
      "salesTaxWithheldAtSource": 0,
      "extraTax": 0,
      "furtherTax": 0,
      "sroScheduleNo": "",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "3rd Schedule Goods",
      "sroItemSerialNo": ""
    }
  ]
}
```

---

## SN028: Sale of Goods at Reduced Rate to End Consumers by Retailers

Essential goods (baby milk, books) at reduced rate when sold to end consumers by retailers.

```json
{
  "invoiceType": "Sale Invoice",
  "invoiceDate": "2025-05-16",
  "sellerNTNCNIC": "7000008",
  "sellerBusinessName": "Company 8",
  "sellerProvince": "Sindh",
  "sellerAddress": "Karachi",
  "buyerNTNCNIC": "1000000000000",
  "buyerBusinessName": "FERTILIZER MANUFAC IRS NEW",
  "buyerProvince": "Sindh",
  "buyerAddress": "Karachi",
  "invoiceRefNo": "",
  "buyerRegistrationType": "Registered",
  "scenarioId": "SN028",
  "items": [
    {
      "hsCode": "0101.2100",
      "productDescription": "TEST",
      "rate": "1%",
      "uoM": "Numbers, pieces, units",
      "quantity": 0,
      "totalValues": 0,
      "valueSalesExcludingST": 0,
      "fixedNotifiedValueOrRetailPrice": 100,
      "salesTaxApplicable": 0,
      "salesTaxWithheldAtSource": 0,
      "extraTax": "",
      "furtherTax": 0,
      "sroScheduleNo": "EIGHTH SCHEDULE Table 1",
      "fedPayable": 0,
      "discount": 0,
      "saleType": "Goods at Reduced Rate",
      "sroItemSerialNo": "70"
    }
  ]
}
```

---

## Implementation Notes

- **Common required fields (invoice level):** `invoiceType`, `invoiceDate`, `sellerBusinessName`, `sellerNTNCNIC`, `sellerProvince`, `sellerAddress`, `buyerNTNCNIC`, `buyerBusinessName`, `buyerProvince`, `buyerAddress`, `invoiceRefNo`, `scenarioId`, `buyerRegistrationType` (mostly), `items[]`.
- **Common item fields:** `hsCode`, `productDescription`, `rate`, `uoM`, `quantity`, `totalValues`, `valueSalesExcludingST`, `fixedNotifiedValueOrRetailPrice`, `salesTaxApplicable`, `salesTaxWithheldAtSource`, `extraTax`, `furtherTax`, `sroScheduleNo`, `fedPayable`, `discount`, `saleType`, `sroItemSerialNo`.
- Scenarios differ mainly by: `rate` value/format (%, fixed Rs., or combined), `saleType` label, `sroScheduleNo` / `sroItemSerialNo`, and buyer registration constraints.
- SN009 (Cotton Ginners) requires `buyerRegistrationType: "Registered"` only.
- SN011 (Toll Manufacturing) omits `buyerRegistrationType` in the sample.
- SN015 (Mobile Phones) adds `additional1/2/3` fields.
- Some numeric fields appear as strings in source samples (e.g. `"205000.00"`, `"36900"`) — verify expected type against the live API schema before submission.
- Leave `sroScheduleNo` / `sroItemSerialNo` empty (`""`) when not applicable.
