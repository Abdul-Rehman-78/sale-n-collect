"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Download, Eye, Printer, Save } from "lucide-react";
import { documentInvoicePdfApiHrefFromPrintHref, documentPrintHref } from "@/lib/document-routes";
import { toast } from "sonner";
import { buildSaleInvoicePrintPreview, type SaleInvoicePreviewState } from "@/actions/invoice-print-preview";
import { InvoicePrintPreviewDialog } from "@/components/sale-invoice/invoice-print-preview-dialog";
import { Spinner } from "@/components/ui/spinner";
import type { SaveDocumentInput, SaveDocumentResult } from "@/actions/documents";
import { reviewDocumentViaApi, saveDocumentViaApi } from "@/lib/documents/client-api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { PartySelectField } from "@/components/party-select-field";
import { DatePickerField } from "@/components/date-picker-field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { FormattedNumberInput } from "@/components/formatted-number-input";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { DOCUMENT_META } from "@/lib/nav";
import { invoiceActions, type InvoiceMode } from "@/lib/sale-invoice-workflow";
import type { FbrValidationIssue } from "@/lib/fbr-validation";
import { InvoiceLineEditor } from "@/components/sale-invoice/invoice-line-editor";
import { CustomerSummary, InvoiceReadView } from "@/components/sale-invoice/invoice-read-view";
import { InvoiceTotals, invoiceTotals } from "@/components/sale-invoice/invoice-totals";
import { InvoiceMobileBar, InvoiceReadiness, StepHeading, type ReadinessItem } from "@/components/sale-invoice/invoice-editor-parts";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import type { SaleDocumentWorkspaceProps } from "./types";
import { SaleDocumentConvertButton } from "./sale-document-convert";
import { useI18n } from "@/components/language-provider";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";
import { findPartyById } from "@/lib/party-utils";
import { useSaleDocumentForm } from "./use-sale-document-form";
import { InvoiceIssuesAlert } from "@/components/sale-invoice/invoice-issues-alert";
import { QuotationTableEditor } from "@/components/collections/quotation-table-editor";
import { amountInWordsPkrForLocale } from "@/lib/number-to-words";
import { formatNtnOrCnicInputAsYouType, pkr } from "@/lib/format";
import { salesQuotationDescription, salesQuotationTableTotal } from "@/lib/sales-quotation";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { parsePkMobile } from "@/lib/phone-pk";
import { headerDiscountExceedsSubtotal, lineTotals } from "@/lib/document-totals";

