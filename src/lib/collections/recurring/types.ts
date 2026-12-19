import type { PendingChannels } from "@/lib/collections/recurring/delivery";
import type {
  RecurringBillingRun,
  RecurringChannelOutcome,
  RecurringFbrOutcome,
  RecurringInvoiceMode,
  RecurringPlan,
  RecurringPlanService,
  RecurringPlanStatus,
  RecurringPostingBehavior,
} from "@/types/database";

export type RecurringOverviewSummary = {
  schemaReady: boolean;
  currentMonth: string;
  currentMonthLabel: string;
  activeCount: number;
  pausedCount: number;
  cancelledCount: number;
  dueCount: number;
  dueAmount: number;
  flaggedDueCount: number;
  flaggedTotalCount?: number;
  upcoming30Count: number;
  upcoming7Count: number;
  upcoming7Amount: number;
  pendingFbrCount: number;
  monthlyRecurringTotal: number;
};

export type RecurringPlanRow = RecurringPlan & {
  services: RecurringPlanService[];
  serviceSummary: string;
  scheduleLabel: string;
  isDueNow: boolean;
  dueMonth: string | null;
  dueDate: string | null;
  nextBillingDate: string | null;
  daysUntilNext: number | null;
  dueWithin30Days: boolean;
  dueWithin7Days: boolean;
  healthIssues: string[];
  hasHealthIssues: boolean;
  hasPendingFbrRun?: boolean;
  generatedCount: number;
  lastRun: RecurringBillingRun | null;
  /** Latest run that actually produced an invoice (lastRun may be a failed attempt). */
  lastGeneratedRun: RecurringBillingRun | null;
  /** Generated invoice still waiting to be sent on a channel the plan uses; keeps the row in Due/Upcoming. */
  pendingRun: RecurringBillingRun | null;
  pendingChannels: PendingChannels;
  customerEmail: string;
  /** All of the client's saved emails, primary first. */
  customerEmails?: string[];
  customerPhone: string;
};

export type RecurringCustomerOption = {
  id: string;
  name: string;
  email: string;
  phone: string;
  ntn: string;
  cnic: string;
  registrationType: string;
};

export type RecurringCatalogServiceOption = {
  id: string;
  sku: string;
  name: string;
  hsCode: string;
  uomCode: string;
  saleRate: number;
  taxRate: number;
};

export type RecurringWorkspaceData = {
  schemaReady: boolean;
  today: string;
  currentMonth: string;
  currentMonthLabel: string;
  summary: RecurringOverviewSummary;
  dueQueue: RecurringPlanRow[];
  /** Active plans billing in the next 7 days (not due yet). */
  upcoming: RecurringPlanRow[];
  plans: RecurringPlanRow[];
  customers: RecurringCustomerOption[];
  catalogServices: RecurringCatalogServiceOption[];
  collectionServiceSuggestions: string[];
  capabilities: {
    canManage: boolean;
    canGenerate: boolean;
    canFiscalizeDirect: boolean;
  };
};

export type GenerateRecurringResult = {
  ok: boolean;
  planId: string;
  partyName: string;
  status: "generated" | "duplicate" | "skipped" | "failed";
  message: string;
  runId?: string;
  invoiceMode?: RecurringInvoiceMode;
  documentId?: string | null;
  documentNo?: string;
  receivableId?: string | null;
  collectionInvoiceId?: string | null;
  amount?: number;
  fbrOutcome?: RecurringFbrOutcome;
  fbrMessage?: string;
  emailOutcome?: RecurringChannelOutcome;
  emailMessage?: string;
  whatsappOutcome?: RecurringChannelOutcome;
  whatsappMessage?: string;
};

export type RecurringPlanHistoryRun = RecurringBillingRun & {
  periodLabel: string;
  documentStatus: string | null;
  liveFbrStatus: string | null;
  liveFbrIrn: string | null;
  paymentStatus: "draft" | "pending" | "partial" | "paid" | "disputed" | "written_off" | "unlinked";
  amountPaid: number;
  outstanding: number;
  receivableReferenceNo: string | null;
};

export type RecurringPlanAuditItem = {
  id: string;
  action: string;
  createdAt: string;
  actorName: string;
  summary: string;
  payload: Record<string, unknown>;
};

export type RecurringPlanHistoryData = {
  plan: RecurringPlan;
  services: RecurringPlanService[];
  runs: RecurringPlanHistoryRun[];
  auditEvents: RecurringPlanAuditItem[];
  canGenerate: boolean;
  canFiscalizeDirect: boolean;
};

/** A customer typed on the receivable form that is not in the customer list yet; saved (or matched) when the plan is saved. */
export type RecurringNewPartyInput = {
  name: string;
  email: string;
  phone: string;
  taxId: string;
};

export type RecurringPlanInput = {
  id?: string;
  /** Existing customer id. Empty when `newParty` is supplied. */
  partyId: string;
  newParty?: RecurringNewPartyInput | null;
  invoiceMode: RecurringInvoiceMode;
  description: string;
  startDate: string;
  endDate: string | null;
  billingDay: number;
  isLastDayOfMonth: boolean;
  status: RecurringPlanStatus;
  postingBehavior: RecurringPostingBehavior;
  submitToFbr: boolean;
  sendEmailOnPost: boolean;
  sendWhatsAppOnPost: boolean;
  services: Array<{
    itemId: string;
    itemName: string;
    description: string;
    hsCode: string;
    uomCode: string;
    qty: number;
    rate: number;
    taxRate: number;
    saleType: string;
  }>;
  serviceNames: string[];
  /** Collections plans only: invoice template id, "" for the company default. */
  templateId?: string;
  monthlyAmount: number;
  /** One-time balance carried onto the next collection invoice. Always 0 for sale-invoice plans. */
  previousBalance?: number;
  /** Per-month breakdown of `previousBalance` (each month strictly before the next billing month). */
  previousBalanceItems?: Array<{ month: string; amount: number; service?: string }>;
};

export type RecurringBillingChannel = "email" | "whatsapp";

/** One generated recurring invoice with the state of its receivable, for the Invoices tab. */
export type RecurringInvoiceRow = {
  runId: string;
  planId: string;
  partyId: string;
  partyName: string;
  billingMonth: string;
  documentNo: string;
  documentId: string | null;
  collectionInvoiceId: string | null;
  invoiceMode: RecurringInvoiceMode;
  amount: number;
  receivableId: string | null;
  receivableRef: string;
  /** Receivable status, or "" when the run has no receivable (for example a draft sale invoice). */
  receivableStatus: string;
  outstanding: number;
  dueDate: string | null;
  overdue: boolean;
  emailOutcome: string;
  whatsappOutcome: string;
  planSendsEmail: boolean;
  planSendsWhatsApp: boolean;
  /** FBR state of a recurring sale invoice. `none` for collection invoices and plans that do not submit to FBR. */
  fbrState: "none" | "pending" | "failed" | "fiscalized";
  fbrMessage: string;
  /** Where to go to fix a held FBR invoice. `href` is null when only someone else (platform admin) can fix it. */
  fbrFix: { label: string; href: string | null; note: string } | null;
  /** Set when the run finished but something needs a look (for example it was not linked to Collections). */
  errorMessage: string;
  triggeredAt: string;
  customerEmail?: string;
  customerEmails?: string[];
  customerPhone?: string;
  documentStatus?: string | null;
  canSend?: boolean;
};
