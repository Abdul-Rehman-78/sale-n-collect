import { NewPurchaseDocument } from "./new-purchase-document";
import { PurchaseDocumentWorkspace } from "./purchase-document-workspace";
import type { PurchaseDocumentWorkspaceProps } from "./types";

export function PurchaseDocumentEdit(props: PurchaseDocumentWorkspaceProps) {
  return <PurchaseDocumentWorkspace {...props} />;
}

export function PurchaseNewDocument(props: {
  type: string;
  defaultDate: string;
  documentCaps: PurchaseDocumentWorkspaceProps["documentCaps"];
  showGrandTotalInWords: boolean;
}) {
  return <NewPurchaseDocument {...props} />;
}
