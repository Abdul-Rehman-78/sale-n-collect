"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { SaleDocumentConvertButton } from "./sale-document-convert";
import { DocumentChainLinks } from "./document-chain-links";
import { openSavedDocumentHref } from "@/lib/open-saved-document";
import { usePathname } from "next/navigation";
import { SkeletonEditor, SkeletonInvoiceRecord, SkeletonQuotationEditor } from "@/components/loading/erp-skeletons";

import dynamic from "next/dynamic";
import { useCallback, useState, useTransition, type ReactNode } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowRight, Download, Pencil, Printer } from "lucide-react";
import { toast } from "sonner";
import type { SaveDocumentInput, SaveDocumentResult } from "@/actions/documents";
import { Button, buttonVariants } from "@/components/ui/button";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { useDeferredEditorLookups } from "@/components/document-editor/use-deferred-editor-lookups";
import { StatusBadge } from "@/components/page-header";
import { AppHeaderSlot, AppHeaderTitleSlot } from "@/components/app-header-slot";
import { documentHref, documentInvoicePdfApiHrefFromPrintHref, documentPrintHref } from "@/lib/document-routes";
import { useMobileDocumentHeaderActions } from "@/components/mobile-header-actions";
import { DOCUMENT_META } from "@/lib/nav";
import { initialInvoiceMode, invoiceActions, type InvoiceMode } from "@/lib/sale-invoice-workflow";
import { cn } from "@/lib/utils";
import { shouldShowDocumentListEmailButton } from "@/components/document-list/document-list-email";
import { SendEmailButton } from "@/components/email/send-email-button";
import { EmailThreadPanel } from "@/components/email-center/document/EmailThreadPanel";
import { DocumentTranslateUrduButton } from "@/components/document-translate-urdu-button";
import { InvoiceReadView } from "@/components/sale-invoice/invoice-read-view";
import type { SaleDocumentWorkspaceProps } from "./types";
import "@/components/sale-invoice/invoice-workspace.css";
import { useI18n } from "@/components/language-provider";
import { DocumentLineCsvImportButton } from "@/components/import/document-line-csv-import-button";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";

function EditorChunkFallback() {
  const pathname = usePathname();
  // Same skeleton as the route's `new/loading.tsx`, so the layout does not change between the two.
  if (pathname.startsWith("/docs/sale_quotation/")) return <SkeletonQuotationEditor label="Loading new quotation" settled />;
  return <SkeletonEditor label="Loading new document" settled />;
}

const SaleDocumentEditor = dynamic(
  () => import("./sale-document-editor").then((mod) => mod.SaleDocumentEditor),
  { ssr: false, loading: EditorChunkFallback },
);

const DocumentLineCsvExportButton = dynamic(
  () => import("@/components/import/document-csv-export-dialog").then((mod) => mod.DocumentLineCsvExportButton),
  { ssr: false },
);

