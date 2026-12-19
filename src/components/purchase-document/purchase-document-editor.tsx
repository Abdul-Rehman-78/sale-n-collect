"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Save } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import type { SaveDocumentInput, SaveDocumentResult } from "@/actions/documents";
import { reviewDocumentViaApi, saveDocumentViaApi } from "@/lib/documents/client-api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PartySelectField } from "@/components/party-select-field";
import { DatePickerField } from "@/components/date-picker-field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { FormattedNumberInput } from "@/components/formatted-number-input";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { DOCUMENT_META } from "@/lib/nav";
import { invoiceActions, type InvoiceMode } from "@/lib/sale-invoice-workflow";
import { isPurchaseInvoiceType } from "@/lib/purchase-document-workspace";
import type { FbrValidationIssue } from "@/lib/fbr-validation";
import { InvoiceLineEditor } from "@/components/sale-invoice/invoice-line-editor";
import { CustomerSummary, InvoiceReadView } from "@/components/sale-invoice/invoice-read-view";
import { pkr } from "@/lib/format";
import { InvoiceTotals, invoiceTotals } from "@/components/sale-invoice/invoice-totals";
import { InvoiceMobileBar, InvoiceReadiness, StepHeading, type ReadinessItem } from "@/components/sale-invoice/invoice-editor-parts";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import type { PurchaseDocumentWorkspaceProps } from "./types";
import { usePurchaseDocumentForm } from "./use-purchase-document-form";
import { useI18n } from "@/components/language-provider";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";
import { InvoiceIssuesAlert } from "@/components/sale-invoice/invoice-issues-alert";
import { validatePurchaseOrderDraft } from "@/lib/purchase-order-draft-validation";
import { headerDiscountExceedsSubtotal, lineTotals } from "@/lib/document-totals";

