import type { DocumentWithRelations, FbrSubmissionLog } from "@/types/database";
import type { PartyRecord } from "@/actions/parties";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { FbrEditorData } from "@/components/fbr-line-fields";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";
import type { InvoiceApprover, InvoiceFiscalizeApproval } from "@/actions/fiscalize-approvals";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import type { InvoiceTemplateOption } from "@/lib/invoice-templates/options";
import type { DocumentChain } from "@/actions/document-chain";
import type { DocumentThreadEntry } from "@/actions/email-center/document-thread";

export type SaleInvoiceDocument = DocumentWithRelations & { fbrLogs: FbrSubmissionLog[] };
export type SaleInvoiceWorkspaceProps = {
  type: string;
  /** Invoice types the company can create (new invoices only). Loaded on the server. */
  invoiceTemplates?: InvoiceTemplateOption[];
  /** Signed-in user id, so the approval panel shows the requester or the assigned admin side. */
  currentUserId?: string | null;
  /** Approval card data loaded on the server, so the card paints with the page. */
  initialApproval?: { approval: InvoiceFiscalizeApproval | null; admins: InvoiceApprover[] } | null;
  defaultDate: string;
  doc?: SaleInvoiceDocument | null;
  items: CatalogItemRecord[];
  parties: PartyRecord[];
  locations: { id: string; name: string }[];
  printTemplates: PrintFormatTemplateSummary[];
  defaultPrintTemplateId: string | null;
  initialPrintTemplateId: string | null;
  fbrEditorData: FbrEditorData | null;
  documentCaps: DocumentCaps;
  /** Company admin/staff: show grand total in words on the invoice summary. */
  showGrandTotalInWords?: boolean;
  /** After save, stay on this company's superadmin invoice tab. */
  superadminTenantId?: string;
  /** Server-computed FBR audit trail switch for the signed-in user (copy, download, snapshot file). */
  canDownloadFbrAuditTrail?: boolean;
  /** New documents paint first, then set this once catalog, parties, and FBR lists arrive. */
  lookupsReady?: boolean;
  lookupsError?: boolean;
  onRetryLookups?: () => void;
  /** Saved documents paint from the document itself. Catalog and FBR lists load when editing starts. */
  deferLookups?: boolean;
  initialChain?: DocumentChain | null;
  initialEmailThread?: DocumentThreadEntry[];
};
