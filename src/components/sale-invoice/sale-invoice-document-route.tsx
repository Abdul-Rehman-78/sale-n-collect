import { NewSaleInvoiceDocument } from "./new-sale-invoice-document";
import { SaleInvoiceWorkspace } from "./invoice-workspace";
import type { SaleInvoiceWorkspaceProps } from "./types";
import type { InvoiceTemplateOption } from "@/lib/invoice-templates/options";

export function SaleInvoiceDocumentEdit(props: SaleInvoiceWorkspaceProps) {
  return <SaleInvoiceWorkspace {...props} />;
}

export function SaleInvoiceNewDocument(props: {
  type: string;
  defaultDate: string;
  documentCaps: SaleInvoiceWorkspaceProps["documentCaps"];
  showGrandTotalInWords: boolean;
  invoiceTemplates?: InvoiceTemplateOption[];
}) {
  return <NewSaleInvoiceDocument {...props} />;
}
