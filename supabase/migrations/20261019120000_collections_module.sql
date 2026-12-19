-- Receivables & Collections module

CREATE TABLE IF NOT EXISTS public."Receivable" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "referenceNo" text NOT NULL,
  "partyType" text NOT NULL DEFAULT 'company',
  "partyId" text,
  "partyName" text NOT NULL,
  "contactName" text NOT NULL DEFAULT '',
  "contactEmail" text NOT NULL DEFAULT '',
  "contactPhone" text NOT NULL DEFAULT '',
  "description" text NOT NULL DEFAULT '',
  "projectRef" text NOT NULL DEFAULT '',
  "workDate" date,
  "dueDate" date,
  "currency" text NOT NULL DEFAULT 'PKR',
  "amountTotal" numeric NOT NULL DEFAULT 0,
  "amountPaid" numeric NOT NULL DEFAULT 0,
  "taxRate" numeric NOT NULL DEFAULT 0,
  "taxAmount" numeric NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'pending',
  "boardPosition" integer NOT NULL DEFAULT 0,
  "assignedTo" text,
  "createdBy" text,
  "source" text NOT NULL DEFAULT 'manual',
  "importBatchId" text,
  "notes" text NOT NULL DEFAULT '',
  "tags" text NOT NULL DEFAULT '',
  "deletedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "Receivable_reference"
  ON public."Receivable" ("tenantId", "referenceNo");
CREATE INDEX IF NOT EXISTS "Receivable_status" ON public."Receivable" ("tenantId", "status");
CREATE INDEX IF NOT EXISTS "Receivable_dueDate" ON public."Receivable" ("tenantId", "dueDate");
CREATE INDEX IF NOT EXISTS "Receivable_party" ON public."Receivable" ("tenantId", "partyId");
CREATE INDEX IF NOT EXISTS "Receivable_batch" ON public."Receivable" ("tenantId", "importBatchId");

CREATE TABLE IF NOT EXISTS public."CollectionInvoice" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "invoiceNo" text NOT NULL,
  "receivableId" text,
  "templateId" text NOT NULL DEFAULT 'standard',
  "type" text NOT NULL DEFAULT 'standard',
  "partyName" text NOT NULL DEFAULT '',
  "issueDate" date NOT NULL DEFAULT CURRENT_DATE,
  "dueDate" date,
  "currency" text NOT NULL DEFAULT 'PKR',
  "subtotal" numeric NOT NULL DEFAULT 0,
  "tax" numeric NOT NULL DEFAULT 0,
  "total" numeric NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'final',
  "version" integer NOT NULL DEFAULT 1,
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "CollectionInvoice_no"
  ON public."CollectionInvoice" ("tenantId", "invoiceNo");
CREATE INDEX IF NOT EXISTS "CollectionInvoice_receivable"
  ON public."CollectionInvoice" ("tenantId", "receivableId");

CREATE TABLE IF NOT EXISTS public."CollectionInvoiceLine" (
  "id" text PRIMARY KEY,
  "invoiceId" text NOT NULL,
  "receivableId" text,
  "description" text NOT NULL DEFAULT '',
  "qty" numeric NOT NULL DEFAULT 1,
  "rate" numeric NOT NULL DEFAULT 0,
  "amount" numeric NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "CollectionInvoiceLine_invoice"
  ON public."CollectionInvoiceLine" ("invoiceId");

CREATE TABLE IF NOT EXISTS public."CollectionTemplate" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "name" text NOT NULL,
  "type" text NOT NULL DEFAULT 'standard',
  "layoutConfig" text NOT NULL DEFAULT '{}',
  "isDefault" boolean NOT NULL DEFAULT false,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "CollectionTemplate_tenant"
  ON public."CollectionTemplate" ("tenantId");

CREATE TABLE IF NOT EXISTS public."CollectionDispatchLog" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "invoiceId" text,
  "receivableId" text NOT NULL,
  "channel" text NOT NULL,
  "recipient" text NOT NULL DEFAULT '',
  "messageSnapshot" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'queued',
  "providerResponse" text NOT NULL DEFAULT '',
  "error" text NOT NULL DEFAULT '',
  "sentBy" text,
  "sentAt" timestamptz NOT NULL DEFAULT now(),
  "retryOf" text
);

CREATE INDEX IF NOT EXISTS "CollectionDispatchLog_receivable"
  ON public."CollectionDispatchLog" ("tenantId", "receivableId");
CREATE INDEX IF NOT EXISTS "CollectionDispatchLog_invoice"
  ON public."CollectionDispatchLog" ("tenantId", "invoiceId");

CREATE TABLE IF NOT EXISTS public."ReceivablePayment" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "receivableId" text NOT NULL,
  "amount" numeric NOT NULL DEFAULT 0,
  "paidOn" date NOT NULL DEFAULT CURRENT_DATE,
  "method" text NOT NULL DEFAULT 'bank_transfer',
  "reference" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "confirmedBy" text,
  "confirmedAt" timestamptz NOT NULL DEFAULT now(),
  "approvalStatus" text NOT NULL DEFAULT 'approved'
);

CREATE INDEX IF NOT EXISTS "ReceivablePayment_receivable"
  ON public."ReceivablePayment" ("tenantId", "receivableId");

CREATE TABLE IF NOT EXISTS public."ReceivableStatusHistory" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "receivableId" text NOT NULL,
  "fromStatus" text NOT NULL DEFAULT '',
  "toStatus" text NOT NULL,
  "changedBy" text,
  "changedByName" text NOT NULL DEFAULT '',
  "changedAt" timestamptz NOT NULL DEFAULT now(),
  "reason" text NOT NULL DEFAULT '',
  "via" text NOT NULL DEFAULT 'api'
);

CREATE INDEX IF NOT EXISTS "ReceivableStatusHistory_receivable"
  ON public."ReceivableStatusHistory" ("tenantId", "receivableId");

CREATE TABLE IF NOT EXISTS public."CollectionImportBatch" (
  "id" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "fileName" text NOT NULL DEFAULT '',
  "uploadedBy" text,
  "totalRows" integer NOT NULL DEFAULT 0,
  "validRows" integer NOT NULL DEFAULT 0,
  "errorRows" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'done',
  "errorReport" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "CollectionImportBatch_tenant"
  ON public."CollectionImportBatch" ("tenantId");

-- Rollback:
-- DROP TABLE IF EXISTS public."CollectionImportBatch";
-- DROP TABLE IF EXISTS public."ReceivableStatusHistory";
-- DROP TABLE IF EXISTS public."ReceivablePayment";
-- DROP TABLE IF EXISTS public."CollectionDispatchLog";
-- DROP TABLE IF EXISTS public."CollectionTemplate";
-- DROP TABLE IF EXISTS public."CollectionInvoiceLine";
-- DROP TABLE IF EXISTS public."CollectionInvoice";
-- DROP TABLE IF EXISTS public."Receivable";
