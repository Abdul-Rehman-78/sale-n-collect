import { notFound } from "next/navigation";
import { DOCUMENT_META } from "@/lib/nav";
import { todayIso } from "@/lib/format";
import { loadDocumentCapsForType } from "@/lib/permissions/load-document-caps";
import { isSaleFiscalEditorType, isSaleInvoiceType } from "@/lib/sale-invoice-workflow";
import { isPurchaseWorkspaceType } from "@/lib/purchase-document-workspace";
import { isSaleWorkspaceType } from "@/lib/sale-document-workspace";
import { AccessForbidden } from "@/components/access-forbidden";
import { requireSession } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";

export default async function NewDocPage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  if (!DOCUMENT_META[type]) notFound();
  const saleInvoice = isSaleFiscalEditorType(type);
  const purchaseWorkspace = isPurchaseWorkspaceType(type);
  const saleWorkspace = isSaleWorkspaceType(type);
  // The template list does not depend on permissions, so it loads alongside them instead of after.
  const { loadSaleInvoiceTemplateOptions } = saleInvoice && isSaleInvoiceType(type)
    ? await import("@/lib/invoice-templates/options.server")
    : { loadSaleInvoiceTemplateOptions: null };
  const invoiceTemplatesPromise = loadSaleInvoiceTemplateOptions?.();
  invoiceTemplatesPromise?.catch(() => undefined);
  const [session, documentCaps] = await Promise.all([requireSession(), loadDocumentCapsForType(type)]);
  const showGrandTotalInWords = !isSuperadmin(session.role);
  const shell = {
    type,
    defaultDate: todayIso(),
    documentCaps,
    showGrandTotalInWords,
  };
  if (saleInvoice && !documentCaps.create) {
    return (
      <AccessForbidden
        moduleLabel={
          isSaleInvoiceType(type) ? "creating sale invoices" : `creating ${DOCUMENT_META[type].title.toLowerCase()}s`
        }
      />
    );
  }
  if (purchaseWorkspace && !documentCaps.create) return <AccessForbidden moduleLabel={`creating ${DOCUMENT_META[type].title.toLowerCase()}s`} />;
  if (saleWorkspace && !documentCaps.create) return <AccessForbidden moduleLabel={`creating ${DOCUMENT_META[type].title.toLowerCase()}s`} />;

  if (saleInvoice) {
    const { SaleInvoiceNewDocument } = await import("@/components/sale-invoice/sale-invoice-document-route");
    const invoiceTemplates = (await invoiceTemplatesPromise) ?? [];
    return <SaleInvoiceNewDocument {...shell} invoiceTemplates={invoiceTemplates} />;
  }
  if (purchaseWorkspace) {
    const { PurchaseNewDocument } = await import("@/components/purchase-document/purchase-document-route");
    return <PurchaseNewDocument {...shell} />;
  }
  if (saleWorkspace) {
    const { SaleNewDocument } = await import("@/components/sale-document/sale-document-route");
    return <SaleNewDocument {...shell} />;
  }
  const { LegacyNewDocument } = await import("@/components/document-editor-route");
  return <LegacyNewDocument {...shell} fiscalize={Boolean(DOCUMENT_META[type].fiscalize)} />;
}
