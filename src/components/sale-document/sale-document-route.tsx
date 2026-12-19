import { NewSaleDocument } from "./new-sale-document";
import { SaleDocumentWorkspace } from "./sale-document-workspace";
import type { SaleDocumentWorkspaceProps } from "./types";

export function SaleDocumentEdit(props: SaleDocumentWorkspaceProps) {
  return <SaleDocumentWorkspace {...props} />;
}

export function SaleNewDocument(props: {
  type: string;
  defaultDate: string;
  documentCaps: SaleDocumentWorkspaceProps["documentCaps"];
  showGrandTotalInWords: boolean;
}) {
  return <NewSaleDocument {...props} />;
}
