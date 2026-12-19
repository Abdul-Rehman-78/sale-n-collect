"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, FileCheck2, Printer, Save } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { buildSaleInvoicePrintPreview, type SaleInvoicePreviewState } from "@/actions/invoice-print-preview";
import { toast } from "sonner";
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
import { invoiceActions, isSaleReturnType, type InvoiceMode } from "@/lib/sale-invoice-workflow";
import { invoiceSandboxScenarioIds, scenarioOptionLabel } from "@/lib/fbr-scenarios";
import type { FbrValidationIssue } from "@/lib/fbr-validation";
import { findPartyById } from "@/lib/party-utils";
import { pkr } from "@/lib/format";
import { useSaleInvoiceForm } from "./use-sale-invoice-form";
import { useInvoiceNavigationGuard } from "./use-invoice-navigation-guard";
import { CustomerSummary, InvoiceReadView } from "./invoice-read-view";
import { InvoiceTotals, invoiceTotals } from "./invoice-totals";
import { InvoiceLineEditor } from "./invoice-line-editor";
import { InvoiceMobileBar, InvoiceReadiness, StepHeading, type ReadinessItem } from "./invoice-editor-parts";
import { formatMoney } from "@/lib/invoice-templates/utility-bill/format";
import { InvoicePrintPreviewDialog } from "./invoice-print-preview-dialog";
import { SaleReturnSourcePicker } from "./sale-return-source-picker";
import { InvoiceTemplatePicker } from "./invoice-template-picker";
import { billSectionChecks, InvoiceTemplateFields, UtilityBillSummary } from "./invoice-template-fields";
import type { TaxRegistration } from "./tax-regulation-panel";
import { isBillTemplateId, isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { handleArrowFieldNavigation } from "@/lib/arrow-field-navigation";
import { shouldShowInvoiceTemplatePicker } from "@/lib/invoice-templates/options";
import type { SaleInvoiceWorkspaceProps } from "./types";
import { useI18n } from "@/components/language-provider";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";
import { SendEmailButton } from "@/components/email/send-email-button";
import { canReachFbrFromBrowser, FBR_REQUIRES_INTERNET_MESSAGE } from "@/lib/pwa/fbr-online-guard";
import { InvoiceIssuesAlert } from "@/components/sale-invoice/invoice-issues-alert";
import { headerDiscountExceedsSubtotal, lineTotals } from "@/lib/document-totals";
import { logInvoiceEditorOpened, measureInvoiceStage } from "@/lib/invoice-performance";

export function InvoiceEditor({ props, mode, onModeChange, onResult, onDiscard, onDirtyChange, onHeaderActions, autoReview = false, onAutoReviewConsumed }: {
  props: SaleInvoiceWorkspaceProps; mode: InvoiceMode; onModeChange: (mode: InvoiceMode) => void;
  onResult: (result: SaveDocumentResult, action: SaveDocumentInput["action"]) => void; onDiscard: () => void; onDirtyChange: (dirty: boolean) => void;
  onHeaderActions?: (actions: ReactNode | null) => void;
  autoReview?: boolean;
  onAutoReviewConsumed?: () => void;
}) {
  const { t, dir, locale } = useI18n();
  const lookupsLoading = props.lookupsReady === false;
  const rtl = dir === "rtl";
  const textInputDir = locale === "ur-ar" ? "auto" : undefined;
  const form = useSaleInvoiceForm(props);
  useEffect(() => { logInvoiceEditorOpened(); }, []);
  const { values } = form;
  // Keep tab selection visually instant while React transitions the heavy form body below.
  const [activeTemplateId, setActiveTemplateId] = useState(values.invoiceTemplateId);
  const [, startTemplateTransition] = useTransition();
  const saleReturn = isSaleReturnType(props.type);
  const reviewLabel = saleReturn
    ? t("docWorkspace.reviewDoc", { doc: getLocalizedDocumentTitle(props.type, t) })
    : t("invoice.review");
  const actions = invoiceActions(props.doc, props.documentCaps, values.invoiceTemplateId);
  const [busy, setBusy] = useState(false);
  const actionsDisabled = busy || form.scenarioPending || lookupsLoading;
  const busyRef = useRef(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [issues, setIssues] = useState<FbrValidationIssue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [extrasOpen, setExtrasOpen] = useState(Boolean(values.notes || values.discount));
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<SaleInvoicePreviewState | null>(null);
  const [printPreviewLoading, setPrintPreviewLoading] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const leaveProceed = useRef<(() => void) | null>(null);
  const lastSaveOk = useRef(false);
  const bypassGuard = useInvoiceNavigationGuard(form.dirty, t("docWorkspace.discardConfirm"), (proceed) => {
    leaveProceed.current = proceed;
    setDiscardOpen(true);
  }, false);
  useEffect(() => { onDirtyChange(form.dirty); }, [form.dirty, onDirtyChange]);
  const selectedParty =
    findPartyById(props.parties, values.partyId) ?? findPartyById(form.partyOptions, values.partyId);
  // Invoice templates: the picker shows for new sale invoices when the company has several types.
  const templateOptions = props.invoiceTemplates ?? [];
  const showTemplatePicker =
    props.type === "sale_invoice" && !props.doc && shouldShowInvoiceTemplatePicker(templateOptions);
  const tenantSandbox = Boolean(props.fbrEditorData?.isSandbox);
  const sandboxScenarioOptions = tenantSandbox
    ? invoiceSandboxScenarioIds(props.fbrEditorData!.assignedScenarios)
    : [];
  const showSandboxScenario =
    tenantSandbox && values.fbrEnvironment === "sandbox" && sandboxScenarioOptions.length > 0;
  const scenarioDropdownValue = sandboxScenarioOptions.includes(
    values.scenarioId as (typeof sandboxScenarioOptions)[number]
  )
    ? values.scenarioId
    : sandboxScenarioOptions[0] || "";
  const effectiveFbrData =
    props.fbrEditorData && tenantSandbox
      ? { ...props.fbrEditorData, isSandbox: true }
      : props.fbrEditorData;

  const fbrEnvironmentConfirmed =
    props.fbrEditorData != null && values.fbrEnvironmentAck === values.fbrEnvironment;

  function requireFbrEnvironmentAck(action: SaveDocumentInput["action"]) {
    if (!props.fbrEditorData || !tenantSandbox || action === "draft") return true;
    const { fbrEnvironment, fbrEnvironmentAck } = form.getValues();
    if (fbrEnvironmentAck === fbrEnvironment) return true;
    toast.error("Confirm Sandbox before reviewing or posting this invoice.");
    requestAnimationFrame(() => {
      root.current?.querySelector<HTMLElement>('[data-invoice-field="fbrEnvironmentConfirm"]')?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    });
    return false;
  }

  function locateIssue(issue: FbrValidationIssue) {
    onModeChange("edit");
    const line = issue.lineIndex != null ? values.lines[issue.lineIndex] : undefined;
    const standard = ["productDescription", "qty", "rate", "taxRate", "grandTotal"].includes(issue.field || "");
    // HS code and unit sit in the line details panel, so it opens before the field is focused.
    const inDetails = ["hsCode", "uoM"].includes(issue.field || "");
    if (line && !standard) setExpanded(line.clientId);
    const field = line ? `lines.${issue.lineIndex}.${standard || inDetails ? issue.field : "fbr"}` : issue.field?.startsWith("buyer") ? "partyId" : issue.field || "partyId";
    const focusField = () => {
      const target = root.current?.querySelector<HTMLElement>(`[data-invoice-field="${field}"]`);
      target?.scrollIntoView({ block: "center", behavior: "instant" });
      (target?.matches("button,input") ? target : target?.querySelector<HTMLElement>("input,button,textarea"))?.focus();
    };
    requestAnimationFrame(() => (inDetails ? requestAnimationFrame(focusField) : focusField()));
  }
  async function review() {
    if (busyRef.current || form.scenarioPending || lookupsLoading) return;
    if (actions.fiscalize && !canReachFbrFromBrowser()) {
      toast.error(FBR_REQUIRES_INTERNET_MESSAGE);
      return;
    }
    if (!requireFbrEnvironmentAck(actions.fiscalize ? "fiscalize" : "post")) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      form.cancelHsLookups();
      await form.reconcileAllHsCodes?.();
      const result = await measureInvoiceStage("review request", () =>
        reviewDocumentViaApi("sale_invoice", form.payload(actions.fiscalize ? "fiscalize" : "post")),
      );
      if (!result.ok) {
        setIssues(result.issues);
        setError(result.message || null);
        if (result.issues[0]) locateIssue(result.issues[0]);
        return;
      }
      setIssues([]);
      setError(null);
      onModeChange("review");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not review invoice."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (!autoReview || lookupsLoading || form.scenarioPending) return;
    onAutoReviewConsumed?.();
    void review();
    // The view-mode Review button asks once; review() is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReview, lookupsLoading, form.scenarioPending]);
  async function save(action: SaveDocumentInput["action"]) {
    if (busyRef.current || form.scenarioPending || lookupsLoading) return;
    if (
      (action === "fiscalize" || action === "offline") &&
      !canReachFbrFromBrowser()
    ) {
      toast.error(FBR_REQUIRES_INTERNET_MESSAGE);
      return;
    }
    if (!requireFbrEnvironmentAck(action)) return;
    lastSaveOk.current = false;
    busyRef.current = true; setBusy(true); setPendingAction(action); setError(null);
    try {
      form.cancelHsLookups();
      // In review mode lines are read-only and HS codes were already reconciled when entering Review.
      // Any remaining unsynced custom lines are resolved in-process on the server during save.
      if (!form.isBill && mode !== "review") {
        await measureInvoiceStage("HS reconciliation", () => form.reconcileAllHsCodes());
      }
      const payload = form.payload(action);
      // Dedicated API route avoids Next.js's synchronous full-tree RSC re-render on save.
      const result = await measureInvoiceStage("save request", () => saveDocumentViaApi(payload));
      if (!result.ok && !result.document) { setIssues(result.issues || []); setError(result.message); if (result.issues?.[0]) locateIssue(result.issues[0]); return; }
      if (!result.ok && result.document && result.inputsSaved === false) {
        form.adoptIncompleteSave(result.document.id); setError(`${result.message} Your edits are retained. Save again to complete this invoice.`); onModeChange("edit"); onResult(result, action); return;
      }
      lastSaveOk.current = true;
      form.markSaved(); bypassGuard(); setIssues([]); onResult(result, action);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save invoice."); }
    finally { busyRef.current = false; setBusy(false); setPendingAction(null); }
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
  async function openPrintPreview() {
    if (busyRef.current || printPreviewLoading) return;
    setPrintPreviewOpen(true);
    setPrintPreviewLoading(true);
    setPrintPreview(null);
    try {
      const preview = await buildSaleInvoicePrintPreview(form.payload("draft"));
      setPrintPreview(preview);
    } catch (error) {
      setPrintPreviewOpen(false);
      toast.error(error instanceof Error ? error.message : "Could not build print preview.");
    } finally {
      setPrintPreviewLoading(false);
    }
  }
  const fieldError = (field: string) => issues.find((issue) => issue.field === field || (field === "partyId" && issue.field?.startsWith("buyer")));
  function clearHeaderIssue(field: string) {
    setIssues((prev) => {
      if (!prev.length) return prev;
      const next = prev.filter((issue) => !(issue.lineIndex == null && (issue.field === field || (field === "partyId" && issue.field?.startsWith("buyer")))));
      return next.length === prev.length ? prev : next;
    });
  }
  useEffect(() => {
    if (!issues.length) return;
    setIssues((prev) =>
      prev.filter((issue) => {
        if (issue.lineIndex == null) return true;
        const line = values.lines[issue.lineIndex];
        if (!line) return false;
        if (issue.field === "productDescription" && line.description.trim()) return false;
        if (issue.field === "hsCode" && line.hsCode.trim()) return false;
        if (issue.field === "qty" && line.qty > 0) return false;
        if (issue.field === "rate" && line.rate > 0) return false;
        return true;
      }),
    );
  }, [values.lines, issues.length]);
  // Save draft + Review invoice. On desktop these render in the app header (see AppHeaderSlot below);
  // on mobile they stay inline next to the status line.
  const headerCallbacksRef = useRef({
    save,
    review,
    discard,
    openPrintPreview,
  });
  useEffect(() => {
    headerCallbacksRef.current = {
      save,
      review,
      discard,
      openPrintPreview,
    };
  });

  // On desktop the app-header slot carries the primary actions; on mobile they stay inline next to the status line.
  const draftHeaderButtons = (
    <>
      {actions.saveDraft && <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("draft")}><Save className="size-4" />{t("invoice.saveDraft")}</Button>}
      {(actions.post || actions.fiscalize) && <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.review()}>{busy && !pendingAction ? <Spinner className="size-4" /> : <ArrowRight className="size-4 icon-directional" />}{reviewLabel}</Button>}
    </>
  );
  const reviewPost = mode === "review" && actions.post;
  const reviewFiscalize = mode === "review" && actions.fiscalize;
  useEffect(() => {
    if (!onHeaderActions) return;
    if (mode === "review") {
      onHeaderActions(
        <div className="invoice-header-actions w-full min-w-0" data-invoice-snapshot-ignore>
          <div className="invoice-header-buttons">
            <Button type="button" variant="outline" className="invoice-button" disabled={busy} onClick={() => { onModeChange("edit"); setError(null); }}><ArrowLeft className="size-4 icon-directional" />{t("invoice.backToEditing")}</Button>
            <Button type="button" variant="outline" className="invoice-button" disabled={actionsDisabled || printPreviewLoading} onClick={() => void headerCallbacksRef.current.openPrintPreview()}>
              {printPreviewLoading ? <Spinner className="size-4" /> : <Printer className="size-4" />}
              {t("invoice.printPreview")}
            </Button>
            {props.doc?.id ? (
              <SendEmailButton
                documentType={props.type}
                documentId={props.doc.id}
                presentation="invoice"
                disabled={busy}
              />
            ) : null}
            {reviewPost && <Button type="button" className="invoice-button" variant={reviewFiscalize ? "outline" : "default"} disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("post")}>{busy && pendingAction === "post" && <Spinner className="size-4" />}{t("invoice.postOnly")}</Button>}
            {reviewFiscalize && <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("fiscalize")}><FileCheck2 className="size-4" />{t("invoice.postFbr")}</Button>}
          </div>
        </div>,
      );
    } else if (mode === "edit" && props.doc?.status === "posted") {
      onHeaderActions(
        <div className="invoice-header-actions" data-invoice-snapshot-ignore>
          <div className="invoice-header-buttons">
            <Button type="button" variant="outline" className="invoice-button" onClick={() => headerCallbacksRef.current.discard()} disabled={busy}>{t("invoice.discardEdits")}</Button>
            <Button type="button" className="invoice-button" disabled={actionsDisabled} onClick={() => void headerCallbacksRef.current.save("update")}><Save className="size-4" />{t("invoice.update")}</Button>
          </div>
        </div>,
      );
    } else {
      onHeaderActions(null);
    }
    return () => onHeaderActions(null);
    // Callbacks invoke via headerCallbacksRef so header clicks always observe fresh form state.
  }, [
    reviewFiscalize,
    reviewPost,
    actionsDisabled,
    busy,
    form.scenarioPending,
    mode,
    onHeaderActions,
    onModeChange,
    pendingAction,
    props.doc?.id,
    props.doc?.status,
    props.type,
    values.fbrEnvironment,
    values.fbrEnvironmentAck,
    printPreviewLoading,
  ]);
  const selectedCustomer = values.partyId ? form.partyOptions.find((party) => party.id === values.partyId) : undefined;
  const selectedRegistration: TaxRegistration | undefined = selectedCustomer
    ? selectedCustomer.registrationType === "Unregistered"
      ? "Unregistered"
      : "Registered"
    : undefined;
  const filledLines = values.lines.filter((line) => line.description.trim());
  const readinessItems: ReadinessItem[] = form.isBill && form.billResolution
    ? [
        { label: t("invoice.readiness.customer"), done: Boolean(values.partyId) },
        ...billSectionChecks(form.billResolution, values.invoiceTemplateId, t),
      ]
    : [
        { label: t("invoice.readiness.customer"), done: Boolean(values.partyId) },
        { label: t("invoice.readiness.item"), done: filledLines.some((line) => line.rate > 0) },
        { label: t("invoice.readiness.hs"), done: filledLines.length > 0 && filledLines.every((line) => line.hsCode.trim() !== "") },
        ...(props.fbrEditorData ? [{ label: t("invoice.readiness.ntn"), done: Boolean(selectedParty?.ntn || selectedParty?.cnic) }] : []),
      ];
  const mobileBarTotal = form.isBill && form.billResolution
    ? formatMoney(form.billResolution.calc.totalPayable)
    : pkr(invoiceTotals(values.lines, values.discount, form.taxOn).grandTotal);
  // Print template is chosen per invoice from the summary rail (the company default is set under Print Formats).
  const printTemplateField = form.isBill ? null : (
    <section className="invoice-rail-print invoice-print-template-field">
      <Field>
        <FieldLabel>{t("invoice.printTemplate")}</FieldLabel>
        <ErpDropdown value={values.printFormatId} aria-label={t("invoice.printTemplate")} className="invoice-control" loading={lookupsLoading} truncateLabel triggerDir={rtl ? "rtl" : undefined} placeholder={t("invoice.printGlobal")} options={[{ value: "", label: t("invoice.printGlobal") }, ...props.printTemplates.map((template) => ({ value: template.id, label: `${template.name}${template.id === props.defaultPrintTemplateId ? t("invoice.printDefaultSuffix") : ""}` }))]} onChange={(printFormatId) => form.updateValues({ printFormatId })} />
      </Field>
    </section>
  );
  const editorSummary = (
    <aside className="invoice-editor-summary max-md:order-first" aria-label={t("invoice.totals.aria")}>
      {form.isBill && form.billResolution ? (
        <UtilityBillSummary
          resolution={form.billResolution}
          registration={selectedRegistration}
          rental={isRentalBillTemplateId(values.invoiceTemplateId)}
          templateId={values.invoiceTemplateId}
        />
      ) : (
        <InvoiceTotals
          lines={values.lines}
          discount={values.discount}
          taxOn={form.taxOn}
          showAmountInWords={props.showGrandTotalInWords}
          mobileTiles
          registration={selectedRegistration}
        />
      )}
    </aside>
  );

  return <div ref={root} className="min-w-0 max-md:pb-24" dir={rtl ? "rtl" : undefined}>
    {mode === "edit" && props.doc?.status !== "posted" ? (
      <AppHeaderSlot>
        <div className="invoice-header-buttons" data-invoice-snapshot-ignore>{draftHeaderButtons}</div>
      </AppHeaderSlot>
    ) : null}
    <InvoicePrintPreviewDialog
      open={printPreviewOpen}
      onOpenChange={setPrintPreviewOpen}
      preview={printPreview}
      loading={printPreviewLoading && !printPreview}
    />
    {["post", "fiscalize", "offline", "update"].includes(pendingAction || "") && <JadeedXLoader variant="overlay" messageKey={pendingAction === "update" ? "loading.updatingInvoice" : pendingAction === "fiscalize" ? "loading.sendingFbr" : "loading.postingInvoice"} />}
    <InvoiceIssuesAlert issues={issues} error={error} mode={mode} partyKind="customer" onLocateIssue={locateIssue} />
    {props.lookupsError && (
      <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm">
        <span>{t("invoice.editorLookupsFailed")}</span>
        <Button type="button" variant="outline" onClick={props.onRetryLookups}>{t("docWorkspace.retryLookups")}</Button>
      </div>
    )}
    {mode === "review" ? <>
      <InvoiceReadView values={values} party={selectedParty} locale={locale} locationName={props.locations.find((location) => location.id === values.locationId)?.name} templateName={props.printTemplates.find((template) => template.id === values.printFormatId)?.name} taxOn={form.taxOn} showAmountInWords={props.showGrandTotalInWords} billResolution={form.isBill ? form.billResolution : null} />
      <div className="invoice-review-footer mt-5">
        <p className="text-xs text-muted-foreground">
          {actions.fiscalize ? t("instructions.post.fbrFinalize") : t("instructions.post.recordsInvoice")}
        </p>
        {actions.offline && <Button type="button" variant="ghost" className="invoice-button text-muted-foreground" disabled={actionsDisabled} onClick={() => void save("offline")}>{t("invoice.postProvisional")}</Button>}
      </div>
    </> : <>
      <fieldset disabled={busy || form.scenarioPending} className="invoice-editor-fields min-w-0" onKeyDown={form.isBill ? handleArrowFieldNavigation : undefined}>
        <div className="flex min-w-0 flex-col">
          {showTemplatePicker ? (
            <InvoiceTemplatePicker
              options={templateOptions}
              value={activeTemplateId}
              onChange={(id) => {
                if (id === activeTemplateId) return;
                const switchTemplate = () => {
                  setActiveTemplateId(id);
                  startTemplateTransition(() => {
                    setIssues([]);
                    setError(null);
                    form.updateValues((old) => ({
                      ...old,
                      invoiceTemplateId: id,
                      discount: isBillTemplateId(id) ? 0 : old.discount,
                      // Each bill type has its own inputs (meter, charges, rent...). Never carry one type's
                      // entries into another, e.g. electricity charges showing up inside a monthly rental.
                      templateInputs: {},
                      openedTemplateInputs: [],
                    }));
                    // The entries were just dropped, so the switched form starts clean (no repeat prompt).
                    form.markSaved();
                  });
                };
                // Entered data would be lost by the switch: ask first (save as draft / discard / keep editing).
                if (form.dirty) {
                  leaveProceed.current = switchTemplate;
                  setDiscardOpen(true);
                  return;
                }
                switchTemplate();
              }}
              disabled={busy}
            />
          ) : null}
          <div className="invoice-editor-layout">
          <div className="invoice-editor-main">
          <section className="invoice-panel invoice-form-details" aria-labelledby="invoice-details-heading">
            <StepHeading
              id="invoice-details-heading"
              step={1}
              done={Boolean(values.partyId)}
              title={saleReturn ? t("docWorkspace.detailsTitle") : t("invoice.details.title")}
            />
            <div className="invoice-metadata-grid">
              <div className={`invoice-customer-field ${fieldError("partyId") ? "invoice-invalid" : ""}`} data-invoice-field="partyId">
                <PartySelectField remoteSearch onPartyFound={form.addParty}
                  kind="customer"
                  label={t("invoice.customer")}
                  value={values.partyId}
                  parties={form.partyOptions}
                  provinces={props.fbrEditorData?.provinces || []}
                  requireFbr
                  showRegistrationType={tenantSandbox}
                  documentContext={{ type: props.type, id: props.doc?.id }}
                  dropdownClassName="invoice-control"
                  loading={lookupsLoading}
                  onChange={(partyId) => {
                    clearHeaderIssue("partyId");
                    form.updateValues((old) => {
                      if (!form.isBill || partyId === old.partyId) return { ...old, partyId };
                      // Clear client-derived bill fields so the newly selected client's saved values load cleanly.
                      const nextTemplateInputs = { ...old.templateInputs };
                      delete nextTemplateInputs["buyer.houseNo"];
                      delete nextTemplateInputs["meter.type"];
                      delete nextTemplateInputs["meter.number"];
                      delete nextTemplateInputs["meter.previousReading"];
                      if (isRentalBillTemplateId(old.invoiceTemplateId)) {
                        delete nextTemplateInputs["lines.rate"];
                      }
                      return { ...old, partyId, templateInputs: nextTemplateInputs };
                    });
                  }}
                  onPartyCreated={(party) => {
                    clearHeaderIssue("partyId");
                    form.addParty(party);
                    form.updateValues({ partyId: party.id });
                  }}
                />
                {fieldError("partyId") && <p className="invoice-field-error">{fieldError("partyId")?.message}</p>}
              </div>
              <Field data-invoice-field="date" className={fieldError("date") ? "invoice-invalid" : ""}><FieldLabel htmlFor="invoice-date">{t("invoice.date")}</FieldLabel><DatePickerField id="invoice-date" value={values.date} onChange={(date) => { clearHeaderIssue("date"); form.updateValues({ date }); }} className="invoice-control" />{fieldError("date") && <p className="invoice-field-error">{fieldError("date")?.message}</p>}</Field>
              <Field><FieldLabel>{t("invoice.location")}</FieldLabel><ErpDropdown value={values.locationId} aria-label={t("invoice.location")} className="invoice-control" loading={lookupsLoading} noResultsLabel="No locations configured" options={props.locations.map((location) => ({ value: location.id, label: location.name }))} matchTriggerWidth truncateLabel onChange={(locationId) => form.updateValues({ locationId })} /></Field>
            </div>
            {selectedParty && <CustomerSummary party={selectedParty} compact />}
            <div className="invoice-reference-grid mt-5 border-t border-border/60 pt-5" style={form.isBill ? { display: "none" } : undefined}>
              {saleReturn ? (
                <SaleReturnSourcePicker
                  partyId={values.partyId}
                  sourceId={values.sourceId}
                  onChange={(patch) => form.updateValues(patch)}
                />
              ) : null}
              {saleReturn ? (
                <Field className="invoice-reference-field" data-invoice-field="invoiceRefNo">
                  <FieldLabel htmlFor="invoice-ref-no">{t("invoice.originalFbrNo")}</FieldLabel>
                  <Input
                    id="invoice-ref-no"
                    {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })}
                    value={values.invoiceRefNo}
                    onChange={(event) => form.updateValues({ invoiceRefNo: event.target.value })}
                    placeholder={t("invoice.originalFbrPlaceholder")}
                    className={`invoice-control invoice-reference-input ${locale === "ur-ar" ? "text-end" : "text-start"} ${fieldError("invoiceRefNo") ? "border-destructive" : ""}`}
                  />
                  {fieldError("invoiceRefNo") && <p className="invoice-field-error">{fieldError("invoiceRefNo")?.message}</p>}
                </Field>
              ) : null}
              <Field className="invoice-reference-field"><FieldLabel htmlFor="invoice-po">{t("invoice.poNo")}</FieldLabel><Input id="invoice-po" {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })} value={values.poNo} onChange={(event) => form.updateValues({ poNo: event.target.value })} placeholder={t("invoice.poPlaceholder")} className={`invoice-control invoice-reference-input ${locale === "ur-ar" ? "text-end" : "text-start"}`} /></Field>
              <Field className="invoice-reference-field"><FieldLabel htmlFor="invoice-challan">{t("invoice.deliveryChallan")}</FieldLabel><Input id="invoice-challan" {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })} value={values.deliveryChallanNo} onChange={(event) => form.updateValues({ deliveryChallanNo: event.target.value })} placeholder={t("invoice.challanPlaceholder")} className={`invoice-control invoice-reference-input ${locale === "ur-ar" ? "text-end" : "text-start"}`} /></Field>
            </div>
            {props.fbrEditorData && tenantSandbox ? (
              <div
                className={`invoice-fbr-environment-grid mt-5 border-t border-border/60 pt-5 ${showSandboxScenario ? "invoice-fbr-environment-grid--sandbox" : ""}`}
              >
                <Field data-invoice-field="fbrEnvironment">
                  <FieldLabel>{t("invoice.fbrEnvironment")}</FieldLabel>
                  <div
                    className="invoice-control flex h-10 items-center rounded-xl border border-border bg-card px-3 text-sm font-medium"
                    aria-label={t("invoice.fbrEnvironment")}
                  >
                    {t("invoice.sandbox")}
                  </div>
                </Field>
                {showSandboxScenario ? (
                  <Field className="invoice-fbr-scenario-field" data-invoice-field="scenarioId">
                    <FieldLabel>{t("invoice.sandboxScenario")}</FieldLabel>
                    <ErpDropdown
                      aria-label={t("invoice.sandboxScenario")}
                      value={scenarioDropdownValue}
                      className="invoice-control"
                      loading={lookupsLoading}
                      truncateLabel
                      options={sandboxScenarioOptions.map((id) => ({
                        value: id,
                        label: scenarioOptionLabel(id),
                      }))}
                      onChange={(id) => void form.selectScenario(id)}
                    />
                  </Field>
                ) : null}
                <div
                  className={`invoice-fbr-environment-confirm ${showSandboxScenario ? "" : "invoice-fbr-environment-confirm--solo"}`}
                  data-invoice-field="fbrEnvironmentConfirm"
                >
                  {fbrEnvironmentConfirmed ? (
                    <div className="invoice-fbr-environment-ack invoice-fbr-environment-ack--sandbox" role="status">
                      <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                      <span>{t("invoice.usingSandbox")}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="invoice-fbr-environment-change h-8 px-2 text-xs"
                        onClick={() => form.updateValues({ fbrEnvironmentAck: null })}
                      >
                        {t("invoice.change")}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="invoice-button w-full sm:w-auto"
                      onClick={() => {
                        form.updateValues({ fbrEnvironment: "sandbox", fbrEnvironmentAck: "sandbox" });
                        setError(null);
                      }}
                    >
                      {t("invoice.confirmSandbox")}
                    </Button>
                  )}
                </div>
              </div>
            ) : null}
          </section>
          {form.isBill && form.billResolution ? (
            <InvoiceTemplateFields
              resolution={form.billResolution}
              companyConfig={form.billConfig}
              templateId={values.invoiceTemplateId}
              takenMonths={form.takenBillingPeriods}
              disabled={busy}
              onChange={(key, value) => {
                clearHeaderIssue(key);
                // The bill's invoice date is the invoice's date, so one control drives both.
                if (key === "doc.date") {
                  form.updateValues((old) => ({ ...old, date: String(value ?? "") }));
                  return;
                }
                form.updateValues((old) => ({ ...old, templateInputs: { ...old.templateInputs, [key]: value } }));
              }}
              onOpen={(key) =>
                form.updateValues((old) =>
                  old.openedTemplateInputs.includes(key) ? old : { ...old, openedTemplateInputs: [...old.openedTemplateInputs, key] },
                )
              }
            />
          ) : null}
          {form.isBill ? null : <InvoiceLineEditor
            form={form}
            fbrData={effectiveFbrData}
            issues={issues}
            expanded={expanded}
            onExpand={setExpanded}
            showStockRemaining={mode === "edit"}
            lookupsLoading={lookupsLoading}
            salesStyle
          />}
          {form.isBill ? null : <section className="invoice-panel invoice-extras-panel">
            <button type="button" className="invoice-extras-toggle" aria-expanded={extrasOpen} aria-controls="invoice-extras" onClick={() => setExtrasOpen(!extrasOpen)}>
              <span className="text-sm font-medium">{form.isBill ? t("invoice.notes") : t("invoice.notesDiscount")}</span>
              <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${extrasOpen ? "rotate-180" : ""}`} />
            </button>
            {extrasOpen && (
              <div id="invoice-extras" className="invoice-extras-grid">
                <Field className="min-w-0">
                  <FieldLabel htmlFor="invoice-notes">{t("invoice.notes")}</FieldLabel>
                  <Textarea id="invoice-notes" dir={textInputDir} value={values.notes} onChange={(event) => form.updateValues({ notes: event.target.value })} placeholder={t("invoice.notesPlaceholder")} className="invoice-extras-textarea" />
                </Field>
                {form.isBill ? null : <Field
                  className={`invoice-extras-discount min-w-0 ${
                    fieldError("discount") ||
                    headerDiscountExceedsSubtotal(lineTotals(values.lines, form.taxOn).subtotal, values.discount)
                      ? "invoice-invalid"
                      : ""
                  }`}
                  data-invoice-field="discount"
                >
                  <FieldLabel htmlFor="invoice-discount">{t("invoice.documentDiscount")}</FieldLabel>
                  <FormattedNumberInput id="invoice-discount" data-ltr value={values.discount} onChange={(discount) => { clearHeaderIssue("discount"); form.updateValues({ discount }); }} aria-label={t("invoice.documentDiscount")} className="invoice-control invoice-amount-ltr" />
                  {(fieldError("discount")?.message ||
                    (headerDiscountExceedsSubtotal(lineTotals(values.lines, form.taxOn).subtotal, values.discount)
                      ? "Document discount cannot exceed the subtotal."
                      : null)) && (
                    <p className="invoice-field-error">
                      {fieldError("discount")?.message || "Document discount cannot exceed the subtotal."}
                    </p>
                  )}
                </Field>}
              </div>
            )}
          </section>}
          </div>
          <div className="invoice-editor-rail">
            {editorSummary}
            <InvoiceReadiness items={readinessItems} />
            {printTemplateField}
          </div>
          </div>
        </div>
      </fieldset>
      {mode === "edit" && props.doc?.status !== "posted" ? (
        <InvoiceMobileBar label={form.isBill ? t("invoice.templateSummary.totalPayable") : t("invoice.totals.grandTotal")} total={mobileBarTotal}>
          {draftHeaderButtons}
        </InvoiceMobileBar>
      ) : null}
    </>}
    <ConfirmDialog
      open={discardOpen}
      onOpenChange={(open) => { if (!open) { setDiscardOpen(false); leaveProceed.current = null; } }}
      title={t("docWorkspace.discardConfirm")}
      secondaryLabel={t("invoice.saveDraft")}
      onSecondary={saveDraftAndLeave}
      description={t("docWorkspace.discardDescription")}
      confirmLabel={t("docWorkspace.discardAction")}
      cancelLabel={t("docWorkspace.keepEditing")}
      confirmVariant="success"
      dir={rtl ? "rtl" : "ltr"}
      onConfirm={() => { const proceed = leaveProceed.current; leaveProceed.current = null; proceed?.(); }}
    />
  </div>;
}
