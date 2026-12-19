export type Company = {
  id: string;
  tenantId: string;
  name: string;
  ntn: string;
  strn: string;
  address: string;
  phone: string;
  email: string;
  posId: string;
  province: string;
  /** Superadmin switch: inactive companies cannot be used to sign in. */
  active: boolean;
};

export type AppUser = {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  sessionVersion: number;
  /** Set for team members created with a temporary password; cleared when they change it. */
  mustChangePassword?: boolean;
  department?: string;
  roleTags?: string[];
};

export type OrgPermissionPolicy = {
  id: string;
  tenantId: string;
  permissionKey: string;
  enabled: boolean;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FiscalizeApproval = {
  id: string;
  tenantId: string;
  documentId: string;
  requestedBy: string;
  assignedTo: string;
  status: "pending" | "approved" | "rejected" | "used" | "cancelled";
  note: string;
  decisionNote: string;
  decidedBy: string | null;
  decidedAt: string | null;
  requestWhatsappSentAt: string | null;
  decisionWhatsappSentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AppNotification = {
  id: string;
  tenantId: string;
  userId: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
  createdAt: string;
};

export type UserPermissionAssignment = {
  id: string;
  tenantId: string;
  userId: string;
  permissionKey: string;
  enabled: boolean;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserInvitation = {
  id: string;
  tenantId: string;
  email: string;
  role: string;
  department?: string;
  roleTags?: string[];
  tokenHash: string;
  status: string;
  expiresAt: string;
  invitedBy: string;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinancialYear = {
  id: string;
  tenantId: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
};

export type Account = {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
};

export type Party = {
  id: string;
  tenantId: string;
  kind: string;
  name: string;
  nameUr?: string;
  /** Contact person to address ("Attention: ..."): the individual, chief executive or managing partner. */
  contactName?: string;
  ntn: string;
  strn: string;
  phone: string;
  address: string;
  regionId: string | null;
  registrationType: string;
  cnic: string;
  province: string;
  email: string;
  /** Extra addresses after the primary `email`; document emails go to all of them. */
  additionalEmails?: string[];
  /** Copy-to (CC) addresses for the client. */
  ccEmails?: string[];
  /** Electricity tariff category (e.g. Residential). Used by utility-bill templates. */
  tariffCategory?: string;
  /** House number / property number printed on electricity and rental bills. */
  houseNo?: string;
  /** Electricity meter number and type as one value, e.g. "201803163405 ,3/P" (used when no bill has been issued yet). */
  meterNo?: string;
  /** Default monthly rent for clients when the Monthly Rental Bill template is enabled. */
  monthlyRent?: number | null;
};

export type DocumentEmailLog = {
  id: string;
  tenantId: string;
  documentType: string;
  documentId: string;
  eventKey: string;
  recipientTo: string;
  recipientCc: string;
  recipientBcc: string;
  fromEmail: string;
  subject: string;
  status: string;
  errorMessage: string;
  attempts: number;
  maxAttempts: number;
  providerMessageId: string;
  sentByUserId: string | null;
  sentByLabel: string;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  nextAttemptAt: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
};

export type Bank = {
  id: string;
  tenantId: string;
  name: string;
  accountNo: string;
  accountId: string;
};

export type Uom = { id: string; tenantId: string; code: string; name: string };

export type Location = {
  id: string;
  tenantId: string;
  name: string;
  isDefault: boolean;
};

export type ItemType = "product" | "service";

export type Item = {
  id: string;
  tenantId: string;
  /** Stocked product or billed service. Older rows without it are products. */
  itemType?: ItemType;
  sku: string;
  /** Sales invoices: show the item number as its own column when this item is used. */
  showItemNumberOnInvoice?: boolean;
  barcode: string;
  name: string;
  nameUr?: string;
  hsCode: string;
  uomId: string;
  taxRate: number;
  saleRate: number;
  purchaseRate: number;
  reorderLevel: number;
  locationId: string | null;
  qtyPricingEnabled?: boolean;
  qtyPricingQty?: number;
  qtyPricingRate?: number;
};

export type PosCounter = {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  fbrPosId: string;
};

export type Employee = {
  id: string;
  tenantId: string;
  name: string;
  cnic: string;
  phone: string;
  role: string;
  salary: number;
  joining: string;
  salaryPayDay: number;
};

export type Region = { id: string; tenantId: string; name: string };
export type Job = { id: string; tenantId: string; name: string; status: string };
export type ChargeTemplate = { id: string; tenantId: string; name: string; rate: number };
export type PrintFormat = { id: string; tenantId: string; name: string; body: string };
export type AppSetting = { id: string; tenantId: string; key: string; value: string };
export type MovementType = { id: string; tenantId: string; name: string; direction: string };
export type AssetCategory = { id: string; tenantId: string; name: string; lifeYears: number };

export type Document = {
  id: string;
  tenantId: string;
  type: string;
  number: string;
  date: string;
  partyId: string | null;
  locationId: string | null;
  posCounterId: string | null;
  jobId: string | null;
  fyId: string | null;
  status: string;
  fbrStatus: string;
  fbrIrn: string | null;
  fbrQrPayload: string | null;
  taxInclusive: boolean;
  notes: string;
  quotationConfig?: string;
  subtotal: number;
  taxAmount: number;
  discount: number;
  grandTotal: number;
  sourceId: string | null;
  poNo: string;
  deliveryChallanNo: string;
  scenarioId: string;
  invoiceRefNo: string;
  fbrInvoiceNumber: string | null;
  fbrEnvironment: string;
  /** Centralized invoice template (PlatformTemplate id). Standard FBR invoice by default. */
  invoiceTemplateId?: string;
  /** Utility-bill header fields. Non-FBR: never part of the fiscal payload. */
  dueDate?: string;
  billingPeriod?: string;
  readingDate?: string;
  arrearsAmount?: number;
  adjustmentAmount?: number;
  incomeTaxAmount?: number;
  extraTaxAmount?: number;
  lateSurchargeAmount?: number;
  totalPayable?: number;
  /** Backup generation bill: outlet number and advance / unit figures printed on the bill. */
  outletNo?: string;
  advanceBroughtForward?: number;
  advanceCarriedForward?: number;
  unitsBroughtForward?: number;
  /** Electricity bill settings frozen when the bill was first posted (JSON text). */
  billConfigSnapshot?: string | null;
  cancelled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DocumentLine = {
  id: string;
  documentId: string;
  itemId: string;
  itemCode: string;
  /** Sales invoices: print the item number column for this line. */
  showItemNumber?: boolean;
  description: string;
  descriptionUr?: string;
  uomCode: string;
  qty: number;
  rate: number;
  taxRate: number;
  hsCode: string;
  amount: number;
  saleType: string;
  sroScheduleNo: string;
  sroItemSerialNo: string;
  furtherTax: number;
  extraTax: number;
  fedPayable: number;
  salesTaxWithheldAtSource: number;
  fixedNotifiedValueOrRetailPrice: number;
  discount: number;
  rateId: string;
  rateDesc: string;
};

/** Utility bill meter reading for one document (document-level readings; no Meter master yet). */
export type DocumentMeterReading = {
  id: string;
  tenantId: string;
  documentId: string;
  meterNo: string;
  meterType: string;
  previousReading: number;
  currentReading: number;
  consumedUnits: number;
  readingDate: string;
  createdAt: string;
};

export type FbrSubmissionLog = {
  id: string;
  invoiceId: string;
  requestPayload: string;
  responsePayload: string;
  httpStatus: number;
  attemptNumber: number;
  submittedAt: string;
};

export type StockMove = {
  id: string;
  tenantId: string;
  itemId: string;
  locationId: string;
  qty: number;
  documentId: string | null;
  reason: string;
  date: string;
};

export type CashTxn = {
  id: string;
  tenantId: string;
  kind: string;
  method: string;
  date: string;
  partyId: string | null;
  bankId: string | null;
  amount: number;
  reference: string;
  notes: string;
  documentId: string | null;
};

export type JournalEntry = {
  id: string;
  tenantId: string;
  date: string;
  number: string;
  memo: string;
  source: string;
  posted: boolean;
};

export type JournalLine = {
  id: string;
  entryId: string;
  accountId: string;
  debit: number;
  credit: number;
  memo: string;
};

export type PayrollRun = {
  id: string;
  tenantId: string;
  period: string;
  date: string;
  status: string;
  total: number;
};

export type PayrollLine = {
  id: string;
  tenantId: string;
  payrollRunId: string;
  employeeId: string;
  baseSalary: number;
  advanceDeduction: number;
  overtimeAmount: number;
  loanDeduction: number;
  netPay: number;
  paidDate: string;
  status: string;
};

export type StaffOvertime = {
  id: string;
  tenantId: string;
  employeeId: string;
  period: string;
  date: string;
  hours: number;
  rate: number;
  amount: number;
  notes: string;
};

export type StaffAdvance = {
  id: string;
  tenantId: string;
  employeeId: string;
  date: string;
  amount: number;
  notes: string;
  status: string;
  deductedInPeriod: string;
};

export type StaffLoan = {
  id: string;
  tenantId: string;
  employeeId: string;
  date: string;
  amount: number;
  balance: number;
  notes: string;
};

export type FinalSettlement = {
  id: string;
  tenantId: string;
  employeeId: string;
  date: string;
  amount: number;
  notes: string;
};

export type Asset = {
  id: string;
  tenantId: string;
  name: string;
  categoryId: string;
  date: string;
  cost: number;
  method: string;
  status: string;
};

export type DepreciationRun = {
  id: string;
  tenantId: string;
  period: string;
  date: string;
  amount: number;
};

export type AssetDisposal = {
  id: string;
  tenantId: string;
  assetId: string;
  date: string;
  proceeds: number;
};

export type Bom = { id: string; tenantId: string; itemId: string; name: string };
export type AuditEvent = {
  id: string;
  tenantId: string;
  entity: string;
  entityId: string;
  action: string;
  payload: string;
  createdAt: string;
};

export type FbrConfig = {
  id: string;
  tenantId: string;
  environment: string;
  useSimulator: boolean;
  sandboxToken: string;
  productionToken: string;
  businessActivity: string;
  businessSector: string;
  assignedScenarios: string;
  statlCheckEnabled: boolean;
  refDataSyncedAt: string | null;
  updatedAt: string;
};

export type FbrRefProvince = { id: string; tenantId: string; code: string; name: string; fetchedAt: string };
export type FbrRefUom = { id: string; tenantId: string; code: string; name: string; fetchedAt: string };
export type FbrRefHsCode = { id: string; tenantId: string; hsCode: string; description: string; fetchedAt: string };
export type FbrRefTransType = { id: string; tenantId: string; transTypeId: string; name: string; fetchedAt: string };
export type FbrRefSroSchedule = {
  id: string;
  tenantId: string;
  sroId: string;
  scheduleNo: string;
  rateId: string;
  fetchedAt: string;
};
export type FbrRefSroItem = {
  id: string;
  tenantId: string;
  sroId: string;
  itemSerialNo: string;
  description: string;
  fetchedAt: string;
};
export type FbrRefSaleTypeRate = {
  id: string;
  tenantId: string;
  saleType: string;
  rateId: string;
  rateDesc: string;
  transTypeId: string;
  originationSupplier: string;
  effectiveDate: string;
  fetchedAt: string;
};

export type PurchaseImportReviewLine = {
  /** Index in the extraction snapshot; retained when review rows are removed. */
  sourceLineIndex?: number;
  itemId: string;
  description: string;
  descriptionUr?: string;
  itemCode: string;
  hsCode: string;
  uomCode: string;
  qty: number;
  rate: number;
  taxRate: number;
};

export type PurchaseImportReviewedData = {
  partyId: string | null;
  locationId: string | null;
  lines: PurchaseImportReviewLine[];
  date: string;
  notes: string;
  discount: number;
  poNo: string;
  deliveryChallanNo: string;
  linkToDocumentId: string | null;
  /** Set when the user explicitly chooses to create a new draft despite a duplicate file. */
  duplicateChoice?: "link" | "create_new" | null;
  updatedAt: string;
};

export type PurchaseDocumentImport = {
  id: string;
  tenantId: string;
  documentType: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storagePath: string;
  fileData: string;
  extractedData: import("@/lib/purchase-import/extraction-result").ExtractionResult | null;
  reviewedData: PurchaseImportReviewedData | null;
  extractionStatus: "pending" | "processing" | "failed" | "needs_review" | "linked";
  extractionError: string;
  documentId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** List/detail views — never send base64 PDF payloads to the client. */
export type PurchaseDocumentImportSummary = Omit<PurchaseDocumentImport, "fileData"> & {
  documentNumber?: string;
  vendorDisplayName?: string;
};

export type ExtractedPurchaseLine = {
  description: string;
  itemCode?: string;
  hsCode?: string;
  uomCode?: string;
  qty: number;
  rate: number;
  taxRate?: number;
  amount?: number;
};

export type ExtractedPurchaseDocument = {
  vendorName?: string;
  vendorNtn?: string;
  vendorStrn?: string;
  vendorAddress?: string;
  documentNumber?: string;
  documentDate?: string;
  dueDate?: string;
  poNumber?: string;
  deliveryChallan?: string;
  notes?: string;
  subtotal?: number;
  taxAmount?: number;
  discount?: number;
  grandTotal?: number;
  lines: ExtractedPurchaseLine[];
  extractionSource?: "gemini" | "firecrawl" | "merged" | "cloudflare_workers_ai";
  firecrawlMarkdown?: string;
};

// —— Receivables & Collections module ——

export type ReceivableStatus =
  | "pending"
  | "invoiced"
  | "sent"
  | "in_process"
  | "paid"
  | "disputed"
  | "written_off";

export type Receivable = {
  id: string;
  tenantId: string;
  referenceNo: string;
  partyType: string;
  partyId: string | null;
  partyName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  description: string;
  projectRef: string;
  workDate: string | null;
  /** Date of the invoice this receivable collects. */
  invoiceDate: string | null;
  /** Optional 7-digit NTN or 13-digit CNIC. Blank when the user left it empty. */
  taxId: string;
  dueDate: string | null;
  currency: string;
  /** Payable total: current charges plus `previousBalance`. */
  amountTotal: number;
  /** Balance carried forward from earlier periods; already included in `amountTotal`. */
  previousBalance?: number;
  /** Per-month breakdown of `previousBalance` (each entry `{ month: "YYYY-MM", amount }`). */
  previousBalanceItems?: Array<{ month: string; amount: number }>;
  amountPaid: number;
  taxRate: number;
  taxAmount: number;
  status: ReceivableStatus;
  boardPosition: number;
  assignedTo: string | null;
  createdBy: string | null;
  source: "manual" | "csv" | "api" | "sales" | "bank_statement" | "bank_statement_debit" | "recurring";
  /** The posted sales document this receivable was created from. Null for receivables made by hand or import. */
  sourceDocumentId: string | null;
  sourceDocumentNo: string;
  importBatchId: string | null;
  notes: string;
  tags: string;
  /** When true, WhatsApp billing skips this receivable. */
  doNotMessage?: boolean;
  /** Legacy. Monthly billing now lives in Recurring Invoicing; new rows are always `once`. */
  cadence?: "once" | "monthly";
  /** Custom Collection Board column key (c_xxxx). Null or missing means the column of its status. */
  boardStage?: string | null;
  /** Recurring plan that produced (or adopted) this receivable. */
  recurringPlanId?: string | null;
  /** The billing run that produced this receivable. */
  recurringRunId?: string | null;
  /** Collection parent group. Null when this receivable is billed on its own. */
  parentId?: string | null;
  /** Legacy quotation table saved on a receivable. New quotations are standalone collection invoices. */
  quotationConfig?: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EmailBillingTemplate = {
  id: string;
  tenantId: string;
  name: string;
  subject: string;
  body: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export type EmailBillingAutomation = Omit<WhatsAppBillingAutomation, never>;

export type EmailBillingMessage = {
  /** Link to the email control-center ledger; older sends may not have one. */
  emailMessageId?: string | null;
  id: string;
  tenantId: string;
  receivableId: string | null;
  email: string;
  cc: string;
  subject: string;
  templateId: string | null;
  automationId: string | null;
  providerMessageId: string;
  status: string;
  error: string;
  cycleKey: string;
  trigger: string;
  triggeredBy: string;
  createdBy: string | null;
  partyName: string;
  invoiceNo: string;
  balanceAmount: number;
  sentAt: string | null;
  createdAt: string;
};

export type WhatsAppBillingTemplate = {
  id: string;
  tenantId: string;
  name: string;
  metaTemplateName: string;
  language: string;
  body: string;
  variableKeys: string;
  paymentInstructions: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WhatsAppBillingAutomation = {
  id: string;
  tenantId: string;
  name: string;
  frequency: string;
  weekday: number | null;
  dayOfMonth: number | null;
  timeOfDay: string;
  timezone: string;
  audience: string;
  receivableIds: string;
  filtersJson: string;
  templateId: string;
  isActive: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WhatsAppBillingMessage = {
  id: string;
  tenantId: string;
  receivableId: string | null;
  phone: string;
  templateId: string | null;
  automationId: string | null;
  providerMessageId: string;
  status: string;
  error: string;
  cycleKey: string;
  trigger: string;
  triggeredBy: string;
  createdBy: string | null;
  partyName: string;
  invoiceNo: string;
  balanceAmount: number;
  /** Set when this message was sent to a parent group's official number. */
  parentId?: string;
  parentName?: string;
  /** `invoice` is the collection invoice PDF. `tax_return` is the member's uploaded file. */
  documentKind?: "invoice" | "tax_return" | string;
  /** For a manual document send (`trigger` = "document"): the ERP document, so a failed send can be retried. */
  documentId?: string;
  pricingBillable?: boolean | null;
  pricingCategory?: string | null;
  pricingModel?: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
};

export type CollectionInvoice = {
  id: string;
  tenantId: string;
  invoiceNo: string;
  receivableId: string | null;
  partyId?: string | null;
  templateId: string;
  type: "standard" | "payment_request" | "statement" | "reminder" | "proforma" | "quotation" | "claim" | "sales_standard" | "sales_electricity" | "sales_rental" | "sales_backup";
  partyName: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  taxId?: string;
  description?: string;
  projectRef?: string;
  quotationConfig?: string;
  showQuotationNote?: boolean;
  quotationNote?: string;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  /** Current charges, before the previous balance. */
  subtotal: number;
  tax: number;
  /** Balance carried forward from earlier periods; already included in `total`. */
  previousBalance?: number;
  /** Per-month breakdown of `previousBalance` (each entry `{ month: "YYYY-MM", amount }`). */
  previousBalanceItems?: Array<{ month: string; amount: number }>;
  total: number;
  status: "draft" | "final" | "void";
  /** Set when this invoice was included in a merged statement. The row is kept. */
  mergedIntoId: string | null;
  version: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CollectionInvoiceLine = {
  id: string;
  invoiceId: string;
  receivableId: string | null;
  description: string;
  qty: number;
  rate: number;
  amount: number;
};

export type CollectionTemplate = {
  id: string;
  tenantId: string;
  name: string;
  type: CollectionInvoice["type"];
  layoutConfig: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CollectionDispatchLog = {
  id: string;
  tenantId: string;
  invoiceId: string | null;
  receivableId: string;
  channel: "whatsapp" | "email";
  recipient: string;
  messageSnapshot: string;
  status: "queued" | "sent" | "delivered" | "failed";
  providerResponse: string;
  error: string;
  sentBy: string | null;
  sentAt: string;
  retryOf: string | null;
};

export type ReceivablePayment = {
  id: string;
  tenantId: string;
  receivableId: string;
  amount: number;
  paidOn: string;
  method: "bank_transfer" | "cash" | "cheque" | "online" | "other";
  reference: string;
  notes: string;
  confirmedBy: string | null;
  confirmedAt: string;
  approvalStatus: "approved" | "pending_approval" | "rejected";
  /** payment = cash received; discount and waiver settle balance without cash. */
  kind: "payment" | "discount" | "waiver";
};

export type ReceivableStatusHistory = {
  id: string;
  tenantId: string;
  receivableId: string;
  fromStatus: string;
  toStatus: string;
  changedBy: string | null;
  changedByName: string;
  changedAt: string;
  reason: string;
  via: "board" | "checkbox" | "api" | "system";
};

export type BankStatementSourceKind = "pdf" | "excel";

export type BankStatementStatus = "processing" | "needs_review" | "applied" | "failed";

export type BankStatement = {
  id: string;
  tenantId: string;
  fileName: string;
  mimeType: string;
  sourceKind: BankStatementSourceKind;
  /** Template that read this statement. Empty when the generic parser was used. */
  templateId: string;
  /** Base64 of the uploaded PDF. Empty for spreadsheets. Never sent to the browser. */
  fileData: string;
  /** Firecrawl Markdown for PDFs. Empty for spreadsheets. */
  markdown: string;
  bankName: string;
  accountLast4: string;
  periodFrom: string | null;
  periodTo: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  totalCredits: number;
  totalDebits: number;
  rowCount: number;
  status: BankStatementStatus;
  /** JSON-encoded `BankStatementReconciliation`. */
  reconciliation: string;
  error: string;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
  appliedAt: string | null;
};

export type BankStatementTransaction = {
  id: string;
  tenantId: string;
  statementId: string;
  rowIndex: number;
  txnDate: string | null;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number | null;
  dedupeKey: string;
  /** Comma-separated issue codes, e.g. `bad_date,duplicate`. */
  flags: string;
  /** Ignored rows are kept for the record but never matched or applied. */
  ignored: boolean;
  matchedReceivableId: string | null;
  /** `suggested` when the system proposed the match, `manual` when a person chose it. */
  matchSource: "" | "suggested" | "manual";
  /** Client name read from the description (or from the matched receivable / customer). */
  clientName: string;
  /** Customer master row the name matched, when there is one. */
  partyId: string | null;
  /** Receivable created for a credit that matched no open receivable. */
  receivableId: string | null;
  paymentId: string | null;
  applyError: string;
  /** Free-text note a person can add at any time, even after the statement is applied. */
  notes: string;
  /** Bills this credit is split across. Not a column: attached when the transactions are loaded. */
  billAllocations?: BankStatementBillAllocation[];
};

export type BankStatementBillAllocation = {
  id: string;
  tenantId: string;
  statementId: string;
  transactionId: string;
  receivableId: string;
  billKind: "electricity" | "rental" | "";
  referenceNo: string;
  amount: number | string;
  paymentId: string | null;
  createdAt: string;
};

export type CollectionParent = {
  id: string;
  tenantId: string;
  name: string;
  entityType: "company" | "organization" | "family";
  whatsappPhone: string;
  centralizedDelivery: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CollectionTaxReturn = {
  id: string;
  tenantId: string;
  receivableId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileData: string;
  createdAt: string;
  updatedAt: string;
};

export type CollectionImportBatch = {
  id: string;
  tenantId: string;
  fileName: string;
  uploadedBy: string | null;
  totalRows: number;
  validRows: number;
  errorRows: number;
  status: string;
  errorReport: string;
  createdAt: string;
};

export type DocumentWithRelations = Document & {
  lines: DocumentLine[];
  fbrLogs?: FbrSubmissionLog[];
  /** Utility-bill meter reading (opened documents only). */
  meterReading?: DocumentMeterReading | null;
};

export type JournalEntryWithLines = JournalEntry & { lines: JournalLine[] };

export type TemplateChannel = "email" | "whatsapp" | "invoice";
export type TemplateModule = "platform" | "sales" | "purchases" | "collections" | "whatsapp_inbox";
export type TemplateGrantPolicy = "platform_only" | "default_granted" | "explicit_grant";

export type PlatformTemplate = {
  id: string;
  channel: TemplateChannel;
  module: TemplateModule;
  category: string;
  name: string;
  description: string;
  grantPolicy: TemplateGrantPolicy;
  companyEditable: boolean;
  metaTemplateName: string | null;
  variables: string[];
  definition: Record<string, unknown>;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TenantTemplateConfig = {
  id: string;
  tenantId: string;
  templateId: string;
  granted: boolean;
  isDefault: boolean;
  overrideDefinition: Record<string, unknown> | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RecurringInvoiceMode = "sale_invoice" | "collection_receivable";
export type RecurringPlanStatus = "active" | "paused" | "cancelled";
export type RecurringPostingBehavior = "draft" | "post";
export type RecurringRunStatus = "generating" | "generated" | "failed" | "skipped";
export type RecurringFbrOutcome = "not_applicable" | "pending_submission" | "fiscalized" | "failed";
export type RecurringChannelOutcome = "not_applicable" | "sent" | "failed" | "skipped";

export type RecurringPlan = {
  id: string;
  tenantId: string;
  partyId: string;
  partyName: string;
  invoiceMode: RecurringInvoiceMode;
  description: string;
  serviceNames: string[];
  subtotal: number;
  taxAmount: number;
  monthlyAmount: number;
  /** One-time balance carried onto the next generated invoice, then reset to 0. */
  previousBalance?: number;
  /** Per-month breakdown of `previousBalance` (each entry `{ month: "YYYY-MM", amount }`), cleared on generation. */
  previousBalanceItems?: Array<{ month: string; amount: number }>;
  /** Invoice template for generated collection invoices; "" uses the company default. */
  templateId?: string;
  startDate: string;
  endDate: string | null;
  billingDay: number;
  isLastDayOfMonth: boolean;
  status: RecurringPlanStatus;
  postingBehavior: RecurringPostingBehavior;
  submitToFbr: boolean;
  sendEmailOnPost: boolean;
  sendWhatsAppOnPost: boolean;
  createdBy: string | null;
  createdByName: string;
  updatedBy: string | null;
  updatedByName: string;
  importBatchId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RecurringPlanService = {
  id: string;
  tenantId: string;
  planId: string;
  itemId: string;
  itemName: string;
  description: string;
  hsCode: string;
  uomCode: string;
  qty: number;
  rate: number;
  taxRate: number;
  saleType: string;
  sortOrder: number;
};

export type RecurringDeliveryStatus = "sent" | "failed" | "skipped";
export type RecurringDeliveryTrigger = "manual" | "generation" | "scheduler";

/** One email or WhatsApp delivery attempt of a recurring invoice (Delivery history tab). */
export type RecurringDeliveryLog = {
  id: string;
  tenantId: string;
  runId: string;
  planId: string;
  partyName: string;
  invoiceMode: RecurringInvoiceMode;
  billingMonth: string;
  documentNo: string;
  channel: "email" | "whatsapp";
  status: RecurringDeliveryStatus;
  recipient: string;
  message: string;
  trigger: RecurringDeliveryTrigger;
  actorName: string;
  attempt: number | null;
  createdAt: string;
};

export type RecurringBillingRun = {
  id: string;
  tenantId: string;
  planId: string;
  billingMonth: string;
  billingDate: string;
  invoiceMode: RecurringInvoiceMode;
  status: RecurringRunStatus;
  documentId: string | null;
  documentNo: string;
  receivableId: string | null;
  collectionInvoiceId: string | null;
  amount: number;
  fbrOutcome: RecurringFbrOutcome;
  fbrMessage: string;
  emailOutcome: RecurringChannelOutcome;
  emailMessage: string;
  whatsappOutcome: RecurringChannelOutcome;
  whatsappMessage: string;
  errorMessage: string;
  triggeredBy: string | null;
  triggeredByName: string;
  triggeredAt: string;
  /** Scheduled send attempts so far (the scheduler stops at 3). */
  sendAttempts: number;
  lastAttemptAt: string | null;
};
