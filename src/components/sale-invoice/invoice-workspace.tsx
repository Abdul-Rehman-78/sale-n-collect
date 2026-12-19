"use client";

import { isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { AppLink as Link } from "@/components/loading/app-link";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowRight, CheckCircle2, Clock, Copy, Download, LockKeyhole, Pencil, Printer, RefreshCw, RotateCcw, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { FiscalizeApprovalPanel } from "@/components/sale-invoice/fiscalize-approval-panel";
import { submitSaleInvoiceToFbr, type SaveDocumentInput, type SaveDocumentResult } from "@/actions/documents";
import { getFbrAuditTrailText } from "@/actions/fbr-audit-trail";
import { regeneratePrintFormat } from "@/actions/document-print-regen";
import { getFbrEditorData } from "@/actions/fbr";
import { Button, buttonVariants } from "@/components/ui/button";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { SkeletonEditor } from "@/components/loading/erp-skeletons";
import { useMobileDocumentHeaderActions } from "@/components/mobile-header-actions";
import { StatusBadge } from "@/components/page-header";
import { shouldShowDocumentListEmailButton } from "@/components/document-list/document-list-email";
import { SendEmailButton } from "@/components/email/send-email-button";
import { EmailThreadPanel } from "@/components/email-center/document/EmailThreadPanel";
import { documentHref, documentInvoicePdfApiHrefFromPrintHref, documentPrintHref } from "@/lib/document-routes";
import { buildPrintFileName } from "@/lib/document-print";
import { downloadInvoiceSnapshot } from "@/lib/invoice-snapshot-download";
import { useDeferredEditorLookups } from "@/components/document-editor/use-deferred-editor-lookups";
import { initialInvoiceMode, invoiceActions, type InvoiceMode } from "@/lib/sale-invoice-workflow";
import { summarizeFbrLog } from "@/lib/fbr-history";
import { cn } from "@/lib/utils";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { InvoiceReadView, InvoiceRecordTabs } from "./invoice-read-view";
import { DOCUMENT_META } from "@/lib/nav";
import { DocumentChainLinks } from "@/components/sale-document/document-chain-links";
import { openSavedDocumentHref } from "@/lib/open-saved-document";
import { FbrHistory, copyInvoiceText } from "./fbr-history";
import type { SaleInvoiceWorkspaceProps } from "./types";
import "./invoice-workspace.css";
import { useI18n } from "@/components/language-provider";
import { DocumentTranslateUrduButton } from "@/components/document-translate-urdu-button";
import { canReachFbrFromBrowser, FBR_REQUIRES_INTERNET_MESSAGE } from "@/lib/pwa/fbr-online-guard";
import { DocumentLineCsvImportButton } from "@/components/import/document-line-csv-import-button";
import { markInvoiceEditorOpening } from "@/lib/invoice-performance";

function EditorChunkFallback() {
  return <SkeletonEditor label="Loading invoice editor" showTypeTabs settled />;
}

const InvoiceEditor = dynamic(
  () => import("./invoice-editor").then((mod) => mod.InvoiceEditor),
  { ssr: false, loading: EditorChunkFallback },
);

const DocumentLineCsvExportButton = dynamic(
  () => import("@/components/import/document-csv-export-dialog").then((mod) => mod.DocumentLineCsvExportButton),
  { ssr: false },
);

export function SaleInvoiceWorkspace(props: SaleInvoiceWorkspaceProps) {
  const { t, dir, locale } = useI18n();
  const rtl = dir === "rtl";
  const { doc, documentCaps: caps } = props;
  const router = useRouter();
  const [mode, setMode] = useState<InvoiceMode>(() => initialInvoiceMode(doc, caps));
  const deferred = useDeferredEditorLookups({
    enabled: Boolean(props.deferLookups),
    active: Boolean(props.deferLookups) && mode !== "view",
    fiscalize: true,
    fastSaleInvoice: true,
    documentId: doc?.id,
    seed: {
      parties: props.parties,
      locations: props.locations,
      printTemplates: props.printTemplates,
      defaultPrintTemplateId: props.defaultPrintTemplateId,
      initialPrintTemplateId: props.initialPrintTemplateId,
      fbrEditorData: props.fbrEditorData,
    },
  });
  const editorProps: SaleInvoiceWorkspaceProps = props.deferLookups
    ? {
        ...props,
        items: deferred.items,
        parties: deferred.parties,
        locations: deferred.locations,
        printTemplates: deferred.printTemplates,
        defaultPrintTemplateId: deferred.defaultPrintTemplateId,
        initialPrintTemplateId: deferred.initialPrintTemplateId,
        fbrEditorData: deferred.fbrEditorData,
        lookupsReady: deferred.lookupsReady,
        lookupsError: deferred.lookupsFailed,
        onRetryLookups: deferred.retryLookups,
      }
    : props;
  const [editorData, setEditorData] = useState(props.fbrEditorData);
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [refreshing, startRefresh] = useTransition();
  const [dirty, setDirty] = useState(false);
  // On desktop the invoice number badges and actions live in the main app header.
  const [desktopHeader, setDesktopHeader] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktopHeader(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const [approvalStatus, setApprovalStatus] = useState<string | null>(null);
  const [autoReview, setAutoReview] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recoveredNumber, setRecoveredNumber] = useState<string | null>(null);
  const [editorHeaderActions, setEditorHeaderActions] = useState<ReactNode>(null);
  const setHeaderActions = useCallback((actions: ReactNode | null) => setEditorHeaderActions(actions), []);
  const snapshotRoot = useRef<HTMLDivElement>(null);
  const actions = invoiceActions(doc, caps, doc?.invoiceTemplateId);
  const inShell = mode === "view" && desktopHeader && Boolean(doc?.number);
  const resolvedEditorData = props.deferLookups ? editorProps.fbrEditorData : (editorData ?? props.fbrEditorData ?? null);
  const handleEditorModeChange = useCallback((next: InvoiceMode) => {
    setMode(next === "edit" && !actions.edit ? "view" : next);
  }, [actions.edit]);
  const handleEditorDiscard = useCallback(() => {
    setDirty(false);
    setMode("view");
  }, []);
  const party = editorProps.parties.find((row) => row.id === doc?.partyId);
  const logs = doc?.fbrLogs || [];
  const disabled = Boolean(busy || refreshing);
  // Mobile only: Print + View PDF icons live in the app shell top bar (see AppShell).
  useMobileDocumentHeaderActions({
    enabled: mode === "view" && Boolean(doc && actions.print),
    printHref: doc && actions.print ? documentPrintHref(props.type, doc, { auto: "1" }) : null,
    pdfHref: doc && actions.print ? documentInvoicePdfApiHrefFromPrintHref(documentPrintHref(props.type, doc)) : null,
  });

  const hasMobileHeaderActions = Boolean(actions.edit || actions.send || actions.retry || (doc?.status === "draft" && (actions.post || actions.fiscalize)));
  const filename = buildPrintFileName(doc?.number || "Invoice", party?.name);

  function refreshRecord(result: SaveDocumentResult, action?: SaveDocumentInput["action"]) {
    if (!result.ok && !result.document) { setActionError(result.message); toast.error(result.message); return; }
    if (!result.ok && result.inputsSaved === false) {
      setRecoveredNumber(result.document?.number || null); setMode("edit"); setDirty(true); toast.error("Saving was interrupted. Your edits are retained; save again to finish."); return;
    }
    const saved = result.ok ? result : result.document!;
    const savedHref = documentHref(saved.type, saved);
    setDirty(false);
    if (action !== "draft") setMode(!result.ok && result.document?.status === "draft" ? "edit" : "view");
    if (result.ok) {
      setActionError(null);
      const isRentalBill = isRentalBillTemplateId(result.invoiceTemplateId ?? doc?.invoiceTemplateId);
      toast.success(action === "draft" ? "Draft saved" : action === "update" ? "Invoice updated" : action === "cancel" ? "Invoice cancelled" : action === "post" ? (isRentalBill ? "Invoice posted" : "Invoice posted · awaiting FBR") : action === "offline" ? "Invoice posted provisionally" : "Invoice sent to FBR");
    } else {
      setActionError(result.message);
      toast.error(result.document?.status === "posted" ? `Invoice posted. ${result.message}` : result.message);
    }
    startRefresh(() => {
      const samePath = typeof window !== "undefined" && window.location.pathname === savedHref;
      if (samePath) {
        router.refresh();
      } else {
        openSavedDocumentHref((href) => router.push(href), savedHref);
      }
    });
  }
  async function openEditor(nextMode: InvoiceMode = "edit") {
    if (busyRef.current) return;
    if (props.deferLookups) {
      markInvoiceEditorOpening();
      setActionError(null);
      setMode(nextMode);
      return;
    }
    busyRef.current = true; setBusy(t("loading.preparingEditor"));
    try {
      if (nextMode === "edit" && !resolvedEditorData && actions.edit) setEditorData(await getFbrEditorData());
      setActionError(null); setMode(nextMode);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not open invoice editor."); }
    finally { busyRef.current = false; setBusy(null); }
  }
  async function submit(mode: "online" | "retry" | "offline") {
    if (!doc || busyRef.current) return;
    if (mode !== "offline" && !canReachFbrFromBrowser()) {
      toast.error(FBR_REQUIRES_INTERNET_MESSAGE);
      return;
    }
    busyRef.current = true; setBusy(t("loading.sendingFbr"));
    try { refreshRecord(await submitSaleInvoiceToFbr(doc.id, mode), mode === "offline" ? "offline" : "fiscalize"); }
    catch (error) { setActionError(error instanceof Error ? error.message : "FBR submission failed."); router.refresh(); }
    finally { busyRef.current = false; setBusy(null); }
  }
  async function regenPrint() {
    if (!doc || busyRef.current) return;
    busyRef.current = true; setBusy(t("loading.regeneratingPrint"));
    try {
      const result = await regeneratePrintFormat(props.type, doc.id);
      if (!result.ok) { toast.error(result.message); return; }
      toast.success(t("invoice.regenPrintDone"));
      startRefresh(() => router.refresh());
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not regenerate the print."); }
    finally { busyRef.current = false; setBusy(null); }
  }
  async function snapshot() {
    if (!doc || !snapshotRoot.current || busyRef.current) return;
    busyRef.current = true; setBusy(t("loading.buildingSnapshot"));
    try {
      let auditText: string | null = null;
      if (props.canDownloadFbrAuditTrail) {
        const result = await getFbrAuditTrailText(props.type, doc.id);
        if (!result.ok) throw new Error(result.message);
        auditText = result.text;
      }
      await downloadInvoiceSnapshot({ rootEl: snapshotRoot.current, printHref: documentPrintHref(props.type, doc), auditText, invoiceNumber: doc.number, customerName: party?.name });
      toast.success("Snapshot downloaded");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Snapshot failed."); }
    finally { busyRef.current = false; setBusy(null); }
  }

  const fbrStatus = doc?.fbrStatus;
  const latest = logs.length ? summarizeFbrLog(logs[0]) : null;
  const fbrNumber = doc?.fbrInvoiceNumber || doc?.fbrIrn;
  const FbrIcon = fbrStatus === "fiscalized" ? CheckCircle2 : fbrStatus === "failed" ? XCircle : Clock;
  const fbrLabel = fbrStatus === "fiscalized" ? "Accepted by FBR" : fbrStatus === "failed" ? "FBR submission failed" : fbrStatus === "provisional" ? "Provisional invoice" : fbrStatus === "pending" ? "FBR submission pending" : "Awaiting FBR submission";
  // The monthly rental bill is kept in the ERP only: it shows a Posted status instead of the FBR card.
  const rentalPosted = doc && isRentalBillTemplateId(doc.invoiceTemplateId) && doc.status === "posted" && !doc.cancelled ? (
    <section className="invoice-panel" aria-label="Status">
      <h2 className="text-sm font-medium">Status</h2>
      <div className="invoice-fbr-status-banner">
        <CheckCircle2 className="shrink-0" aria-hidden />
        <p className="text-sm font-medium">Posted</p>
      </div>
    </section>
  ) : null;
  const fbrPanel = rentalPosted ?? (doc && doc.status !== "cancelled" && !doc.cancelled && !isRentalBillTemplateId(doc.invoiceTemplateId) ? (
    <section className={cn("invoice-panel invoice-fbr-status", fbrStatus === "fiscalized" && "is-success", fbrStatus === "failed" && "is-failed")} aria-label="FBR status">
      <h2 className="text-lg font-bold">FBR status</h2>
      <div className="invoice-fbr-status-banner">
        <FbrIcon className="shrink-0" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-medium">{fbrLabel}</p>
          {doc.fbrEnvironment && <p className="mt-1 text-xs text-muted-foreground">{doc.fbrEnvironment === "production" ? "Production" : "Sandbox"}</p>}
        </div>
      </div>
      {fbrNumber && (
        <div className="invoice-fbr-number-block">
          <p className="invoice-fbr-number-label">{fbrStatus === "provisional" ? "Provisional reference" : "FBR invoice number"}</p>
          <div className="invoice-fbr-number-field">
            <span className="min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">{fbrNumber}</span>
            <Button type="button" variant="ghost" size="icon-sm" className="invoice-button shrink-0" aria-label="Copy FBR invoice number" data-invoice-snapshot-ignore onClick={() => void copyInvoiceText(fbrNumber)}><Copy className="size-4" /></Button>
          </div>
        </div>
      )}
      {(fbrStatus === "failed" || fbrStatus === "fiscalized" || fbrStatus === "provisional" || fbrStatus === "pending") && (
        <div className="invoice-fbr-status-foot">
          {fbrStatus === "failed" && (
            <div className="space-y-2">
              {latest?.errors.length ? latest.errors.map((error, index) => <p key={index} className="text-sm [overflow-wrap:anywhere]">{error.line && `Item ${error.line}: `}{error.code && `${error.code} · `}{error.message}</p>) : <p className="text-sm">{actionError || "Open FBR history for the last submission response."}</p>}
              <p className="text-xs text-muted-foreground">{t("instructions.fbr.correctRetry")}</p>
            </div>
          )}
          {fbrStatus === "fiscalized" && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole className="size-3.5 shrink-0" />Finalized · editing is locked</p>}
          {fbrStatus === "provisional" && <p className="text-xs text-muted-foreground">{t("instructions.fbr.provisionalPending")}</p>}
          {fbrStatus === "pending" && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{latest?.errors[0]?.message || "Submission controls will be available after this attempt finishes."}</p>}
        </div>
      )}
    </section>
  ) : null);

  const badgesEl = (
          <div className="flex items-center gap-2" data-invoice-status-badges>
            {doc && <StatusBadge status={doc.cancelled ? "cancelled" : doc.status} />}
            {doc && !inShell && doc.status !== "draft" && !doc.cancelled && !isRentalBillTemplateId(doc.invoiceTemplateId) && (
              <StatusBadge status={doc.fbrStatus === "draft" ? "awaiting FBR" : doc.fbrStatus} />
            )}
          </div>
  );
  const actionsEl = (
    <div className={cn("flex items-center gap-2", inShell ? "flex-nowrap justify-end gap-1.5 [&_.invoice-button]:h-10 [&_.invoice-button]:px-3.5" : "flex-wrap", mode === "view" && "max-md:!w-auto", mode === "view" && hasMobileHeaderActions && "max-md:mb-3")} data-invoice-snapshot-ignore>
      {mode === "view" && <>
        {actions.edit && approvalStatus !== "rejected" && <Button type="button" variant="outline" className="invoice-button" disabled={disabled} onPointerEnter={() => { void import("./invoice-editor").catch(() => undefined); }} onFocus={() => { void import("./invoice-editor").catch(() => undefined); }} onClick={() => void openEditor()}><Pencil className="size-4" />{doc?.status === "draft" ? t("docWorkspace.continueDraft") : t("invoice.editInvoice")}</Button>}
        {(actions.send || actions.retry) && <Button type="button" className="invoice-button" disabled={disabled} onClick={() => void submit(actions.retry ? "retry" : "online")}>{actions.retry ? <RotateCcw className="size-4" /> : <Send className="size-4" />}{actions.retry ? t("invoice.retryFbr") : t("invoice.sendToFbr")}</Button>}
        {doc?.status === "draft" && (actions.post || actions.fiscalize) && <Button type="button" className="invoice-button" disabled={disabled} onClick={() => { setAutoReview(true); void openEditor("edit"); }}><ArrowRight className="size-4 icon-directional" />{t("invoice.review")}</Button>}
        {doc && shouldShowDocumentListEmailButton(props.type, doc.status) && (
          <SendEmailButton documentType={props.type} documentId={doc.id} presentation="invoice" disabled={disabled} />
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
        {actions.print && doc && <Link href={documentPrintHref(props.type, doc, { auto: "1" })} className={cn(buttonVariants({ variant: "outline" }), "invoice-button max-md:hidden")}><Printer className="size-4" />{t("docWorkspace.print")}</Link>}
        {actions.print && doc && doc.status !== "draft" && <Button type="button" variant="outline" className="invoice-button max-md:hidden" disabled={disabled} onClick={() => void regenPrint()}><RefreshCw className="size-4" />{t("invoice.regenPrint")}</Button>}
        {actions.snapshot && logs.length > 0 && <Button type="button" variant="outline" className="invoice-button max-md:hidden" disabled={disabled} onClick={() => void snapshot()}><Download className="size-4" />{t("invoice.snapshot")}</Button>}
      </>}
      {mode !== "view" && editorHeaderActions}
    </div>
  );

  const editorChrome = mode !== "view" ? editorHeaderActions : null;

  return <div className={cn("sale-invoice-workspace", mode !== "view" && "sale-invoice-workspace--editing")} dir={rtl ? "rtl" : undefined}>
    {busy && <JadeedXLoader variant="overlay" message={busy} />}
    {editorChrome ? <AppHeaderSlot>{editorChrome}</AppHeaderSlot> : null}
    {inShell && <AppHeaderSlot>{actionsEl}</AppHeaderSlot>}
    <div ref={snapshotRoot} data-invoice-snapshot-root>
      {!inShell && <header
        className={cn(
          "invoice-workspace-header",
          !(doc?.number || recoveredNumber) && "invoice-workspace-header--compact",
          mode === "view" && "max-md:!mb-0",
          mode !== "view" && "max-md:!mb-4 md:!hidden",
        )}
      >
        {doc?.number || recoveredNumber ? (
          <div className={cn("min-w-0", mode === "view" && "max-md:hidden")}>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="invoice-workspace-doc-no tracking-tight [overflow-wrap:anywhere]">
                {doc?.number || recoveredNumber}
              </h1>
              {badgesEl}
            </div>
          </div>
        ) : null}
        {actionsEl}
      </header>}
      {mode === "view" && doc && props.type === "sale_invoice" && caps.post && (
        <FiscalizeApprovalPanel
          documentId={doc.id}
          currentUserId={props.currentUserId}
          initial={props.initialApproval}
          canFiscalize={caps.fiscalize}
          eligible={doc.status === "posted" && !doc.cancelled && ["draft", "failed", "provisional"].includes(doc.fbrStatus)}
          disabled={disabled}
          onSent={(result) => refreshRecord(result, "fiscalize")}
          onDecided={() => router.refresh()}
          onApprovalStatus={setApprovalStatus}
          onEdit={() => void openEditor()}
          loading={refreshing}
        />
      )}
      {mode === "view" && actionError && <div role="alert" className="mb-5 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive [overflow-wrap:anywhere]">{doc?.status === "posted" ? "This invoice is posted. " : ""}{actionError}</div>}
      {mode === "view" && doc && <DocumentChainLinks documentId={doc.id} initialChain={props.initialChain} />}
      {mode === "view" && doc && <InvoiceReadView values={doc} party={party} locale={locale} locationName={editorProps.locations.find((row) => row.id === doc.locationId)?.name} templateName={editorProps.printTemplates.find((row) => row.id === editorProps.initialPrintTemplateId)?.name} taxOn={props.type !== "sale_invoice_nontax"} showAmountInWords={props.showGrandTotalInWords} hideMobileLineTotal lifecycle={{ status: doc.status, fbrStatus: doc.fbrStatus, showFbr: Boolean(DOCUMENT_META[props.type]?.fiscalize) && !isRentalBillTemplateId(doc.invoiceTemplateId), cancelled: doc.cancelled }}>{fbrPanel}</InvoiceReadView>}
    </div>
    {mode !== "view" && <InvoiceEditor props={{ ...editorProps, fbrEditorData: resolvedEditorData }} mode={mode} onModeChange={handleEditorModeChange} onDirtyChange={setDirty} onHeaderActions={setHeaderActions} onResult={refreshRecord} onDiscard={handleEditorDiscard} autoReview={autoReview} onAutoReviewConsumed={() => setAutoReview(false)} />}
    {mode === "view" && doc && <div className="mt-5"><InvoiceRecordTabs tabs={[
      { id: "emails", label: "Emails", content: <EmailThreadPanel documentType={props.type} documentId={doc.id} initialEntries={props.initialEmailThread} /> },
      ...(logs.length > 0 ? [{ id: "audit", label: "FBR audit trail", content: <FbrHistory logs={logs} fileName={filename} documentType={props.type} documentId={doc.id} canDownloadAuditTrail={Boolean(props.canDownloadFbrAuditTrail)} /> }] : []),
    ]} /></div>}
  </div>;
}