export function SaleDocumentWorkspace(props: SaleDocumentWorkspaceProps) {
  const { t, dir, locale } = useI18n();
  const rtl = dir === "rtl";
  const { doc, documentCaps: caps } = props;
  const meta = DOCUMENT_META[props.type];
  const localizedDocTitle = getLocalizedDocumentTitle(props.type, t);
  const taxOn = meta?.taxDefault !== false;
  const router = useRouter();
  const [mode, setMode] = useState<InvoiceMode>(() => initialInvoiceMode(doc, caps));
  const [preparing, setPreparing] = useState(false);
  const deferred = useDeferredEditorLookups({
    enabled: Boolean(props.deferLookups),
    active: Boolean(props.deferLookups) && mode !== "view",
    fiscalize: false,
    documentId: doc?.id,
    seed: {
      parties: props.parties,
      locations: props.locations,
      printTemplates: props.printTemplates,
      defaultPrintTemplateId: props.defaultPrintTemplateId,
      initialPrintTemplateId: props.initialPrintTemplateId,
    },
  });
  const editorProps: SaleDocumentWorkspaceProps = props.deferLookups
    ? {
        ...props,
        items: deferred.items,
        parties: deferred.parties,
        locations: deferred.locations,
        lookupsReady: deferred.lookupsReady,
        lookupsError: deferred.lookupsFailed,
        onRetryLookups: deferred.retryLookups,
        printTemplates: deferred.printTemplates,
        defaultPrintTemplateId: deferred.defaultPrintTemplateId,
        initialPrintTemplateId: deferred.initialPrintTemplateId,
      }
    : props;
  const [refreshing, startRefresh] = useTransition();
  const [dirty, setDirty] = useState(false);
  const [autoReview, setAutoReview] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recoveredNumber, setRecoveredNumber] = useState<string | null>(null);
  const [editorHeaderActions, setEditorHeaderActions] = useState<ReactNode>(null);
  const setHeaderActions = useCallback((actions: ReactNode | null) => setEditorHeaderActions(actions), []);
  const actions = invoiceActions(doc, caps);
  const party = editorProps.parties.find((row) => row.id === doc?.partyId);
  const disabled = refreshing || preparing;
  // Mobile only: Print + View PDF icons live in the app shell top bar (see AppShell).
  useMobileDocumentHeaderActions({
    enabled: mode === "view" && Boolean(doc && actions.print),
    printHref: doc && actions.print ? documentPrintHref(props.type, doc, { auto: "1" }) : null,
    pdfHref: doc && actions.print ? documentInvoicePdfApiHrefFromPrintHref(documentPrintHref(props.type, doc)) : null,
    pdfLabel: "View PDF",
  });
  const hasMobileHeaderActions = Boolean(actions.edit || (doc?.status === "draft" && actions.post));

  const handleEditorModeChange = useCallback(
    (next: InvoiceMode) => {
      setMode(next === "edit" && !actions.edit ? "view" : next);
    },
    [actions.edit],
  );

  const handleEditorDiscard = useCallback(() => {
    setDirty(false);
    setMode("view");
  }, [setDirty, setMode]);

  function refreshRecord(result: SaveDocumentResult, action?: SaveDocumentInput["action"]) {
    if (!result.ok && !result.document) {
      setActionError(result.message);
      toast.error(result.message);
      return;
    }
    if (!result.ok && result.inputsSaved === false) {
      setRecoveredNumber(result.document?.number || null);
      setMode("edit");
      setDirty(true);
      toast.error("Saving was interrupted. Your edits are retained; save again to finish.");
      return;
    }
    const saved = result.ok ? result : result.document!;
    setDirty(false);
    if (action !== "draft") setMode(!result.ok && result.document?.status === "draft" ? "edit" : "view");
    if (result.ok) {
      setActionError(null);
      toast.success(
        action === "draft"
          ? "Draft saved"
          : action === "update"
            ? `${meta?.title || "Document"} updated`
            : action === "post"
              ? `${meta?.title || "Document"} posted`
              : "Saved",
      );
    } else {
      setActionError(result.message);
      toast.error(result.message);
    }
    const savedHref = documentHref(saved.type, saved);
    startRefresh(() => {
      const samePath = typeof window !== "undefined" && window.location.pathname === savedHref;
      if (samePath) {
        router.refresh();
      } else {
        openSavedDocumentHref((href) => router.push(href), savedHref);
      }
    });
  }

  async function openEditor(nextMode: InvoiceMode) {
    if (preparing) return;
    if (!props.deferLookups || deferred.lookupsReady) {
      setActionError(null);
      setMode(nextMode);
      return;
    }
    setPreparing(true);
    try {
      await deferred.ensureLoaded();
      setActionError(null);
      setMode(nextMode);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the editor.");
    } finally {
      setPreparing(false);
    }
  }

  const statusBadges = doc ? <StatusBadge status={doc.cancelled ? "cancelled" : doc.status} /> : null;
  const headerActions =
    mode === "view" ? (
      <div className="invoice-header-buttons" data-invoice-snapshot-ignore>
        {actions.edit && (
          <Button
            type="button"
            variant="outline"
            className="invoice-button"
            disabled={disabled}
            onClick={() => void openEditor("edit")}
          >
            <Pencil className="size-4" />
            {doc?.status === "draft" ? t("docWorkspace.continueDraft") : t("docWorkspace.editDoc", { doc: localizedDocTitle })}
          </Button>
        )}
        {doc?.status === "draft" && actions.post && (
          <Button type="button" className="invoice-button" disabled={disabled} onClick={() => { setAutoReview(true); void openEditor("edit"); }}>
            <ArrowRight className="size-4 icon-directional" />
            {t("docWorkspace.reviewDoc", { doc: localizedDocTitle })}
          </Button>
        )}
        {doc && shouldShowDocumentListEmailButton(props.type, doc.status) && (
          <SendEmailButton
            documentType={props.type}
            documentId={doc.id}
            presentation="invoice"
            disabled={disabled}
          />
        )}
        {doc && (
          <DocumentTranslateUrduButton
            documentId={doc.id}
            className="max-md:hidden"
            disabled={disabled}
            onTranslated={() => startRefresh(() => router.refresh())}
          />
        )}
        {caps.create && doc ? (
          <DocumentLineCsvImportButton type={props.type} disabled={disabled} />
        ) : null}
        {caps.export && doc && (
          <DocumentLineCsvExportButton
            type={props.type}
            disabled={disabled}
            partyLabel={t("party.customer")}
            canDeleteAfterExport={caps.delete}
            document={{
              id: doc.id,
              number: doc.number,
              date: doc.date,
              partyName: party?.name ?? "—",
              status: doc.cancelled ? "cancelled" : doc.status,
              fbrStatus: doc.fbrStatus,
              cancelled: doc.cancelled,
              grandTotal: doc.grandTotal,
            }}
          />
        )}
        {caps.convert && doc && !doc.cancelled ? (
          <SaleDocumentConvertButton documentId={doc.id} type={props.type} disabled={disabled} className="max-md:w-full" />
        ) : null}
        {actions.print && doc && (
          <Link
            href={documentPrintHref(props.type, doc, { auto: "1" })}
            className={cn(buttonVariants({ variant: "outline" }), "invoice-button max-md:hidden")}
          >
            <Printer className="size-4" />
            {t("docWorkspace.print")}
          </Link>
        )}
        {actions.print && doc && (
          <a
            href={documentInvoicePdfApiHrefFromPrintHref(documentPrintHref(props.type, doc))}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline" }), "invoice-button max-md:hidden")}
          >
            <Download className="size-4" />
            PDF
          </a>
        )}
      </div>
    ) : (
      editorHeaderActions
    );

  return (
    <div className={cn("sale-invoice-workspace", mode !== "view" && "sale-invoice-workspace--editing")} dir={rtl ? "rtl" : undefined}>
      {preparing && <JadeedXLoader variant="overlay" message={t("loading.preparingEditor")} />}
      {statusBadges && <AppHeaderTitleSlot>{statusBadges}</AppHeaderTitleSlot>}
      <AppHeaderSlot>{headerActions}</AppHeaderSlot>
      <header
        className={cn(
          "invoice-workspace-header md:!hidden",
          !(doc?.number || recoveredNumber) && "invoice-workspace-header--compact",
          mode === "view" && "max-md:!mb-0",
        )}
      >
        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            mode === "view" && "max-md:!w-auto",
            mode === "view" && hasMobileHeaderActions && "max-md:mb-3",
          )}
          data-invoice-snapshot-ignore
        >
          {headerActions}
        </div>
      </header>
      {mode === "view" && actionError && (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive [overflow-wrap:anywhere]"
        >
          {actionError}
        </div>
      )}
      {mode === "view" && !doc ? <SkeletonInvoiceRecord label="Opening document" fbr={false} /> : null}
      {mode === "view" && doc ? <DocumentChainLinks documentId={doc.id} initialChain={props.initialChain} /> : null}
      {mode === "view" && doc && (
        <InvoiceReadView
          values={doc}
          party={party}
          locale={locale}
          locationName={editorProps.locations.find((row) => row.id === doc.locationId)?.name}
          taxOn={taxOn}
          partyLabel={t("party.customer")}
          showAmountInWords={props.showGrandTotalInWords}
          showSaleType={false}
          lifecycle={{ status: doc.status, showFbr: false, cancelled: doc.cancelled }}
        />
      )}
      {mode === "view" && doc && (
        <EmailThreadPanel
          documentType={props.type}
          documentId={doc.id}
          initialEntries={props.initialEmailThread}
          className="mt-6"
        />
      )}
      {mode !== "view" && (
        <SaleDocumentEditor
          props={editorProps}
          mode={mode}
          onModeChange={handleEditorModeChange}
          onDirtyChange={setDirty}
          onHeaderActions={setHeaderActions}
          onResult={refreshRecord}
          onDiscard={handleEditorDiscard}
          autoReview={autoReview}
          onAutoReviewConsumed={() => setAutoReview(false)}
        />
      )}
    </div>
  );
}
