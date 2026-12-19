import { notFound } from "next/navigation";
import { getInvoiceFiscalizeApproval, listInvoiceApprovers } from "@/actions/fiscalize-approvals";
import { loadSaleDocumentPrintTemplates } from "@/actions/document-editor-open";
import { DOCUMENT_META } from "@/lib/nav";
import { todayIso } from "@/lib/format";
import { loadOpenedDocument } from "@/lib/document-detail-load";
import { loadDocumentCapsForType } from "@/lib/permissions/load-document-caps";
import { isSaleFiscalEditorType, isSaleInvoiceType } from "@/lib/sale-invoice-workflow";
import { isPurchaseWorkspaceType } from "@/lib/purchase-document-workspace";
import { isSaleWorkspaceType } from "@/lib/sale-document-workspace";
import { requireSession } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import { loadResolvedPermissionsForSession } from "@/lib/permissions/load-session-permissions";
import { hasPermission } from "@/lib/permissions/require";
import { FBR_AUDIT_TRAIL_VIEW_KEY } from "@/lib/permissions/catalog";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";

export default async function EditDocPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (!DOCUMENT_META[type]) notFound();
  const saleInvoice = isSaleFiscalEditorType(type);
  const purchaseWorkspace = isPurchaseWorkspaceType(type);
  const saleWorkspace = isSaleWorkspaceType(type);
  const fiscalize = Boolean(DOCUMENT_META[type].fiscalize);
  const saleInvoiceImport = saleInvoice ? import("@/components/sale-invoice/sale-invoice-document-route") : null;
  const purchaseImport = purchaseWorkspace ? import("@/components/purchase-document/purchase-document-route") : null;
  const saleImport = saleWorkspace ? import("@/components/sale-document/sale-document-route") : null;
  const legacyImport =
    !saleInvoice && !purchaseWorkspace && !saleWorkspace ? import("@/components/document-editor-route") : null;

  const saleInvoiceTemplatesPromise =
    saleInvoice && isSaleInvoiceType(type)
      ? import("@/lib/invoice-templates/options.server").then((m) => m.loadSaleInvoiceTemplateOptions())
      : Promise.resolve(undefined);

  const [opened, session, documentCaps, permissions, invoiceTemplates] = await Promise.all([
    loadOpenedDocument(type, id, fiscalize, { loadApproval: saleInvoice }),
    requireSession(),
    loadDocumentCapsForType(type),
    loadResolvedPermissionsForSession(),
    saleInvoiceTemplatesPromise,
    saleInvoiceImport ?? purchaseImport ?? saleImport ?? legacyImport,
  ]);
  if (!opened) notFound();
  const { party, location, printTemplate, chain, emailThread, approval: bundledApproval, ...doc } = opened;
  const showGrandTotalInWords = !isSuperadmin(session.role);
  const canDownloadFbrAuditTrail = Boolean(
    permissions && hasPermission(FBR_AUDIT_TRAIL_VIEW_KEY, permissions),
  );
  const items: CatalogItemRecord[] = [];
  const parties = party ? [party] : [];
  const locations = location ? [location] : [];
  const printTemplates: PrintFormatTemplateSummary[] = printTemplate
    ? [{ id: printTemplate.id, name: printTemplate.name, valid: true }]
    : [];
  // Load the approval card with the page so it does not pop in after hydration.
  // Reviewers who already hold `fiscalize` never need the approver picker list.
  const approvalEligible =
    saleInvoice &&
    doc.status === "posted" &&
    !doc.cancelled &&
    ["draft", "failed", "provisional"].includes(doc.fbrStatus);
  const initialApproval = approvalEligible
    ? bundledApproval !== undefined
      ? {
          approval: bundledApproval,
          admins: documentCaps.fiscalize ? [] : await listInvoiceApprovers().catch(() => []),
        }
      : await Promise.all([
          getInvoiceFiscalizeApproval(doc.id),
          documentCaps.fiscalize ? Promise.resolve([]) : listInvoiceApprovers(),
        ])
          .then(([approval, admins]) => ({ approval, admins }))
          .catch(() => null)
    : null;
  const shared = {
    type,
    defaultDate: doc.date || todayIso(),
    doc,
    items,
    parties,
    locations,
    documentCaps,
    showGrandTotalInWords,
    deferLookups: true,
    currentUserId: session.id,
    initialApproval,
    initialChain: chain,
    initialEmailThread: emailThread,
  };

  if (saleInvoice && saleInvoiceImport) {
    const { SaleInvoiceDocumentEdit } = await saleInvoiceImport;
    return (
      <SaleInvoiceDocumentEdit
        {...shared}
        printTemplates={printTemplates}
        defaultPrintTemplateId={null}
        initialPrintTemplateId={printTemplate?.id ?? null}
        fbrEditorData={null}
        invoiceTemplates={invoiceTemplates}
        canDownloadFbrAuditTrail={canDownloadFbrAuditTrail}
      />
    );
  }

  if (purchaseWorkspace && purchaseImport) {
    const { PurchaseDocumentEdit } = await purchaseImport;
    return <PurchaseDocumentEdit {...shared} />;
  }

  if (saleWorkspace && saleImport) {
    const { SaleDocumentEdit } = await saleImport;
    const templates = await loadSaleDocumentPrintTemplates(doc.id);
    return <SaleDocumentEdit {...shared} {...templates} />;
  }

  const { LegacyDocumentEdit } = await legacyImport!;
  return (
    <LegacyDocumentEdit
      {...shared}
      printTemplates={printTemplates}
      defaultPrintTemplateId={null}
      initialPrintTemplateId={printTemplate?.id ?? null}
      fbrEditorData={null}
      fbrLogs={doc.fbrLogs}
      canDownloadFbrAuditTrail={canDownloadFbrAuditTrail}
    />
  );
}
