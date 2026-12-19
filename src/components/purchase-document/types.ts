import type { DocumentWithRelations } from "@/types/database";
import type { PartyRecord } from "@/actions/parties";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import type { DocumentChain } from "@/actions/document-chain";
import type { DocumentThreadEntry } from "@/actions/email-center/document-thread";

export type PurchaseDocumentRecord = DocumentWithRelations;

export type PurchaseDocumentWorkspaceProps = {
  type: string;
  defaultDate: string;
  doc?: PurchaseDocumentRecord | null;
  items: CatalogItemRecord[];
  parties: PartyRecord[];
  locations: { id: string; name: string }[];
  documentCaps: DocumentCaps;
  /** Grand total card shows the compact PKR amount in words (non-superadmin sessions). */
  showGrandTotalInWords?: boolean;
  /** New documents paint first, then set this once catalog and parties arrive. */
  lookupsReady?: boolean;
  /** Saved documents paint from the document itself. Catalog loads when editing starts. */
  deferLookups?: boolean;
  initialChain?: DocumentChain | null;
  initialEmailThread?: DocumentThreadEntry[];
};
