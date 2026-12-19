-- Baseline public ERP schema cloned from production (inbzlxwetcaonjictvdw).

CREATE TABLE IF NOT EXISTS public."Account" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "code" text NOT NULL, "name" text NOT NULL, "type" text NOT NULL, "parentId" text);
CREATE TABLE IF NOT EXISTS public."AppSetting" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "key" text NOT NULL, "value" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."AppUser" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "email" text NOT NULL, "role" text NOT NULL, "active" boolean DEFAULT true NOT NULL);
CREATE TABLE IF NOT EXISTS public."Asset" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "categoryId" text NOT NULL, "date" text NOT NULL, "cost" double precision NOT NULL, "method" text DEFAULT 'straight-line'::text NOT NULL, "status" text DEFAULT 'active'::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."AssetCategory" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "lifeYears" integer DEFAULT 5 NOT NULL);
CREATE TABLE IF NOT EXISTS public."AssetDisposal" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "assetId" text NOT NULL, "date" text NOT NULL, "proceeds" double precision NOT NULL);
CREATE TABLE IF NOT EXISTS public."AuditEvent" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "entity" text NOT NULL, "entityId" text NOT NULL, "action" text NOT NULL, "payload" text DEFAULT '{}'::text NOT NULL, "createdAt" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Bank" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "accountNo" text NOT NULL, "accountId" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Bom" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "itemId" text NOT NULL, "name" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."BomLine" ("id" text NOT NULL, "bomId" text NOT NULL, "itemId" text NOT NULL, "qty" double precision NOT NULL);
CREATE TABLE IF NOT EXISTS public."CashTxn" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "kind" text NOT NULL, "method" text NOT NULL, "date" text NOT NULL, "partyId" text, "bankId" text, "amount" double precision NOT NULL, "reference" text DEFAULT ''::text NOT NULL, "notes" text DEFAULT ''::text NOT NULL, "documentId" text);
CREATE TABLE IF NOT EXISTS public."ChargeTemplate" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "rate" double precision NOT NULL);
CREATE TABLE IF NOT EXISTS public."Company" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "ntn" text NOT NULL, "strn" text NOT NULL, "address" text NOT NULL, "phone" text NOT NULL, "email" text NOT NULL, "posId" text DEFAULT 'POS-001'::text NOT NULL, "province" text DEFAULT ''::text NOT NULL, "active" boolean DEFAULT true NOT NULL);
CREATE TABLE IF NOT EXISTS public."DepreciationRun" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "period" text NOT NULL, "date" text NOT NULL, "amount" double precision NOT NULL);
CREATE TABLE IF NOT EXISTS public."Document" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "type" text NOT NULL, "number" text NOT NULL, "date" text NOT NULL, "partyId" text, "locationId" text, "posCounterId" text, "jobId" text, "fyId" text, "status" text DEFAULT 'draft'::text NOT NULL, "fbrStatus" text DEFAULT 'draft'::text NOT NULL, "fbrIrn" text, "fbrQrPayload" text, "taxInclusive" boolean DEFAULT true NOT NULL, "notes" text DEFAULT ''::text NOT NULL, "subtotal" double precision DEFAULT 0 NOT NULL, "taxAmount" double precision DEFAULT 0 NOT NULL, "discount" double precision DEFAULT 0 NOT NULL, "grandTotal" double precision DEFAULT 0 NOT NULL, "sourceId" text, "cancelled" boolean DEFAULT false NOT NULL, "createdAt" text NOT NULL, "updatedAt" text NOT NULL, "poNo" text DEFAULT ''::text NOT NULL, "deliveryChallanNo" text DEFAULT ''::text NOT NULL, "scenarioId" text DEFAULT ''::text NOT NULL, "invoiceRefNo" text DEFAULT ''::text NOT NULL, "fbrInvoiceNumber" text, "fbrEnvironment" text DEFAULT 'sandbox'::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."DocumentLine" ("id" text NOT NULL, "documentId" text NOT NULL, "itemId" text NOT NULL, "description" text DEFAULT ''::text NOT NULL, "qty" double precision NOT NULL, "rate" double precision NOT NULL, "taxRate" double precision DEFAULT 18 NOT NULL, "hsCode" text DEFAULT ''::text NOT NULL, "amount" double precision NOT NULL, "itemCode" text DEFAULT ''::text NOT NULL, "uomCode" text DEFAULT 'pcs'::text NOT NULL, "saleType" text DEFAULT 'Goods at Standard Rate (default)'::text NOT NULL, "sroScheduleNo" text DEFAULT ''::text NOT NULL, "sroItemSerialNo" text DEFAULT ''::text NOT NULL, "furtherTax" double precision DEFAULT 0 NOT NULL, "extraTax" double precision DEFAULT 0 NOT NULL, "fedPayable" double precision DEFAULT 0 NOT NULL, "salesTaxWithheldAtSource" double precision DEFAULT 0 NOT NULL, "fixedNotifiedValueOrRetailPrice" double precision DEFAULT 0 NOT NULL, "discount" double precision DEFAULT 0 NOT NULL, "rateId" text DEFAULT ''::text NOT NULL, "rateDesc" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Employee" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "cnic" text DEFAULT ''::text NOT NULL, "phone" text DEFAULT ''::text NOT NULL, "role" text DEFAULT 'Staff'::text NOT NULL, "salary" double precision DEFAULT 0 NOT NULL, "joining" text DEFAULT ''::text NOT NULL, "salaryPayDay" integer DEFAULT 1);
CREATE TABLE IF NOT EXISTS public."FbrConfig" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "environment" text DEFAULT 'sandbox'::text NOT NULL, "useSimulator" boolean DEFAULT true NOT NULL, "sandboxToken" text DEFAULT ''::text NOT NULL, "productionToken" text DEFAULT ''::text NOT NULL, "businessActivity" text DEFAULT 'Manufacturer'::text NOT NULL, "businessSector" text DEFAULT 'All Other Sectors'::text NOT NULL, "assignedScenarios" text DEFAULT 'SN001,SN002,SN005,SN006,SN007,SN015,SN016,SN017,SN021,SN022,SN024'::text NOT NULL, "statlCheckEnabled" boolean DEFAULT true NOT NULL, "refDataSyncedAt" text, "updatedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefHsCode" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "hsCode" text DEFAULT ''::text NOT NULL, "description" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefProvince" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "code" text DEFAULT ''::text NOT NULL, "name" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefSaleTypeRate" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "saleType" text DEFAULT ''::text NOT NULL, "rateId" text DEFAULT ''::text NOT NULL, "rateDesc" text DEFAULT ''::text NOT NULL, "transTypeId" text DEFAULT ''::text NOT NULL, "originationSupplier" text DEFAULT ''::text NOT NULL, "effectiveDate" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefSroItem" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "sroId" text DEFAULT ''::text NOT NULL, "itemSerialNo" text DEFAULT ''::text NOT NULL, "description" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefSroSchedule" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "sroId" text DEFAULT ''::text NOT NULL, "scheduleNo" text DEFAULT ''::text NOT NULL, "rateId" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefTransType" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "transTypeId" text DEFAULT ''::text NOT NULL, "name" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrRefUom" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "code" text DEFAULT ''::text NOT NULL, "name" text DEFAULT ''::text NOT NULL, "fetchedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FbrSubmissionLog" ("id" text NOT NULL, "invoiceId" text NOT NULL, "requestPayload" text NOT NULL, "responsePayload" text NOT NULL, "httpStatus" integer NOT NULL, "attemptNumber" integer NOT NULL, "submittedAt" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FinalSettlement" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "employeeId" text NOT NULL, "date" text NOT NULL, "amount" double precision NOT NULL, "notes" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."FinancialYear" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "startDate" text NOT NULL, "endDate" text NOT NULL, "isCurrent" boolean DEFAULT false NOT NULL);
CREATE TABLE IF NOT EXISTS public."Item" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "sku" text NOT NULL, "barcode" text DEFAULT ''::text NOT NULL, "name" text NOT NULL, "hsCode" text DEFAULT ''::text NOT NULL, "uomId" text NOT NULL, "taxRate" double precision DEFAULT 18 NOT NULL, "saleRate" double precision NOT NULL, "purchaseRate" double precision NOT NULL, "reorderLevel" double precision DEFAULT 10 NOT NULL, "locationId" text);
CREATE TABLE IF NOT EXISTS public."Job" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "status" text DEFAULT 'open'::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."JournalEntry" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "date" text NOT NULL, "number" text NOT NULL, "memo" text DEFAULT ''::text NOT NULL, "source" text DEFAULT 'manual'::text NOT NULL, "posted" boolean DEFAULT true NOT NULL);
CREATE TABLE IF NOT EXISTS public."JournalLine" ("id" text NOT NULL, "entryId" text NOT NULL, "accountId" text NOT NULL, "debit" double precision DEFAULT 0 NOT NULL, "credit" double precision DEFAULT 0 NOT NULL, "memo" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Location" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "isDefault" boolean DEFAULT false NOT NULL);
CREATE TABLE IF NOT EXISTS public."MovementType" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "direction" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Party" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "kind" text NOT NULL, "name" text NOT NULL, "ntn" text DEFAULT ''::text NOT NULL, "strn" text DEFAULT ''::text NOT NULL, "phone" text DEFAULT ''::text NOT NULL, "address" text DEFAULT ''::text NOT NULL, "regionId" text, "registrationType" text DEFAULT 'Registered'::text NOT NULL, "cnic" text DEFAULT ''::text NOT NULL, "province" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."PayrollLine" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "payrollRunId" text NOT NULL, "employeeId" text NOT NULL, "baseSalary" double precision DEFAULT 0 NOT NULL, "advanceDeduction" double precision DEFAULT 0 NOT NULL, "overtimeAmount" double precision DEFAULT 0 NOT NULL, "loanDeduction" double precision DEFAULT 0 NOT NULL, "netPay" double precision DEFAULT 0 NOT NULL, "paidDate" text DEFAULT ''::text, "status" text DEFAULT 'pending'::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."PayrollRun" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "period" text NOT NULL, "date" text NOT NULL, "status" text DEFAULT 'draft'::text NOT NULL, "total" double precision DEFAULT 0 NOT NULL);
CREATE TABLE IF NOT EXISTS public."PosCounter" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "code" text NOT NULL, "name" text NOT NULL, "fbrPosId" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."PrintFormat" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL, "body" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."PurchaseDocumentImport" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "documentType" text NOT NULL, "fileName" text NOT NULL, "fileSize" integer NOT NULL, "mimeType" text DEFAULT 'application/pdf'::text NOT NULL, "storagePath" text NOT NULL, "fileData" text DEFAULT ''::text NOT NULL, "extractedData" jsonb, "extractionStatus" text DEFAULT 'pending'::text NOT NULL, "extractionError" text DEFAULT ''::text NOT NULL, "documentId" text, "createdAt" text DEFAULT ''::text NOT NULL, "updatedAt" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Region" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "name" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."StaffAdvance" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "employeeId" text NOT NULL, "date" text NOT NULL, "amount" double precision NOT NULL, "notes" text DEFAULT ''::text NOT NULL, "status" text DEFAULT 'pending'::text, "deductedInPeriod" text DEFAULT ''::text);
CREATE TABLE IF NOT EXISTS public."StaffLoan" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "employeeId" text NOT NULL, "date" text NOT NULL, "amount" double precision NOT NULL, "balance" double precision NOT NULL, "notes" text DEFAULT ''::text NOT NULL);
CREATE TABLE IF NOT EXISTS public."StaffOvertime" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "employeeId" text NOT NULL, "period" text NOT NULL, "date" text NOT NULL, "hours" double precision DEFAULT 0 NOT NULL, "rate" double precision DEFAULT 0 NOT NULL, "amount" double precision DEFAULT 0 NOT NULL, "notes" text DEFAULT ''::text);
CREATE TABLE IF NOT EXISTS public."StockMove" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "itemId" text NOT NULL, "locationId" text NOT NULL, "qty" double precision NOT NULL, "documentId" text, "reason" text NOT NULL, "date" text NOT NULL);
CREATE TABLE IF NOT EXISTS public."Uom" ("id" text NOT NULL, "tenantId" text DEFAULT 'demo'::text NOT NULL, "code" text NOT NULL, "name" text NOT NULL);

