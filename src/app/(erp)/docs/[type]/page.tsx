import { listDocumentRows } from "@/actions/documents";
import { DocumentListPageClient } from "@/components/document-list/document-list-page-client";
import { SaleInvoiceList } from "@/components/sale-invoice-list";
import { DOCUMENT_META } from "@/lib/nav";
import { notFound } from "next/navigation";
import { loadDocumentCapsForType } from "@/lib/permissions/load-document-caps";
import { loadSaleInvoiceTemplateOptions } from "@/lib/invoice-templates/options.server";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function DocListPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ fbr?: string; status?: string }>;
}) {
  const { type } = await params;
  const { fbr, status } = await searchParams;
  const meta = DOCUMENT_META[type];
  if (!meta) notFound();

  const [rows, documentCaps] = await Promise.all([listDocumentRows(type), loadDocumentCapsForType(type)]);

  if (type === "sale_invoice") {
    const [invoiceTypeOptions, session] = await Promise.all([loadSaleInvoiceTemplateOptions(), requireSessionPermissions()]);
    return (
      <SaleInvoiceList
        rows={rows}
        initialFbr={fbr}
        initialStatus={status}
        documentCaps={documentCaps}
        canFiscalize={Boolean(documentCaps?.fiscalize)}
        invoiceTypeOptions={invoiceTypeOptions.map((option) => ({ id: option.id, label: option.label, isDefault: option.isDefault }))}
        canChangeDefault={session.user.role !== "staff"}
      />
    );
  }

  return (
    <DocumentListPageClient
      type={type}
      title={meta.title}
      rows={rows}
      partyKind={meta.partyKind}
      fiscalize={Boolean(meta.fiscalize)}
      initialFbr={fbr}
      initialStatus={status}
      documentCaps={documentCaps}
    />
  );
}