export function PurchaseDocumentEditor({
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
  props: PurchaseDocumentWorkspaceProps;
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
  const lookupsLoading = props.lookupsReady === false;
  const lookupsBlocked = props.lookupsReady === false;
  const rtl = dir === "rtl";
  const textInputDir = locale === "ur-ar" ? "auto" : undefined;
  const form = usePurchaseDocumentForm(props);
  const { values } = form;
  const meta = DOCUMENT_META[props.type];
  const localizedDocTitle = getLocalizedDocumentTitle(props.type, t);
  const docLabel = meta?.title?.toLowerCase() || "document";
  const actions = invoiceActions(props.doc, props.documentCaps);
  const [busy, setBusy] = useState(false);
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
  const selectedParty = form.partyOptions.find((party) => party.id === values.partyId);

  useEffect(() => {
    onDirtyChange(form.dirty);
  }, [form.dirty, onDirtyChange]);

  function locateIssue(issue: FbrValidationIssue) {
    onModeChange("edit");
    if (issue.field === "discount") setExtrasOpen(true);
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

  async function review() {
    if (busyRef.current || lookupsBlocked) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      form.cancelHsLookups();
      const result = await reviewDocumentViaApi("purchase_document", form.payload("post"));
      if (!result.ok) {
        setIssues(result.issues);
        setError(result.message || null);
        const locateableIssue = result.issues.find((issue) => issue.field !== "accountMappings");
        if (locateableIssue) locateIssue(locateableIssue);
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
    busyRef.current = true;
    setBusy(true);
    setPendingAction(action);
    setError(null);
    try {
      if (action === "draft" && props.type === "purchase_order") {
        const draftIssues = validatePurchaseOrderDraft({ ...form.payload(action), taxOn: form.taxOn });
        setIssues(draftIssues);
        if (draftIssues.length) {
          locateIssue(draftIssues[0]);
          return;
        }
      }
      form.cancelHsLookups();
      const payload = form.payload(action);
      // Server validates strict issues and posting accounts atomically inside /api/docs/save.
      const result = await saveDocumentViaApi(payload);
      if (!result.ok) {
        setIssues(result.issues || []);
        setError(
          result.inputsSaved === false
            ? `${result.message} Your edits are retained. Save again to complete.`
            : result.message,
        );
        const locateableIssue = result.issues?.find((issue) => issue.field !== "accountMappings");
        if (locateableIssue) locateIssue(locateableIssue);
        if (result.document) {
          form.adoptIncompleteSave(result.document.id);
          if (result.inputsSaved !== false) form.markSaved();
          else onModeChange("edit");
          onResult(result, action);
        }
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

  // Save draft + Review. On desktop these render in the app header (AppHeaderSlot below);
  // on mobile they stay inline in the page header. Same pattern as the sale invoice editor.
  const draftHeaderButtons = (
    <>
      {actions.saveDraft && (
        <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled} onClick={() => void save("draft")}>
          <Save className="size-4" />
          {t("invoice.saveDraft")}
        </Button>
      )}
      {actions.post && (
        <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void review()}>
          {busy && !pendingAction ? <Spinner className="size-4" /> : <ArrowRight className="size-4 icon-directional" />}
          {isPurchaseInvoiceType(props.type)
            ? t("docWorkspace.reviewInvoice")
            : t("docWorkspace.reviewDoc", { doc: localizedDocTitle })}
        </Button>
      )}
    </>
  );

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
            {actions.post && (
              <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void save("post")}>
                {busy && pendingAction === "post" && <Spinner className="size-4" />}
                {t("docWorkspace.post")}
              </Button>
            )}
          </div>
        </div>,
      );
    } else if (mode === "edit") {
      onHeaderActions(
        props.doc?.status === "posted" ? (
          <div className="invoice-header-actions" data-invoice-snapshot-ignore>
            <span className="invoice-save-status" role="status">{saveStatus}</span>
            <div className="invoice-header-buttons">
              <Button type="button" variant="outline" className="invoice-button" onClick={() => discard()} disabled={busy}>
                {t("invoice.discardEdits")}
              </Button>
              <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void save("update")}>
                <Save className="size-4" />
                {t("docWorkspace.updateDoc", { doc: localizedDocTitle })}
              </Button>
            </div>
          </div>
        ) : null,
      );
    } else {
      onHeaderActions(null);
    }
    return () => onHeaderActions(null);
    // draftHeaderButtons is rebuilt each render; including it would loop through the parent's header state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    actions.post,
    actions.saveDraft,
    actionsDisabled,
    busy,
    localizedDocTitle,
    mode,
    t,
    onHeaderActions,
    onModeChange,
    pendingAction,
    props.doc?.status,
    saveStatus,
  ]);

  const filledLines = values.lines.filter((line) => line.description.trim());
  const readinessItems: ReadinessItem[] = [
    { label: t("invoice.readiness.vendor"), done: Boolean(values.partyId) },
    { label: t("invoice.readiness.item"), done: filledLines.some((line) => line.rate > 0) },
  ];
  const mobileBarTotal = pkr(invoiceTotals(values.lines, values.discount, form.taxOn).grandTotal);
  const editorSummary = (
    <aside className="invoice-editor-summary max-md:order-first" aria-label={t("docWorkspace.totalsAria")} data-invoice-field="grandTotal">
      <InvoiceTotals
        lines={values.lines}
        discount={values.discount}
        taxOn={form.taxOn}
        showAmountInWords={props.showGrandTotalInWords}
        mobileTiles
        documentLabels={!isPurchaseInvoiceType(props.type)}
      />
    </aside>
  );

  const showReferenceRow = isPurchaseInvoiceType(props.type);

  return (
    <div ref={root} className="min-w-0 max-md:pb-24" dir={rtl ? "rtl" : undefined}>
      {mode === "edit" && props.doc?.status !== "posted" ? (
        <AppHeaderSlot>
          <div className="invoice-header-actions" data-invoice-snapshot-ignore>
            <span className="invoice-save-status" role="status">{saveStatus}</span>
            <div className="invoice-header-buttons">
              {draftHeaderButtons}
            </div>
          </div>
        </AppHeaderSlot>
      ) : null}
      {["post", "update"].includes(pendingAction || "") && (
        <JadeedXLoader variant="overlay" message={pendingAction === "update" ? t("docWorkspace.updating") : t("docWorkspace.posting")} />
      )}
      <InvoiceIssuesAlert
        issues={issues}
        error={error}
        mode={mode}
        partyKind="vendor"
        checkDetailsLabel={t("docWorkspace.checkDetails")}
        onLocateIssue={locateIssue}
      />
      {mode === "review" ? (
        <>
          <p className="mb-5 text-sm text-muted-foreground">{t("instructions.review.purchaseDocument")}</p>
          <InvoiceReadView
            values={values}
            party={selectedParty}
            locale={locale}
            locationName={props.locations.find((location) => location.id === values.locationId)?.name}
            taxOn={form.taxOn}
            partyLabel={t("party.vendor")}
            partyKind="vendor"
            showAmountInWords={props.showGrandTotalInWords}
            showSaleType={false}
            documentLabels={!isPurchaseInvoiceType(props.type)}
          />
          <div className="invoice-review-footer mt-5">
            <p className="text-xs text-muted-foreground">{t("instructions.post.recordsDocument", { doc: docLabel })}</p>
          </div>
        </>
      ) : (
        <fieldset disabled={busy} className="invoice-editor-fields min-w-0">
          <div className="invoice-editor-layout">
            <div className="invoice-editor-main">
              <section className="invoice-panel invoice-form-details" aria-labelledby="purchase-doc-details-heading">
                <StepHeading
                  id="purchase-doc-details-heading"
                  step={1}
                  done={Boolean(values.partyId)}
                  title={showReferenceRow ? t("docWorkspace.invoiceDetailsTitle") : t("docWorkspace.detailsTitle")}
                />
                <div className="invoice-metadata-grid">
                  <div
                    className={`invoice-customer-field ${fieldError("partyId") ? "invoice-invalid" : ""}`}
                    data-invoice-field="partyId"
                  >
                    <PartySelectField remoteSearch onPartyFound={form.addParty}
                      kind="vendor"
                      label={t("party.vendor")}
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
                    <FieldLabel htmlFor="purchase-doc-date">{t("invoice.date")}</FieldLabel>
                    <DatePickerField
                      id="purchase-doc-date"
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
                </div>
                {selectedParty && <CustomerSummary party={selectedParty} compact partyLabel={t("party.vendor")} />}
                {showReferenceRow && (
                  <div className="invoice-reference-grid invoice-reference-grid--two mt-5 border-t border-border/60 pt-5">
                    <Field className="invoice-reference-field">
                      <FieldLabel htmlFor="purchase-doc-po">{t("invoice.poNo")}</FieldLabel>
                      <Input
                        id="purchase-doc-po"
                        {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })}
                        value={values.poNo}
                        onChange={(event) => form.updateValues({ poNo: event.target.value })}
                        placeholder={t("invoice.poPlaceholder")}
                        className={`invoice-control invoice-reference-input ${locale === "ur-ar" ? "text-end" : "text-start"}`}
                      />
                    </Field>
                    <Field className="invoice-reference-field">
                      <FieldLabel htmlFor="purchase-doc-challan">{t("invoice.deliveryChallan")}</FieldLabel>
                      <Input
                        id="purchase-doc-challan"
                        {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })}
                        value={values.deliveryChallanNo}
                        onChange={(event) => form.updateValues({ deliveryChallanNo: event.target.value })}
                        placeholder={t("invoice.challanPlaceholder")}
                        className={`invoice-control invoice-reference-input ${locale === "ur-ar" ? "text-end" : "text-start"}`}
                      />
                    </Field>
                  </div>
                )}
              </section>
            <InvoiceLineEditor form={form as never} fbrData={null} issues={issues} expanded={expanded} onExpand={setExpanded} lookupsLoading={lookupsLoading} onDuplicateLine={(clientId) => form.duplicateLine(clientId)} />
            <section className="invoice-panel invoice-extras-panel">
              <button
                type="button"
                className="invoice-extras-toggle"
                aria-expanded={extrasOpen}
                aria-controls="purchase-doc-extras"
                onClick={() => setExtrasOpen(!extrasOpen)}
              >
                <span className="text-sm font-medium">{t("invoice.notesDiscount")}</span>
                <ChevronDown
                  className={`size-4 shrink-0 text-muted-foreground transition-transform ${extrasOpen ? "rotate-180" : ""}`}
                />
              </button>
              {extrasOpen && (
                <div id="purchase-doc-extras" className="invoice-extras-grid">
                  <Field className="min-w-0">
                    <FieldLabel htmlFor="purchase-doc-notes">{t("invoice.notes")}</FieldLabel>
                    <Textarea
                      id="purchase-doc-notes"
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
                      headerDiscountExceedsSubtotal(lineTotals(values.lines, form.taxOn).subtotal, values.discount)
                        ? "invoice-invalid"
                        : ""
                    }`}
                    data-invoice-field="discount"
                  >
                    <FieldLabel htmlFor="purchase-doc-discount">{t("invoice.documentDiscount")}</FieldLabel>
                    <FormattedNumberInput
                      id="purchase-doc-discount"
                      data-ltr
                      value={values.discount}
                      onChange={(discount) => form.updateValues({ discount })}
                      aria-label={t("invoice.documentDiscount")}
                      className="invoice-control invoice-amount-ltr"
                    />
                    {(fieldError("discount")?.message ||
                      (headerDiscountExceedsSubtotal(lineTotals(values.lines, form.taxOn).subtotal, values.discount)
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
            <div className="invoice-editor-rail">
              {editorSummary}
              <InvoiceReadiness items={readinessItems} />
            </div>
          </div>
        </fieldset>
      )}
      {mode === "edit" && props.doc?.status !== "posted" ? (
        <InvoiceMobileBar label={t("invoice.totals.grandTotal")} total={mobileBarTotal}>
          {draftHeaderButtons}
        </InvoiceMobileBar>
      ) : null}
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
