import type { DocumentWithRelations } from "@/types/database";
import type { PartyRecord } from "@/actions/parties";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";
import type { DocumentChain } from "@/actions/document-chain";
import type { DocumentThreadEntry } from "@/actions/email-center/document-thread";

export type SaleDocumentRecord = DocumentWithRelations;

export type SaleDocumentWorkspaceProps = {
  type: string;
  defaultDate: string;
  doc?: SaleDocumentRecord | null;
  items: CatalogItemRecord[];
  parties: PartyRecord[];
  locations: { id: string; name: string }[];
  /** Print layouts for the template picker (order and challan). */
  printTemplates?: PrintFormatTemplateSummary[];
  defaultPrintTemplateId?: string | null;
  initialPrintTemplateId?: string | null;
  documentCaps: DocumentCaps;
  showGrandTotalInWords?: boolean;
  /** New documents paint first, then set this once catalog and parties arrive. */
  lookupsReady?: boolean;
  /** Lookups failed or timed out. Dropdowns stop spinning, a retry banner shows, and save is blocked. */
  lookupsError?: boolean;
  onRetryLookups?: () => void;
  /** Saved documents paint from the document itself. Catalog loads when editing starts. */
  deferLookups?: boolean;
  initialChain?: DocumentChain | null;
  initialEmailThread?: DocumentThreadEntry[];
};
