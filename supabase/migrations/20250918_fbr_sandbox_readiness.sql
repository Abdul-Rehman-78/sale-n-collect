-- FBR Sandbox Readiness schema migration
-- Document FBR fields
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "scenarioId" text NOT NULL DEFAULT '';
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "invoiceRefNo" text NOT NULL DEFAULT '';
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "fbrInvoiceNumber" text;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "fbrEnvironment" text NOT NULL DEFAULT 'sandbox';

-- DocumentLine FBR fields
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "saleType" text NOT NULL DEFAULT 'Goods at Standard Rate (default)';
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "sroScheduleNo" text NOT NULL DEFAULT '';
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "sroItemSerialNo" text NOT NULL DEFAULT '';
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "furtherTax" double precision NOT NULL DEFAULT 0;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "extraTax" double precision NOT NULL DEFAULT 0;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "fedPayable" double precision NOT NULL DEFAULT 0;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "salesTaxWithheldAtSource" double precision NOT NULL DEFAULT 0;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "fixedNotifiedValueOrRetailPrice" double precision NOT NULL DEFAULT 0;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "discount" double precision NOT NULL DEFAULT 0;
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "rateId" text NOT NULL DEFAULT '';
ALTER TABLE "DocumentLine" ADD COLUMN IF NOT EXISTS "rateDesc" text NOT NULL DEFAULT '';

-- Party FBR fields
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "registrationType" text NOT NULL DEFAULT 'Registered';
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "cnic" text NOT NULL DEFAULT '';
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "province" text NOT NULL DEFAULT '';

-- Company FBR fields
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "province" text NOT NULL DEFAULT '';

-- FBR Config
CREATE TABLE IF NOT EXISTS "FbrConfig" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "environment" text NOT NULL DEFAULT 'sandbox',
  "useSimulator" boolean NOT NULL DEFAULT true,
  "sandboxToken" text NOT NULL DEFAULT '',
  "productionToken" text NOT NULL DEFAULT '',
  "businessActivity" text NOT NULL DEFAULT 'Manufacturer',
  "businessSector" text NOT NULL DEFAULT 'All Other Sectors',
  "assignedScenarios" text NOT NULL DEFAULT 'SN001,SN002,SN005,SN006,SN007,SN015,SN016,SN017,SN021,SN022,SN024',
  "statlCheckEnabled" boolean NOT NULL DEFAULT true,
  "refDataSyncedAt" text,
  "updatedAt" text NOT NULL DEFAULT ''
);

-- FBR Reference cache tables
CREATE TABLE IF NOT EXISTS "FbrRefProvince" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "code" text NOT NULL DEFAULT '',
  "name" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "FbrRefUom" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "code" text NOT NULL DEFAULT '',
  "name" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "FbrRefHsCode" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "hsCode" text NOT NULL DEFAULT '',
  "description" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "FbrRefTransType" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "transTypeId" text NOT NULL DEFAULT '',
  "name" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "FbrRefSroSchedule" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "sroId" text NOT NULL DEFAULT '',
  "scheduleNo" text NOT NULL DEFAULT '',
  "rateId" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "FbrRefSroItem" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "sroId" text NOT NULL DEFAULT '',
  "itemSerialNo" text NOT NULL DEFAULT '',
  "description" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "FbrRefSaleTypeRate" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL DEFAULT 'demo',
  "saleType" text NOT NULL DEFAULT '',
  "rateId" text NOT NULL DEFAULT '',
  "rateDesc" text NOT NULL DEFAULT '',
  "transTypeId" text NOT NULL DEFAULT '',
  "originationSupplier" text NOT NULL DEFAULT '',
  "effectiveDate" text NOT NULL DEFAULT '',
  "fetchedAt" text NOT NULL DEFAULT ''
);