export function SaleDocumentEditor({
  props,
  mode,
  onModeChange,
  onResult,
  onDiscard,
  onDirtyChange,
  onHeaderActions,
  autoReview = false,
  onAutoReviewConsumed,
}: {
  props: SaleDocumentWorkspaceProps;
  mode: InvoiceMode;
  onModeChange: (mode: InvoiceMode) => void;
  onResult: (result: SaveDocumentResult, action: SaveDocumentInput["action"]) => void;
  onDiscard: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onHeaderActions?: (actions: ReactNode | null) => void;
  autoReview?: boolean;
  onAutoReviewConsumed?: () => void;
}) {
  const { t, dir, locale } = useI18n();
  // Dropdowns spin only while lookups are in flight; after a failure they stop and the retry banner explains why.
  const lookupsLoading = props.lookupsReady === false && !props.lookupsError;
  // Save and review stay blocked until catalog and parties exist, so a draft never saves against empty lists.
  const lookupsBlocked = props.lookupsReady === false;
  // Orders and challans get a print preview, a PO number, and a template picker. Quotations keep their table layout.
  const printPreviewSupported = props.type === "sale_order" || props.type === "delivery_challan";
  const rtl = dir === "rtl";
  const textInputDir = locale === "ur-ar" ? "auto" : undefined;
  const form = useSaleDocumentForm(props);
  const { values } = form;
  const meta = DOCUMENT_META[props.type];
  const localizedDocTitle = getLocalizedDocumentTitle(props.type, t);
  const docLabel = meta?.title?.toLowerCase() || "document";
  const actions = invoiceActions(props.doc, props.documentCaps);
  const [busy, setBusy] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<SaleInvoicePreviewState | null>(null);
  const [printPreviewLoading, setPrintPreviewLoading] = useState(false);
  const [printIntent, setPrintIntent] = useState<"view" | "print">("view");
  const actionsDisabled = busy || lookupsBlocked;
  const busyRef = useRef(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [issues, setIssues] = useState<FbrValidationIssue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [extrasOpen, setExtrasOpen] = useState(Boolean(values.notes || values.discount));
  const root = useRef<HTMLDivElement>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const leaveProceed = useRef<(() => void) | null>(null);
  const lastSaveOk = useRef(false);
  const bypassGuard = useInvoiceNavigationGuard(form.dirty, t("docWorkspace.discardConfirm"), (proceed) => {
    leaveProceed.current = proceed;
    setDiscardOpen(true);
  });
  const selectedParty =
    findPartyById(props.parties, values.partyId) ?? findPartyById(form.partyOptions, values.partyId);

  useEffect(() => {
    onDirtyChange(form.dirty);
  }, [form.dirty, onDirtyChange]);

  function locateIssue(issue: FbrValidationIssue) {
    onModeChange("edit");
    const line = issue.lineIndex != null ? values.lines[issue.lineIndex] : undefined;
    const standard = ["productDescription", "qty", "rate", "taxRate", "grandTotal"].includes(issue.field || "");
    // HS code and unit sit in the line details panel, so it opens before the field is focused.
    const inDetails = ["hsCode", "uoM"].includes(issue.field || "");
    if (line && !standard) setExpanded(line.clientId);
    const field = line
      ? `lines.${issue.lineIndex}.${standard || inDetails ? issue.field : "fbr"}`
      : issue.field === "partyId"
        ? "partyId"
        : issue.field || "partyId";
    const focusField = () => {
      const target = root.current?.querySelector<HTMLElement>(`[data-invoice-field="${field}"]`);
      target?.scrollIntoView({ block: "center", behavior: "instant" });
      (target?.matches("button,input") ? target : target?.querySelector<HTMLElement>("input,button,textarea"))?.focus();
    };
    requestAnimationFrame(() => (inDetails ? requestAnimationFrame(focusField) : focusField()));
  }

  function validateQuotationFields() {
    if (props.type !== "sale_quotation") return true;
    const phone = parsePkMobile(values.quotation.contactPhone);
    const description = salesQuotationDescription(values.quotation.table);
    const total = salesQuotationTableTotal(values.quotation.table);
    if (!values.partyId || !phone.ok || phone.blank || !values.quotation.dueDate || !description || total <= 0) {
      setError(!values.partyId ? "Select a client for this quotation." : !phone.ok ? phone.message : phone.ok && phone.blank ? "WhatsApp phone is required." : !values.quotation.dueDate ? "Valid until date is required." : !description ? "Add at least one quotation row." : "Amount must be a positive number.");
      return false;
    }
    setError(null);
    return true;
  }

  /** Saved documents download their PDF directly. An unsaved draft is saved first, since the PDF renders from the saved record. */
  function downloadPdf() {
    if (props.doc) {
      window.open(documentInvoicePdfApiHrefFromPrintHref(documentPrintHref(props.type, props.doc)), "_blank", "noopener");
      return;
    }
    void save("draft");
  }

  async function openPrintPreview(intent: "view" | "print" = "view") {
    setPrintIntent(intent);
    if (busyRef.current || printPreviewLoading) return;
    setPrintPreviewOpen(true);
    setPrintPreviewLoading(true);
    setPrintPreview(null);
    try {
      setPrintPreview(await buildSaleInvoicePrintPreview(form.payload("draft")));
    } catch (err) {
      setPrintPreviewOpen(false);
      toast.error(err instanceof Error ? err.message : "Could not build print preview.");
    } finally {
      setPrintPreviewLoading(false);
    }
  }

  async function review() {
    if (busyRef.current || lookupsBlocked) return;
    if (!validateQuotationFields()) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      form.cancelHsLookups();
      const result = await reviewDocumentViaApi("sale_document", form.payload("post"));
      if (!result.ok) {
        setIssues(result.issues);
        setError(result.message || null);
        if (result.issues[0]) locateIssue(result.issues[0]);
        return;
      }
      setIssues([]);
      setError(null);
      onModeChange("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not review document.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!autoReview) return;
    onAutoReviewConsumed?.();
    void review();
    // The view-mode Review button asks once; review() is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReview]);

  async function save(action: SaveDocumentInput["action"]) {
    if (busyRef.current || lookupsBlocked) return;
    lastSaveOk.current = false;
    if (!validateQuotationFields()) return;
    busyRef.current = true;
    setBusy(true);
    setPendingAction(action);
    setError(null);
    try {
      form.cancelHsLookups();
      const payload = form.payload(action);
      const result = await saveDocumentViaApi(payload);
      if (!result.ok && !result.document) {
        setIssues(result.issues || []);
        setError(result.message);
        if (result.issues?.[0]) locateIssue(result.issues[0]);
        return;
      }
      if (!result.ok && result.document && result.inputsSaved === false) {
        form.adoptIncompleteSave(result.document.id);
        setError(`${result.message} Your edits are retained. Save again to complete.`);
        onModeChange("edit");
        onResult(result, action);
        return;
      }
      lastSaveOk.current = true;
      form.markSaved();
      bypassGuard();
      setIssues([]);
      onResult(result, action);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save document.");
    } finally {
      busyRef.current = false;
      setBusy(false);
      setPendingAction(null);
    }
  }


  // Save draft from the discard prompt: leave only when the draft saved.
  async function saveDraftAndLeave() {
    await save("draft");
    const proceed = leaveProceed.current;
    leaveProceed.current = null;
    if (lastSaveOk.current) proceed?.();
  }
  function discard() {
    if (!form.dirty) { bypassGuard(); onDiscard(); return; }
    leaveProceed.current = () => { bypassGuard(); onDiscard(); };
    setDiscardOpen(true);
  }

  const fieldError = (field: string) =>
    issues.find((issue) => issue.field === field || (field === "partyId" && issue.field === "partyId"));

  const saveStatus = busy
    ? pendingAction
      ? t("docWorkspace.saveSaving")
      : t("docWorkspace.saveReviewing")
    : form.dirty
      ? t("docWorkspace.saveUnsaved")
      : props.doc
        ? t("docWorkspace.saveAllSaved")
        : t("docWorkspace.saveNew", { doc: localizedDocTitle });

  const headerCallbacksRef = useRef({
    save,
    review,
    discard,
    openPrintPreview,
    downloadPdf,
  });
  useEffect(() => {
    headerCallbacksRef.current = {
    save,
    review,
    discard,
    openPrintPreview,
    downloadPdf,
    };
  });

  useEffect(() => {
    if (!onHeaderActions) return;
    if (mode === "review") {
      onHeaderActions(
        <div className="invoice-header-actions" data-invoice-snapshot-ignore>
          <div className="invoice-header-buttons">
            <Button
              type="button"
              variant="outline"
              className="invoice-button"
              disabled={busy}
              onClick={() => {
                onModeChange("edit");
                setError(null);
              }}
            >
              <ArrowLeft className="size-4 icon-directional" />
              {t("invoice.backToEditing")}
            </Button>
            {printPreviewSupported ? (
              <>
                <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled || printPreviewLoading} onClick={() => void headerCallbacksRef.current.openPrintPreview("view")}>
                  <Eye className="size-4" />
                  {t("docWorkspace.view")}
                </Button>
                <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled || printPreviewLoading} onClick={() => void headerCallbacksRef.current.openPrintPreview("print")}>
                  <Printer className="size-4" />
                  {t("docWorkspace.print")}
                </Button>
                <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled} onClick={() => headerCallbacksRef.current.downloadPdf()}>
                  <Download className="size-4" />
                  {t("docWorkspace.download")}
                </Button>
              </>
            ) : null}
            {actions.post && (
              <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("post")}>
                {busy && pendingAction === "post" && <Spinner className="size-4" />}
                {t("docWorkspace.post")}
              </Button>
            )}
          </div>
        </div>,
      );
    } else if (mode === "edit") {
      onHeaderActions(
        <div className="invoice-header-actions" data-invoice-snapshot-ignore>
          {props.doc || form.dirty || busy ? <span className="invoice-save-status" role="status">{saveStatus}</span> : null}
          <div className="invoice-header-buttons">
            {printPreviewSupported ? (
              <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled || printPreviewLoading} onClick={() => void headerCallbacksRef.current.openPrintPreview()}>
                {printPreviewLoading ? <Spinner className="size-4" /> : <Printer className="size-4" />}
                {t("docWorkspace.printPreview")}
              </Button>
            ) : null}
            {props.doc && props.documentCaps.convert && !props.doc.cancelled && !form.dirty ? (
              <SaleDocumentConvertButton documentId={props.doc.id} type={props.type} disabled={actionsDisabled} />
            ) : null}
            {props.doc?.status === "posted" ? (
              <>
                <Button type="button" variant="outline" className="invoice-button" onClick={() => headerCallbacksRef.current.discard()} disabled={busy}>
                  {t("invoice.discardEdits")}
                </Button>
                <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("update")}>
                  <Save className="size-4" />
                  {t("docWorkspace.updateDoc", { doc: localizedDocTitle })}
                </Button>
              </>
            ) : (
              // Phones get these two actions in the bottom total bar instead.
              <div className="contents max-md:hidden">
                {actions.saveDraft && (
                  <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("draft")}>
                    <Save className="size-4" />
                    {t("invoice.saveDraft")}
                  </Button>
                )}
                {actions.post && (
                  <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.review()}>
                    {busy && !pendingAction ? <Spinner className="size-4" /> : <ArrowRight className="size-4 icon-directional" />}
                    {t("docWorkspace.reviewDoc", { doc: localizedDocTitle })}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>,
      );
    } else {
      onHeaderActions(null);
    }
    return () => onHeaderActions(null);
  }, [
    actions.post,
    actions.saveDraft,
    actionsDisabled,
    busy,
    form.dirty,
    printPreviewLoading,
    printPreviewSupported,
    localizedDocTitle,
    mode,
    t,
    onHeaderActions,
    onModeChange,
    pendingAction,
    props.doc,
    props.documentCaps.convert,
    props.doc?.status,
    props.type,
    saveStatus,
  ]);

  const filledLines = values.lines.filter((line) => line.description.trim());
  const readinessItems: ReadinessItem[] = [
    { label: t("invoice.readiness.customer"), done: Boolean(values.partyId) },
    { label: t("invoice.readiness.item"), done: filledLines.some((line) => line.rate > 0) },
  ];
  const mobileBarTotal = props.type === "sale_quotation"
    ? pkr(salesQuotationTableTotal(values.quotation.table))
    : pkr(invoiceTotals(values.lines, values.discount, form.taxOn).grandTotal);
  // Print template is chosen per document from the summary rail.
  const printTemplateField = printPreviewSupported ? (
    <section className="invoice-rail-print invoice-print-template-field">
      <Field>
        <FieldLabel>{t("docWorkspace.printTemplate")}</FieldLabel>
        <ErpDropdown
          value={values.printFormatId}
          aria-label={t("docWorkspace.printTemplate")}
          className="invoice-control"
          loading={lookupsLoading}
          truncateLabel
          triggerDir={rtl ? "rtl" : undefined}
          placeholder={t("invoice.printGlobal")}
          options={[
            { value: "", label: t("invoice.printGlobal") },
            ...(props.printTemplates ?? []).map((template) => ({
              value: template.id,
              label: `${template.name}${template.id === props.defaultPrintTemplateId ? t("invoice.printDefaultSuffix") : ""}`,
            })),
          ]}
          onChange={(printFormatId) => form.updateValues({ printFormatId })}
        />
      </Field>
    </section>
  ) : null;
  const editorSummary = (
    <aside className="invoice-editor-summary" aria-label={t("docWorkspace.totalsAria")}>
      <InvoiceTotals
        lines={values.lines}
        discount={values.discount}
        taxOn={form.taxOn}
        showAmountInWords={props.showGrandTotalInWords}
        mobileTiles
      />
    </aside>
  );
  const reviewValues = props.type === "sale_quotation"
    ? {
        ...values,
        notes: values.quotation.showQuotationNote ? values.quotation.quotationNote : values.notes,
        lines: [{
          ...values.lines[0],
          description: salesQuotationDescription(values.quotation.table) || "Quotation",
          qty: 1,
          rate: salesQuotationTableTotal(values.quotation.table),
          taxRate: 0,
        }],
      }
    : values;

  return (
    <div ref={root} className="min-w-0 max-md:pb-24" dir={rtl ? "rtl" : undefined}>
      {["post", "update"].includes(pendingAction || "") && (
        <JadeedXLoader variant="overlay" message={pendingAction === "update" ? t("docWorkspace.updating") : t("docWorkspace.posting")} />
      )}
      {props.lookupsError && mode !== "review" ? (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
          <span className="min-w-0 text-pretty">{t("docWorkspace.lookupsFailed")}</span>
          <Button type="button" variant="outline" className="invoice-button min-h-11" onClick={() => props.onRetryLookups?.()}>
            {t("docWorkspace.retryLookups")}
          </Button>
        </div>
      ) : null}
      <InvoiceIssuesAlert
        issues={issues}
        error={error}
        mode={mode}
        partyKind="customer"
        checkDetailsLabel={t("docWorkspace.checkDetails")}
        onLocateIssue={locateIssue}
      />
      {mode === "review" ? (
        <>
          <p className="mb-5 text-sm text-muted-foreground">{t("instructions.review.saleDocument")}</p>
          <InvoiceReadView
            values={reviewValues}
            party={selectedParty}
            locale={locale}
            locationName={props.locations.find((location) => location.id === values.locationId)?.name}
            taxOn={form.taxOn}
            showAmountInWords={props.showGrandTotalInWords}
            showSaleType={false}
          />
          <div className="invoice-review-footer mt-5">
            <p className="text-xs text-muted-foreground">{t("instructions.post.recordsDocument", { doc: docLabel })}</p>
          </div>
        </>
      ) : (
        <fieldset disabled={busy} className={`invoice-editor-fields min-w-0 ${props.type === "sale_quotation" ? "invoice-editor-fields--quotation" : ""}`}>
          <div className={props.type === "sale_quotation" ? "invoice-editor-layout invoice-editor-layout--single" : "invoice-editor-layout"}>
            <div className="invoice-editor-main">
              <section className="invoice-panel invoice-form-details" aria-labelledby="sale-doc-details-heading">
                <StepHeading
                  id="sale-doc-details-heading"
                  step={1}
                  done={Boolean(values.partyId)}
                  title={props.type === "sale_quotation" ? "Quotation details" : t("docWorkspace.detailsTitle")}
                />
                {props.type === "sale_quotation" ? <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
                  <Field><FieldLabel htmlFor="quotation-party-type">Party type</FieldLabel><ErpDropdown id="quotation-party-type" aria-label="Party type" value={values.quotation.partyType} options={[{ value: "company", label: "Company" }, { value: "employee", label: "Employee" }, { value: "individual", label: "Individual" }]} className="invoice-control" onChange={(partyType) => form.updateValues({ quotation: { ...values.quotation, partyType: partyType as typeof values.quotation.partyType } })} /></Field>
                  <div className={`invoice-customer-field ${fieldError("partyId") ? "invoice-invalid" : ""}`} data-invoice-field="partyId">
                    <PartySelectField remoteSearch onPartyFound={form.addParty} kind="customer" label="Client name" value={values.partyId} parties={form.partyOptions} provinces={[]} requireFbr={false} documentContext={{ type: props.type, id: props.doc?.id }} dropdownClassName="invoice-control" loading={lookupsLoading} onChange={(partyId) => form.updateValues({ partyId })} onPartyCreated={(party) => { form.addParty(party); form.updateValues({ partyId: party.id }); }} />
                    {fieldError("partyId") && <p className="invoice-field-error">{fieldError("partyId")?.message}</p>}
                  </div>
                  <Field><FieldLabel htmlFor="quotation-contact-name">Contact name</FieldLabel><Input id="quotation-contact-name" value={values.quotation.contactName} className="invoice-control" onChange={(event) => form.updateValues({ quotation: { ...values.quotation, contactName: event.target.value } })} /></Field>
                  <Field><FieldLabel htmlFor="quotation-contact-email">Contact email</FieldLabel><Input id="quotation-contact-email" type="email" inputMode="email" value={values.quotation.contactEmail} className="invoice-control" onChange={(event) => form.updateValues({ quotation: { ...values.quotation, contactEmail: event.target.value } })} /></Field>
                  <Field><FieldLabel htmlFor="quotation-contact-phone">WhatsApp phone</FieldLabel><Input id="quotation-contact-phone" inputMode="tel" value={values.quotation.contactPhone} className="invoice-control" onChange={(event) => form.updateValues({ quotation: { ...values.quotation, contactPhone: formatPhoneInputAsYouType(event.target.value) } })} /></Field>
                  <Field><FieldLabel htmlFor="quotation-tax-id">CNIC or NTN</FieldLabel><Input id="quotation-tax-id" inputMode="numeric" value={values.quotation.taxId} className="invoice-control" onChange={(event) => form.updateValues({ quotation: { ...values.quotation, taxId: formatNtnOrCnicInputAsYouType(event.target.value) } })} /></Field>
                  <Field><FieldLabel htmlFor="quotation-project-ref">Project reference</FieldLabel><Input id="quotation-project-ref" value={values.quotation.projectRef} className="invoice-control" onChange={(event) => form.updateValues({ quotation: { ...values.quotation, projectRef: event.target.value } })} /></Field>
                  <Field data-invoice-field="date" className={fieldError("date") ? "invoice-invalid" : ""}><FieldLabel htmlFor="sale-doc-date">Quotation date</FieldLabel><DatePickerField id="sale-doc-date" value={values.date} onChange={(date) => form.updateValues({ date })} className="invoice-control" />{fieldError("date") && <p className="invoice-field-error">{fieldError("date")?.message}</p>}</Field>
                  <Field><FieldLabel htmlFor="quotation-valid-until">Valid until</FieldLabel><DatePickerField id="quotation-valid-until" value={values.quotation.dueDate} onChange={(dueDate) => form.updateValues({ quotation: { ...values.quotation, dueDate } })} futureYears={10} className="invoice-control" /></Field>
                </div> : <div className="invoice-metadata-grid">
                  <div
                    className={`invoice-customer-field ${fieldError("partyId") ? "invoice-invalid" : ""}`}
                    data-invoice-field="partyId"
                  >
                    <PartySelectField remoteSearch onPartyFound={form.addParty}
                      kind="customer"
                      label={t("invoice.customer")}
                      value={values.partyId}
                      parties={form.partyOptions}
                      provinces={[]}
                      requireFbr={false}
                      documentContext={{ type: props.type, id: props.doc?.id }}
                      dropdownClassName="invoice-control"
                      loading={lookupsLoading}
                      onChange={(partyId) => form.updateValues({ partyId })}
                      onPartyCreated={(party) => {
                        form.addParty(party);
                        form.updateValues({ partyId: party.id });
                      }}
                    />
                    {fieldError("partyId") && <p className="invoice-field-error">{fieldError("partyId")?.message}</p>}
                  </div>
                  <Field data-invoice-field="date" className={fieldError("date") ? "invoice-invalid" : ""}>
                    <FieldLabel htmlFor="sale-doc-date">{t("invoice.date")}</FieldLabel>
                    <DatePickerField
                      id="sale-doc-date"
                      value={values.date}
                      onChange={(date) => form.updateValues({ date })}
                      className="invoice-control"
                    />
                    {fieldError("date") && <p className="invoice-field-error">{fieldError("date")?.message}</p>}
                  </Field>
                  <Field>
                    <FieldLabel>{t("invoice.location")}</FieldLabel>
                    <ErpDropdown
                      value={values.locationId}
                      aria-label={t("invoice.location")}
                      className="invoice-control"
                      loading={lookupsLoading}
                      noResultsLabel="No locations configured"
                      options={props.locations.map((location) => ({ value: location.id, label: location.name }))}
                      onChange={(locationId) => form.updateValues({ locationId })}
                    />
                  </Field>
                  {printPreviewSupported ? (
                    <Field className="invoice-reference-field">
                      <FieldLabel htmlFor="sale-doc-po">{t("docWorkspace.poNo")}</FieldLabel>
                      <Input
                        id="sale-doc-po"
                        {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })}
                        value={values.poNo}
                        onChange={(event) => form.updateValues({ poNo: event.target.value })}
                        className={`invoice-control invoice-reference-input ${locale === "ur-ar" ? "text-end" : "text-start"}`}
                      />
                    </Field>
                  ) : null}
                </div>}
                {selectedParty && props.type !== "sale_quotation" && <CustomerSummary party={selectedParty} compact />}
              </section>
            {props.type === "sale_quotation" ? (
              <>
                <section className="invoice-panel space-y-4">
                  <div><h2 className="text-base font-semibold">Quotation table</h2><p className="mt-1 text-sm text-muted-foreground">Rename columns, set bold headers, and enter quotation rows.</p></div>
                  <div className="grid gap-3 rounded-2xl bg-[var(--color-field)] p-4 sm:grid-cols-2">
                    <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total amount</p><p className="mt-1 text-2xl font-semibold tabular-nums">{pkr(salesQuotationTableTotal(values.quotation.table))}</p></div>
                    <div className="sm:border-l sm:border-border sm:pl-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Amount in words</p><p className="mt-1 text-sm font-medium">{amountInWordsPkrForLocale(salesQuotationTableTotal(values.quotation.table))}</p></div>
                  </div>
                  <QuotationTableEditor value={values.quotation.table} onChange={(table) => form.updateValues({ quotation: { ...values.quotation, table } })} />
                </section>
                <section className="invoice-panel space-y-4">
                  <label className="flex min-h-11 cursor-pointer items-start gap-3"><input type="checkbox" checked={values.quotation.showQuotationNote} onChange={(event) => form.updateValues({ quotation: { ...values.quotation, showQuotationNote: event.target.checked } })} className="mt-0.5 size-5 accent-[var(--color-forest)]" /><span><span className="block text-sm font-medium">Show note above footer</span><span className="mt-1 block text-xs text-muted-foreground">Adds a note line to this quotation.</span></span></label>
                  {values.quotation.showQuotationNote ? <Field><FieldLabel htmlFor="quotation-note">Note</FieldLabel><Textarea id="quotation-note" rows={2} value={values.quotation.quotationNote} onChange={(event) => form.updateValues({ quotation: { ...values.quotation, quotationNote: event.target.value } })} /></Field> : null}
                </section>
              </>
            ) : <InvoiceLineEditor form={form as never} fbrData={null} issues={issues} expanded={expanded} onExpand={setExpanded} lookupsLoading={lookupsLoading} showStockRemaining={mode === "edit" && props.type !== "sale_quotation"} salesStyle />}
            <section className="invoice-panel invoice-extras-panel">
              <button
                type="button"
                className="invoice-extras-toggle"
                aria-expanded={extrasOpen}
                aria-controls="sale-doc-extras"
                onClick={() => setExtrasOpen(!extrasOpen)}
              >
                <span className="text-sm font-medium">{t("invoice.notesDiscount")}</span>
                <ChevronDown
                  className={`size-4 shrink-0 text-muted-foreground transition-transform ${extrasOpen ? "rotate-180" : ""}`}
                />
              </button>
              {extrasOpen && (
                <div id="sale-doc-extras" className="invoice-extras-grid">
                  <Field className="min-w-0">
                    <FieldLabel htmlFor="sale-doc-notes">{t("invoice.notes")}</FieldLabel>
                    <Textarea
                      id="sale-doc-notes"
                      dir={textInputDir}
                      value={values.notes}
                      onChange={(event) => form.updateValues({ notes: event.target.value })}
                      placeholder={t("docWorkspace.notesPlaceholder", { doc: localizedDocTitle })}
                      className="invoice-extras-textarea"
                    />
                  </Field>
                  <Field
                    className={`invoice-extras-discount min-w-0 ${
                      fieldError("discount") ||
                      headerDiscountExceedsSubtotal(
                        props.type === "sale_quotation"
                          ? salesQuotationTableTotal(values.quotation.table)
                          : lineTotals(values.lines, form.taxOn).subtotal,
                        values.discount
                      )
                        ? "invoice-invalid"
                        : ""
                    }`}
                    data-invoice-field="discount"
                  >
                    <FieldLabel htmlFor="sale-doc-discount">{t("invoice.documentDiscount")}</FieldLabel>
                    <FormattedNumberInput
                      id="sale-doc-discount"
                      data-ltr
                      value={values.discount}
                      onChange={(discount) => form.updateValues({ discount })}
                      aria-label={t("invoice.documentDiscount")}
                      className="invoice-control invoice-amount-ltr"
                    />
                    {(fieldError("discount")?.message ||
                      (headerDiscountExceedsSubtotal(
                        props.type === "sale_quotation"
                          ? salesQuotationTableTotal(values.quotation.table)
                          : lineTotals(values.lines, form.taxOn).subtotal,
                        values.discount
                      )
                        ? "Document discount cannot exceed the subtotal."
                        : null)) && (
                      <p className="invoice-field-error">
                        {fieldError("discount")?.message || "Document discount cannot exceed the subtotal."}
                      </p>
                    )}
                  </Field>
                </div>
              )}
            </section>
            </div>
            {props.type !== "sale_quotation" ? (
              <div className="invoice-editor-rail">
                {editorSummary}
                {printTemplateField}
                <InvoiceReadiness items={readinessItems} />
              </div>
            ) : null}
          </div>
        </fieldset>
      )}
      {mode === "edit" && props.doc?.status !== "posted" ? (
        <InvoiceMobileBar label={t("invoice.totals.grandTotal")} total={mobileBarTotal}>
          {actions.saveDraft && (
            <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("draft")}>
              <Save className="size-4" />
              {t("invoice.saveDraft")}
            </Button>
          )}
          {actions.post && (
            <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.review()}>
              {busy && !pendingAction ? <Spinner className="size-4" /> : <ArrowRight className="size-4 icon-directional" />}
              {t("docWorkspace.reviewDoc", { doc: localizedDocTitle })}
            </Button>
          )}
        </InvoiceMobileBar>
      ) : null}
      <InvoicePrintPreviewDialog
        open={printPreviewOpen}
        onOpenChange={(open) => {
          setPrintPreviewOpen(open);
          if (!open) setPrintIntent("view");
        }}
        autoPrint={printIntent === "print"}
        preview={printPreview}
        loading={printPreviewLoading && !printPreview}
      />
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={(open) => { if (!open) { setDiscardOpen(false); leaveProceed.current = null; } }}
        title={t("docWorkspace.discardConfirm")}
        secondaryLabel={t("invoice.saveDraft")}
        onSecondary={saveDraftAndLeave}
        description={t("docWorkspace.discardDescription")}
        confirmLabel={t("docWorkspace.discardAction")}
        cancelLabel={t("docWorkspace.keepEditing")}
        confirmVariant="destructive"
        dir={dir}
        onConfirm={() => { const proceed = leaveProceed.current; leaveProceed.current = null; proceed?.(); }}
      />
    </div>
  );
}