ALTER TABLE ONLY public."Account" ADD CONSTRAINT "Account_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."AppSetting" ADD CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."AppUser" ADD CONSTRAINT "AppUser_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Asset" ADD CONSTRAINT "Asset_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."AssetCategory" ADD CONSTRAINT "AssetCategory_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."AssetDisposal" ADD CONSTRAINT "AssetDisposal_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."AuditEvent" ADD CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Bank" ADD CONSTRAINT "Bank_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Bom" ADD CONSTRAINT "Bom_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."BomLine" ADD CONSTRAINT "BomLine_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."CashTxn" ADD CONSTRAINT "CashTxn_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."ChargeTemplate" ADD CONSTRAINT "ChargeTemplate_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Company" ADD CONSTRAINT "Company_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."DepreciationRun" ADD CONSTRAINT "DepreciationRun_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Document" ADD CONSTRAINT "Document_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."DocumentLine" ADD CONSTRAINT "DocumentLine_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Employee" ADD CONSTRAINT "Employee_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrConfig" ADD CONSTRAINT "FbrConfig_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefHsCode" ADD CONSTRAINT "FbrRefHsCode_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefProvince" ADD CONSTRAINT "FbrRefProvince_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefSaleTypeRate" ADD CONSTRAINT "FbrRefSaleTypeRate_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefSroItem" ADD CONSTRAINT "FbrRefSroItem_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefSroSchedule" ADD CONSTRAINT "FbrRefSroSchedule_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefTransType" ADD CONSTRAINT "FbrRefTransType_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrRefUom" ADD CONSTRAINT "FbrRefUom_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FbrSubmissionLog" ADD CONSTRAINT "FbrSubmissionLog_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FinalSettlement" ADD CONSTRAINT "FinalSettlement_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."FinancialYear" ADD CONSTRAINT "FinancialYear_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Item" ADD CONSTRAINT "Item_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Job" ADD CONSTRAINT "Job_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."JournalEntry" ADD CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."JournalLine" ADD CONSTRAINT "JournalLine_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Location" ADD CONSTRAINT "Location_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."MovementType" ADD CONSTRAINT "MovementType_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Party" ADD CONSTRAINT "Party_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."PayrollLine" ADD CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."PayrollRun" ADD CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."PosCounter" ADD CONSTRAINT "PosCounter_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."PrintFormat" ADD CONSTRAINT "PrintFormat_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."PurchaseDocumentImport" ADD CONSTRAINT "PurchaseDocumentImport_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Region" ADD CONSTRAINT "Region_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."StaffAdvance" ADD CONSTRAINT "StaffAdvance_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."StaffLoan" ADD CONSTRAINT "StaffLoan_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."StaffOvertime" ADD CONSTRAINT "StaffOvertime_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."StockMove" ADD CONSTRAINT "StockMove_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY public."Uom" ADD CONSTRAINT "Uom_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY public."BomLine" ADD CONSTRAINT "BomLine_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES public."Bom" ("id");
ALTER TABLE ONLY public."DocumentLine" ADD CONSTRAINT "DocumentLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES public."Document" ("id");
ALTER TABLE ONLY public."FbrSubmissionLog" ADD CONSTRAINT "FbrSubmissionLog_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES public."Document" ("id");
ALTER TABLE ONLY public."JournalLine" ADD CONSTRAINT "JournalLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES public."JournalEntry" ("id");

CREATE INDEX IF NOT EXISTS "FbrRefProvince_tenant_idx" ON public."FbrRefProvince" USING btree ("tenantId");
CREATE INDEX IF NOT EXISTS "FbrRefUom_tenant_idx" ON public."FbrRefUom" USING btree ("tenantId");
CREATE INDEX IF NOT EXISTS "FbrRefHsCode_tenant_hsCode_idx" ON public."FbrRefHsCode" USING btree ("tenantId", "hsCode");
CREATE INDEX IF NOT EXISTS "FbrRefSaleTypeRate_tenant_saleType_idx" ON public."FbrRefSaleTypeRate" USING btree ("tenantId", "saleType");
CREATE INDEX IF NOT EXISTS "PurchaseDocumentImport_tenantId_idx" ON public."PurchaseDocumentImport" USING btree ("tenantId");
CREATE INDEX IF NOT EXISTS "PurchaseDocumentImport_documentType_idx" ON public."PurchaseDocumentImport" USING btree ("documentType");

ALTER TABLE "PurchaseDocumentImport" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "purchase_document_import_all" ON "PurchaseDocumentImport";
CREATE POLICY "purchase_document_import_all"
  ON "PurchaseDocumentImport"
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
