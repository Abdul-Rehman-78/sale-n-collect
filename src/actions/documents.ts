"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { getSessionUser, requireSuperadmin } from "@/lib/auth/session";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import { db } from "@/lib/db";
import { attachDocumentChildren, loadDocumentByRoute } from "@/lib/document-detail-load";
import { documentFinancialYearId } from "@/lib/financial-years";
import { measureInvoiceStage } from "@/lib/invoice-performance";
import { nowIso, todayIso } from "@/lib/format";
import { DOCUMENT_META } from "@/lib/nav";
import {
  isDocumentNumberConflict,
  MissingPurchasePostingAccountsError,
  missingPurchasePostingAccountCodes,
  PURCHASE_POSTING_ACCOUNT_CODES,
  PURCHASE_POSTING_ACCOUNT_ISSUE_CODE,
} from "@/lib/document-post-plan";
import { audit, commitDocumentPost, lineTotals, nextNumber, replaceDocumentPost, reverseLedger, reverseStock } from "@/lib/posting";
import { closeCancelledSalesDocumentSafely, linkPostedSalesDocumentSafely } from "@/lib/collections/sales-link";
import { fiscalizeInvoice, processFbrQueue } from "@/lib/fbr";
import { cancelOpenApprovals, gateFiscalize, markApprovalUsed, freshInvoicePermissions, NOT_APPROVED_MESSAGE } from "@/lib/fiscalize-approval";
import { getFbrConfig } from "@/lib/fbr-config";
import { isInvoiceSandboxTest } from "@/lib/fbr-sandbox-access";
import { readProductionLiveAt } from "@/lib/superadmin/platform-company-ops-persist";
import { resolveCompanyForSession } from "@/lib/company-context";
import { validateFbrDocument, validateSandboxScenario, formatValidationErrors, type FbrValidationIssue } from "@/lib/fbr-validation";
import { blankUrdu } from "@/lib/document-line-urdu";
import { basicInvoiceIssues, invoiceForReview, normalizeInvoiceLine } from "@/lib/sale-invoice-input";
import { documentAmountIssues } from "@/lib/document-number-limits";
import { effectiveDocumentTaxOn, isPurchaseInvoiceType, isPurchaseWorkspaceType, lockPurchaseLineTax } from "@/lib/purchase-document-workspace";
import { isSaleWorkspaceType } from "@/lib/sale-document-workspace";
import {
  canRoleDeleteSalesDocuments,
  documentDeleteError,
  isSalesOrPurchasesDocumentType,
  isSandboxDocumentHiddenFrom,
  isSandboxFiscalDeletable,
} from "@/lib/document-delete";
import { invoiceDeleteError, invoiceMutationError, documentMutationError, isSaleFiscalEditorType, isSaleInvoiceType, isSaleReturnType } from "@/lib/sale-invoice-workflow";
import { documentHref } from "@/lib/document-routes";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { mergeSandboxFbrAlignment, normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import {
  ensureCatalogItem,
  findCatalogItemByName,
  resolveExistingCatalogItemId,
} from "@/lib/catalog-items";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import {
  isInvoiceCatalogSyncPaused,
  queuePendingInvoiceCatalogItem,
} from "@/lib/invoice-catalog-sync";
import { setDocumentPrintTemplateId } from "@/lib/invoice-print-template-store";
import { ensureFbrScenarioBuyer } from "@/actions/fbr-scenario-buyers";
import type { PermissionKey } from "@/lib/permissions/catalog";
import {
  documentActionKey,
  documentViewKey,
  PermissionDeniedError,
  saveDocumentPermissionKey,
} from "@/lib/permissions";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import type { SaveDocumentAction } from "@/lib/permissions/document-actions";
import type { ResolvedPermissions } from "@/lib/permissions/types";
import { requireTenantId } from "@/lib/tenant-scope";
import { purchaseImportDraftId } from "@/lib/purchase-import/draft-identity";
import { importModuleOf, isDocumentImportType } from "@/lib/purchase-import/constants";
import { validatePurchaseOrderDraft } from "@/lib/purchase-order-draft-validation";
import type { DocumentWithRelations } from "@/types/database";
import { parseSalesQuotationConfig, salesQuotationDescription, salesQuotationTableTotal } from "@/lib/sales-quotation";
import { validateReceivableForm } from "@/lib/collections/receivable-form";
import { STANDARD_INVOICE_TEMPLATE_ID, isInvoiceTemplateId } from "@/lib/invoice-templates/registry";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { applyPrintedBillTotals } from "@/lib/invoice-templates/utility-bill/server";
import {
  resolveInvoiceTemplateSave,
  standardInvoiceTemplateColumns,
  type InvoiceTemplateSaveResult,
  type TemplateChargeLine,
} from "@/lib/invoice-templates/save";
import {
  loadPartyMeterSnapshot,
  loadTakenBillingPeriods,
  loadUtilityBillConfig,
  utilityBillPartyData,
} from "@/lib/invoice-templates/utility-bill/server";
import {
  isMeterBillTemplateId,
  isBillTemplateId,
  isRentalBillTemplateId,
  serializeBillConfig,
  templateForNewBill,
} from "@/lib/invoice-templates/utility-bill/config";
import { isTemplateGrantedForTenant } from "@/lib/templates/service";
import { scheduleBackground } from "@/lib/schedule-background";
import {
  canUseFastSaveCore,
  reviewDocumentFastCore,
  saveDocumentFastCore,
} from "@/lib/documents/save-document-core";
import type {
  LineInput,
  SaveDocumentInput,
  SaveDocumentResult,
  SavedInvoiceIdentity,
} from "@/lib/documents/save-types";

export type { LineInput, SaveDocumentInput, SaveDocumentResult, SavedInvoiceIdentity };

async function getMiscItemId() {
  return (
    (await db.item.findFirst({ where: { sku: "MISC" } })) ??
    (await db.item.create({
      data: {
        sku: "MISC",
        barcode: "MISC",
        name: "Miscellaneous",
        hsCode: "",
        uomId: (await db.uom.findFirst())?.id || "uom1",
        taxRate: 0,
        saleRate: 0,
        purchaseRate: 0,
        reorderLevel: 0,
      },
    }))
  ).id;
}

async function resolveDocumentLines(
  lines: LineInput[],
  action: string,
  docType?: string,
  scenarioId?: string
) {
  if (!lines.length) throw new Error("Add at least one line item");
  const strict = action !== "draft";
  const isSaleDoc = docType === "sale_invoice" || docType === "sale_invoice_nontax";
  const needsCustomItem = lines.some((line) => !line.itemId || line.itemId === CUSTOM_ITEM_ID);
  const miscId = !isSaleDoc || needsCustomItem ? await getMiscItemId() : "";
  const sandboxScenario = isSaleDoc && scenarioId?.trim() ? scenarioId.trim() : undefined;
  const catalogSyncPaused = isSaleDoc && needsCustomItem && (await isInvoiceCatalogSyncPaused());

  const resolved = [];
  for (const [index, l] of lines.entries()) {
    const description = l.description.trim() || (strict ? "" : `Item ${index + 1}`);
    if (!description) throw new Error("Each line needs an item description before posting");

    let itemId = l.itemId;
    const isCustom = !itemId || itemId === CUSTOM_ITEM_ID;
    const isPlaceholder = /^Item \d+$/.test(description);

    if (isCustom) {
      if (isPlaceholder) {
        itemId = miscId;
      } else if (!isSaleDoc) {
        itemId = await resolveExistingCatalogItemId(
          { itemCode: l.itemCode, description },
          miscId
        );
      } else if (catalogSyncPaused) {
        await queuePendingInvoiceCatalogItem({
          itemCode: l.itemCode,
          description,
          hsCode: l.hsCode,
          rate: l.rate,
          taxRate: l.taxRate,
          ...(blankUrdu(l.descriptionUr) ? { nameUr: blankUrdu(l.descriptionUr) } : {}),
        });
        itemId = (await findCatalogItemByName(description, l.itemCode))?.id ?? miscId;
      } else {
        itemId = (
          await ensureCatalogItem(
            {
              itemCode: l.itemCode,
              hsCode: l.hsCode,
              rate: l.rate,
              taxRate: l.taxRate,
              rateTarget: "sale",
              ...(blankUrdu(l.descriptionUr) ? { nameUr: blankUrdu(l.descriptionUr) } : {}),
            },
            description
          )
        ).id;
      }
    }

    // Scenario defaults are applied in the editor. Preserve the values the user
    // actually reviewed; the fiscal payload separately fixes scenario UOM.
    const base = lockPurchaseLineTax(
      docType,
      isSaleDoc ? normalizeInvoiceLine(l, docType !== "sale_invoice_nontax") : sandboxScenario ? mergeSandboxFbrAlignment(l, sandboxScenario) : l,
    );

    resolved.push({
      ...base,
      itemId,
      itemCode: base.itemCode.trim(),
      description,
      uomCode: base.uomCode.trim() || DEFAULT_LINE_UOM,
      amount: typeof l.valueExSt === "number" ? l.valueExSt : base.qty * base.rate,
      saleType: DOCUMENT_META[docType ?? ""]?.fiscalize ? base.saleType?.trim() || DEFAULT_SALE_TYPE : "",
      hsCode: normalizeFbrHsCode(base.hsCode),
      sroScheduleNo: base.sroScheduleNo?.trim() || "",
      sroItemSerialNo: base.sroItemSerialNo?.trim() || "",
      furtherTax: base.furtherTax || 0,
      extraTax: base.extraTax || 0,
      fedPayable: base.fedPayable ?? 0,
      salesTaxWithheldAtSource: base.salesTaxWithheldAtSource ?? 0,
      fixedNotifiedValueOrRetailPrice: base.fixedNotifiedValueOrRetailPrice ?? base.rate,
      discount: base.discount ?? 0,
      rateId: base.rateId?.trim() || "",
      rateDesc:
        base.rateDesc?.trim() ||
        (base.taxRate != null && base.taxRate !== undefined ? `${base.taxRate}%` : ""),
      descriptionUr: blankUrdu(l.descriptionUr),
    });
  }
  return resolved;
}

/** A sale return must point at a posted, non-cancelled sale invoice for the same customer. */
async function validatedReturnSourceId(form: SaveDocumentInput): Promise<string | null> {
  const sourceId = form.sourceId?.trim();
  if (!sourceId) return null;
  const tenantId = await requireTenantId("Document");
  const source = await db.document.findFirst({ where: { id: sourceId, tenantId } });
  if (
    !source ||
    source.type !== "sale_invoice" ||
    source.status !== "posted" ||
    source.cancelled ||
    source.partyId !== form.partyId
  ) {
    throw new Error("Choose a posted sale invoice for this customer as the original invoice.");
  }
  return source.id;
}

async function preferredDocumentNumber(type: string, preferred?: string) {
  const number = preferred?.trim();
  if (!number) return nextNumber(type);
  const clash = await db.document.findFirst({ where: { type, number } });
  return clash ? nextNumber(type) : number;
}

/**
 * One step of the save path as its own CPU meter (`save:<step>`), CPU audit #7 (P2). Also keeps the
 * development timing log. Labels come from a fixed set of literals, never from document or tenant data.
 */
function stage<T>(name: string, work: () => Promise<T>): Promise<T> {
  return meterCpu(`save:${name}`, () => measureInvoiceStage(name, work));
}

async function saveDocumentImpl(form: SaveDocumentInput): Promise<SaveDocumentResult> {
  if (canUseFastSaveCore(form)) {
    return saveDocumentFastCore(form);
  }
  // The monthly rental bill stays in the ERP: FBR fiscalize, retry and offline posts are refused.
  if (isRentalBillTemplateId(form.invoiceTemplateId) && ["fiscalize", "offline", "retry"].includes(form.action as string)) {
    return { ok: false, message: "The monthly rental bill is not posted to FBR. Post it in the ERP instead." };
  }
  let persistedId: string | undefined;
  let inputsSaved = false;
  try {
    return await saveDocumentInner(form, (id, complete = false) => { persistedId = id; inputsSaved = complete; });
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return { ok: false, message: err.message };
    }
    const message = err instanceof Error ? err.message : "Could not save document";
    const issues = err instanceof MissingPurchasePostingAccountsError
      ? purchasePostingAccountIssues(err.accountCodes)
      : undefined;
    if (persistedId) return persistedInvoiceFailure(persistedId, form.type, message, issues, inputsSaved);
    return { ok: false, message, ...(issues ? { issues } : {}) };
  }
}

function purchasePostingAccountIssues(accountCodes: string[]): FbrValidationIssue[] {
  if (!accountCodes.length) return [];
  return [{
    code: PURCHASE_POSTING_ACCOUNT_ISSUE_CODE,
    field: "accountMappings",
    // The client maps these stable account codes to localized labels.
    message: accountCodes.join(","),
  }];
}

async function missingPurchasePostingAccounts(
  type: string,
  lines: LineInput[],
  taxOn: boolean,
  discount: number,
) {
  if (!isPurchaseInvoiceType(type) || lineTotals(lines, taxOn, discount).grandTotal === 0) return [];
  const accounts = await db.account.findMany({
    where: { code: { in: [...PURCHASE_POSTING_ACCOUNT_CODES] } },
    select: "code",
  });
  return missingPurchasePostingAccountCodes(accounts.map((account) => account.code));
}

/**
 * Sale invoices can be sent to FBR by anyone holding the fiscalize key, or by the staff member
 * whose request an admin approved. Other document types keep the plain permission check.
 * Returns the approval id to consume once FBR accepts the invoice.
 */
async function gateFiscalizeOrPermission(
  userId: string,
  permissions: ResolvedPermissions,
  docType: string,
  action: SaveDocumentAction | "retry",
  documentId?: string,
): Promise<string | null> {
  const isFiscalAction = action === "fiscalize" || action === "offline" || action === "retry";
  if (docType === "sale_invoice" && isFiscalAction) {
    if (documentId) return gateFiscalize({ userId, permissions, documentId });
    const fresh = permissions.isSuperadminBypass ? permissions : await freshInvoicePermissions(userId);
    if (!canApproveSaleInvoices(fresh)) throw new Error(NOT_APPROVED_MESSAGE);
    return null;
  }
  if (action === "retry") {
    guardPermission(saveDocumentPermissionKey(docType, "fiscalize", documentId), permissions);
    return null;
  }
  guardPermission(saveDocumentPermissionKey(docType, action, documentId), permissions);
  return null;
}

/** Sale invoice template for a save: grant, the utility bill's charge line and header values. */
async function resolveSaleInvoiceTemplateForSave(
  form: SaveDocumentInput,
  enforceRequired: boolean,
): Promise<InvoiceTemplateSaveResult> {
  const standard = (): InvoiceTemplateSaveResult => ({
    ok: true,
    columns: standardInvoiceTemplateColumns(),
    meterReading: null,
    line: null,
    issueDate: form.date || "",
    partyUpdates: {},
    billConfig: null,
  });
  if (form.type !== "sale_invoice") return standard();
  // A new bill is created with its replacement template; a saved bill keeps the template it was made with.
  const requestedTemplateId = form.invoiceTemplateId?.trim() || STANDARD_INVOICE_TEMPLATE_ID;
  const templateId = form.id ? requestedTemplateId : templateForNewBill(requestedTemplateId);
  if (!isInvoiceTemplateId(templateId)) return { ok: false, message: "Unknown invoice template.", missing: [] };
  if (templateId === STANDARD_INVOICE_TEMPLATE_ID) {
    // Existing invoices keep their saved type; only a new standard invoice needs the company's grant.
    if (form.id) return standard();
    const grantedTenant = await requireTenantId("Document");
    if (!(await isTemplateGrantedForTenant(grantedTenant, STANDARD_INVOICE_TEMPLATE_ID))) {
      return { ok: false, message: "The standard sale invoice is not enabled for your company.", missing: [] };
    }
    return standard();
  }

  const tenantId = await requireTenantId("Document");
  const partyId = form.partyId?.trim() || "";
  // The meter snapshot only feeds the electricity bill; the rental bill has no meter.
  const meterApplies = isMeterBillTemplateId(templateId);
  const isRental = isRentalBillTemplateId(templateId);
  const [granted, config, partyRow, meter, existingRentalLines] = await Promise.all([
    isTemplateGrantedForTenant(tenantId, templateId),
    loadUtilityBillConfig(tenantId, templateId),
    partyId ? db.party.findFirst({ where: { id: partyId } }) : Promise.resolve(null),
    partyId && meterApplies ? loadPartyMeterSnapshot(partyId, form.id) : Promise.resolve(null),
    form.id && isRental
      ? db.documentLine.findMany({ where: { documentId: form.id }, select: "rate", take: 1 })
      : Promise.resolve([]),
  ]);
  if (!granted) {
    return { ok: false, message: "This invoice template is not enabled for your company.", missing: [] };
  }

  const saved = resolveInvoiceTemplateSave({
    templateId,
    date: form.date || "",
    creationDate: todayIso(),
    values: form.templateInputs ?? {},
    openedKeys: form.openedTemplateInputs ?? [],
    party: utilityBillPartyData(partyRow, meter),
    config,
    enforceRequired,
  });
  // When editing an existing rental bill whose rent was not changed on this save, do not
  // overwrite the client's newer saved monthly rent with the older bill's rate.
  if (saved.ok && isRental && form.id && saved.partyUpdates.monthlyRent !== undefined) {
    const existingRate = Number(existingRentalLines[0]?.rate);
    if (Number.isFinite(existingRate) && Math.abs(saved.partyUpdates.monthlyRent - existingRate) < 0.005) {
      delete saved.partyUpdates.monthlyRent;
    }
  }
  // One bill per customer per month: a month already billed (draft or posted) cannot be billed again.
  if (saved.ok && partyId && saved.columns.billingPeriod) {
    const taken = await loadTakenBillingPeriods(partyId, templateId, form.id);
    const period = saved.columns.billingPeriod.slice(0, 7);
    if (taken.includes(period)) {
      return {
        ok: false,
        message: `This customer already has a bill for ${period}. Choose another billing month or open the existing bill.`,
        missing: ["doc.billingPeriod"],
      };
    }
  }
  return saved;
}

/** The electricity charge line as a line input, so it resolves like any other line. */
function templateChargeLineInput(line: TemplateChargeLine): LineInput {
  return {
    itemId: CUSTOM_ITEM_ID,
    itemCode: "",
    description: line.description,
    hsCode: line.hsCode,
    uomCode: line.uomCode || DEFAULT_LINE_UOM,
    qty: line.qty,
    rate: line.rate,
    taxRate: line.taxRate,
    saleType: DEFAULT_SALE_TYPE,
    valueExSt: line.valueExSt,
    extraTax: line.extraTax,
    furtherTax: line.furtherTax,
  };
}

/** Stores the bill's meter reading and keeps the customer fields typed on the bill. */
async function persistSaleInvoiceTemplateExtras(
  documentId: string,
  partyId: string | undefined,
  result: Extract<InvoiceTemplateSaveResult, { ok: true }>,
  now: string,
) {
  const tenantId = await requireTenantId("Document");
  // Keep the stored reading when this save carries no meter values (e.g. a draft save of a
  // bill whose meter fields were not loaded into the form).
  if (result.meterReading) {
    await db.documentMeterReading.deleteMany({ where: { documentId } });
    await db.documentMeterReading.create({
      data: { tenantId, documentId, ...result.meterReading, createdAt: now },
    });
  }
  const partyData: { tariffCategory?: string; houseNo?: string; monthlyRent?: number } = {};
  if (result.partyUpdates.tariffCategory) partyData.tariffCategory = result.partyUpdates.tariffCategory;
  if (result.partyUpdates.houseNo) partyData.houseNo = result.partyUpdates.houseNo;
  if (result.partyUpdates.monthlyRent !== undefined) partyData.monthlyRent = result.partyUpdates.monthlyRent;
  if (Object.keys(partyData).length && partyId?.trim()) {
    await db.party.update({ where: { id: partyId }, data: partyData });
    revalidatePath("/maintain/clients");
  }
}

async function saveDocumentInner(form: SaveDocumentInput, onPersisted: (id: string, complete?: boolean) => void): Promise<SaveDocumentResult> {
  const { user, permissions } = await requireSessionPermissions();
  const approvalId = await stage("gate", () => gateFiscalizeOrPermission(user.id, permissions, form.type, form.action, form.id));

  if (form.action !== "cancel") {
    const amountIssues = documentAmountIssues({
      ...form,
      taxOn: effectiveDocumentTaxOn(form.type, form.taxOn),
    });
    if (amountIssues.length) {
      return { ok: false, message: formatValidationErrors(amountIssues), issues: amountIssues };
    }
  }

  let importCreationId: string | undefined;
  if (form.sourceImportId) {
    if (form.id || form.action !== "draft") throw new Error("Imports can only create drafts");
    const source = await db.purchaseDocumentImport.findFirst({ where: { id: form.sourceImportId } });
    if (!source || source.documentType !== form.type || !isDocumentImportType(form.type)) throw new Error("Import record not found");
    const importCreateKey = (importModuleOf(form.type) === "sale" ? "sales.import.create" : "purchases.import.create") as PermissionKey;
    guardPermission(importCreateKey, permissions);
    importCreationId = purchaseImportDraftId(source.tenantId, source.id);
    const existing = await db.document.findUnique({ where: { id: importCreationId }, include: { lines: true } }) as DocumentWithRelations | null;
    if (existing) {
      if (existing.type !== form.type) throw new Error("Import draft type does not match");
      onPersisted(existing.id, Boolean(existing.lines?.length));
      if (!existing.lines?.length) throw new Error(`Draft ${existing.number} is still being saved. Open the draft if this persists.`);
      return { ok: true, id: existing.id, type: existing.type, number: existing.number, invoiceTemplateId: existing.invoiceTemplateId?.trim() || STANDARD_INVOICE_TEMPLATE_ID };
    }
    if (source.documentId || source.extractionStatus !== "needs_review") throw new Error("Import is not ready to create a draft");
  }

  if (isSaleInvoiceType(form.type) && form.action === "cancel") {
    if (!form.id) return { ok: false, message: "Save the invoice before cancelling it." };
    return cancelSaleInvoice(form.id);
  }

  const meta = DOCUMENT_META[form.type];
  const taxOn = effectiveDocumentTaxOn(form.type, form.taxOn);
  const strictActions = ["post", "update", "fiscalize", "offline"];

  const fbrConfig = await stage("fbr config", () => getFbrConfig());
  const productionLiveAt = await stage("production live at", () => readProductionLiveAt(fbrConfig.tenantId));
  // Company admin and staff always post production. A saved production token or
  // confirmed production date does the same for every user in the company.
  const invoiceSandboxTest = isInvoiceSandboxTest(permissions, fbrConfig, form.fbrEnvironment, {
    productionLiveAt,
  });
  const effectiveScenarioId = invoiceSandboxTest ? form.scenarioId?.trim() || undefined : undefined;
  const scenarioIdForDb = invoiceSandboxTest ? effectiveScenarioId ?? "" : "";

  if (meta?.partyKind && strictActions.includes(form.action) && !form.partyId?.trim()) {
    return {
      ok: false,
      message:
        meta.partyKind === "customer" ? "Select a customer before posting" : "Select a vendor before posting",
    };
  }

  if (form.type === "sale_quotation") {
    if ((form.quotationConfig?.length ?? 0) > 50_000) return { ok: false, message: "Quotation details are too large." };
    const quotation = parseSalesQuotationConfig(form.quotationConfig);
    if (!form.partyId?.trim()) return { ok: false, message: "Select a customer for this quotation." };
    const tenantId = await requireTenantId("Party");
    const party = await db.party.findFirst({ where: { id: form.partyId, tenantId, kind: "customer" } });
    if (!party) return { ok: false, message: "Select an existing customer for this quotation." };
    const checked = validateReceivableForm({
      partyName: party.name,
      contactPhone: quotation.contactPhone,
      description: salesQuotationDescription(quotation.table),
      amountTotal: salesQuotationTableTotal(quotation.table),
      invoiceDate: form.date,
      dueDate: quotation.dueDate,
      taxId: quotation.taxId,
    });
    if (!checked.ok) return { ok: false, message: checked.issues[0]?.message ?? "Check the quotation details." };
    form.quotationConfig = JSON.stringify({ ...quotation, contactPhone: checked.value.contactPhone, taxId: checked.value.taxId });
  }

  let existingFinancialYear: { fyId?: string | null } | null = null;
  if (form.id) {
    const tenantId = await requireTenantId("Document");
    const formId = form.id;
    const existing = await stage("load existing", () => db.document.findFirst({
      where: { id: formId, tenantId },
    }));
    if (!existing) {
      return { ok: false, message: "Document not found." };
    }
    existingFinancialYear = existing;
    if (existing.type !== form.type) return { ok: false, message: "Document type does not match." };
    const mutationError = isSaleInvoiceType(form.type)
      ? invoiceMutationError(existing, form.action)
      : documentMutationError(existing, form.action);
    if (mutationError) return { ok: false, message: mutationError };
    if (existing.fbrStatus === "fiscalized" && form.action !== "cancel") {
      return {
        ok: false,
        message: "Fiscalized documents cannot be edited. Create a debit note for corrections.",
      };
    }
  }

  if (isSaleInvoiceType(form.type) && strictActions.includes(form.action)) {
    const issues = await stage("save validation", () => saleInvoiceValidationIssues(form, effectiveScenarioId));
    if (issues.length) return { ok: false, message: formatValidationErrors(issues), issues };
  } else if (strictActions.includes(form.action)) {
    const issues = await stage("strict validation", () => documentStrictIssues(form));
    if (issues.length) return { ok: false, message: formatValidationErrors(issues), issues };
  } else if (isPurchaseWorkspaceType(form.type) && form.action === "draft") {
    if (form.type === "purchase_order") {
      const draftIssues = validatePurchaseOrderDraft({
        partyId: form.partyId,
        lines: form.lines,
        discount: form.discount,
        taxOn,
      });
      if (draftIssues.length) {
        return { ok: false, message: formatValidationErrors(draftIssues), issues: draftIssues };
      }
    }
    const issues = await purchaseDraftReferenceIssues(form);
    if (issues.length) return { ok: false, message: formatValidationErrors(issues), issues };
  }

  if (isPurchaseInvoiceType(form.type) && ["post", "update"].includes(form.action)) {
    const missingCodes = await missingPurchasePostingAccounts(form.type, form.lines, taxOn, form.discount || 0);
    const issues = purchasePostingAccountIssues(missingCodes);
    if (issues.length) return { ok: false, message: formatValidationErrors(issues), issues };
  }

  const templateSave = await stage("invoice template", () => resolveSaleInvoiceTemplateForSave(form, strictActions.includes(form.action)));
  if (!templateSave.ok) return { ok: false, message: templateSave.message };
  const linesToResolve = templateSave.line ? [templateChargeLineInput(templateSave.line)] : form.lines;
  const [resolvedLines, fy] = await Promise.all([
    stage("resolve lines", () => resolveDocumentLines(linesToResolve, form.action, form.type, effectiveScenarioId)),
    existingFinancialYear ? Promise.resolve(null) : db.financialYear.findFirst({ where: { isCurrent: true } }),
  ]);
  const headerDiscount = form.discount || 0;
  const totals = lineTotals(resolvedLines, taxOn, headerDiscount);
  const now = nowIso();

  const data = {
    type: form.type,
    date: form.date || todayIso(),
    partyId: form.partyId || null,
    locationId: form.locationId || null,
    posCounterId: null,
    jobId: form.jobId || null,
    poNo: form.poNo || "",
    deliveryChallanNo: form.deliveryChallanNo || "",
    fyId: documentFinancialYearId(existingFinancialYear, fy?.id),
    notes: form.notes || "",
    ...(form.type === "sale_quotation" ? { quotationConfig: form.quotationConfig || "" } : {}),
    discount: headerDiscount,
    taxInclusive: taxOn,
    subtotal: totals.subtotal,
    taxAmount: totals.taxAmount,
    grandTotal: totals.grandTotal,
    // Sandbox: keep/persist the scenario id (undefined leaves it untouched on update).
    // Production: always clear stale sandbox scenario ids; non-fiscal types are always production.
    fbrEnvironment: isSaleFiscalEditorType(form.type) && invoiceSandboxTest ? "sandbox" : "production",
    scenarioId: scenarioIdForDb,
    invoiceRefNo: form.invoiceRefNo?.trim() || "",
    // Sale returns link to the posted invoice they reverse. Clearing the picker clears the link.
    ...(isSaleReturnType(form.type) ? { sourceId: await validatedReturnSourceId(form) } : {}),
    ...templateSave.columns,
    updatedAt: now,
  };

  // A typed invoice number is used as the document number, so it must not already be taken.
  if (!form.id && form.number?.trim()) {
    const requested = form.number.trim();
    const clash = await stage("number clash", () => db.document.findFirst({ where: { type: form.type, number: requested } }));
    if (clash) return { ok: false, message: `Invoice number ${requested} is already used. Enter a different number.` };
  }

  let id = form.id;
  if (!id) {
    const allocatedId = importCreationId || (isSaleInvoiceType(form.type) ? crypto.randomUUID() : undefined);
    if (allocatedId) onPersisted(allocatedId);
    let created: { id: string } | undefined;
    for (let attempt = 0; attempt < 25; attempt++) {
      try {
        const number = await stage("allocate number", () => preferredDocumentNumber(form.type, attempt === 0 ? form.number : undefined));
        created = await stage("persist invoice", () => db.document.create({
          linkImportId: form.sourceImportId,
          data: {
            ...(allocatedId ? { id: allocatedId } : {}),
            ...data,
            number,
            status: "draft",
            fbrStatus: "draft",
            createdAt: now,
            lines: { create: resolvedLines },
          },
        }));
        break;
      } catch (error) {
        // Another request may have persisted the same import identity already.
        if (importCreationId) {
          const existing = await db.document.findUnique({ where: { id: importCreationId }, include: { lines: true } }) as DocumentWithRelations | null;
          if (existing?.type === form.type && existing.lines?.length) return { ok: true, id: existing.id, type: existing.type, number: existing.number, invoiceTemplateId: existing.invoiceTemplateId?.trim() || STANDARD_INVOICE_TEMPLATE_ID };
        }
        if (attempt < 24 && isDocumentNumberConflict(error)) continue;
        throw error;
      }
    }
    if (!created) throw new Error("Could not allocate a unique document number");
    id = created.id;
  } else {
    const tenantId = await requireTenantId("Document");
    const scopedId = id;
    const scoped = await stage("load scoped", () => db.document.findFirst({ where: { id: scopedId, tenantId } }));
    if (!scoped) {
      return { ok: false, message: "Document not found." };
    }
    const mutationError = isSaleInvoiceType(form.type)
      ? invoiceMutationError(scoped, form.action)
      : documentMutationError(scoped, form.action);
    if (mutationError) return { ok: false, message: mutationError };
    if (isSaleInvoiceType(form.type)) onPersisted(id);
    const documentId = id;
    await stage("persist invoice", () => db.document.update({
      where: { id: documentId },
      data: {
        ...data,
        lines: { create: resolvedLines },
      },
    }));
  }

  if (isSaleInvoiceType(form.type) && (templateSave.columns.invoiceTemplateId !== STANDARD_INVOICE_TEMPLATE_ID || form.id)) {
    await stage("template extras", () => persistSaleInvoiceTemplateExtras(id!, form.partyId, templateSave, now));
  }

  onPersisted(id!, true);

  if (form.action === "cancel") {
    await db.document.update({
      where: { id },
      data: { cancelled: true, status: "cancelled", fbrStatus: "cancelled", updatedAt: now },
    });
    await audit("document", id, "cancel");
    await cancelOpenApprovals(id!, "Invoice was cancelled.", user.id);
    await closeCancelledSalesDocumentSafely(id!);
  }

  if (form.action === "post" || form.action === "fiscalize" || form.action === "offline") {
    const current = await stage("load current", () => db.document.findUnique({ where: { id } }));
    if (current && current.status === "draft") {
      // Freeze the electricity bill settings at issue: later edits to bank details, contacts or
      // tariff do not change bills already issued.
      if (templateSave.ok && templateSave.billConfig && !current.billConfigSnapshot) {
        await db.document.update({
          where: { id: id! },
          data: { billConfigSnapshot: serializeBillConfig(templateSave.billConfig) },
        });
      }
      await stage("accounting commit", () => commitDocumentPost(id!, now));
      await stage("collections link", () => linkPostedSalesDocumentSafely(id!, form.type));
      if (form.action === "post") {
        const docType = form.type;
        const postedId = id!;
        scheduleBackground(async () => {
          const { maybeEnqueueDocumentEmail } = await import("@/lib/document-email/automation");
          await maybeEnqueueDocumentEmail({
            documentType: docType,
            documentId: postedId,
            trigger: "on_post",
          });
        });
      }
    }
  }

  if (form.action === "update") {
    const current = await db.document.findUnique({ where: { id } });
    if (!current || current.status !== "posted") {
      return { ok: false, message: "Only posted documents can be updated." };
    }
    if (current.cancelled) {
      return { ok: false, message: "Cancelled documents cannot be updated." };
    }
    if (current.fbrStatus === "fiscalized") {
      return {
        ok: false,
        message: "Fiscalized documents cannot be edited. Create a debit note for corrections.",
      };
    }
    await stage("cancel open approvals", () => cancelOpenApprovals(id!, "Invoice was edited, so the request was cancelled.", user.id));
    await stage("replace accounting entries", () => replaceDocumentPost(id!, now));
    await db.document.update({
      where: { id },
      data: { status: "posted", updatedAt: now },
    });
  }

  if (isSaleInvoiceType(form.type)) {
    await stage("audit", () => audit("document", id, form.action));
    if (meta?.fiscalize) {
      await stage("print template", () => setDocumentPrintTemplateId(id, form.printFormatId?.trim() || null));
    }
  }

  if (form.action === "fiscalize" || form.action === "offline") {
    const draftDoc = (await stage("load fiscal draft", () => db.document.findUnique({
      where: { id: id! },
      include: { lines: true },
    }))) as import("@/types/database").DocumentWithRelations | null;
    if (draftDoc && meta?.fiscalize) {
      let party = draftDoc.partyId ? await db.party.findUnique({ where: { id: draftDoc.partyId } }) : null;
      if (invoiceSandboxTest && draftDoc.scenarioId?.trim() && !draftDoc.partyId) {
        const buyer = await ensureFbrScenarioBuyer(draftDoc.scenarioId);
        await db.document.update({
          where: { id: id! },
          data: { partyId: buyer.id, updatedAt: nowIso() },
        });
        party = await db.party.findUnique({ where: { id: buyer.id } });
      }
      const company = await resolveCompanyForSession();
      const docForFbrValidation =
        invoiceSandboxTest && !isSaleInvoiceType(form.type) && draftDoc.scenarioId?.trim()
          ? {
              ...draftDoc,
              lines: draftDoc.lines.map((line) =>
                mergeSandboxFbrAlignment(line, draftDoc.scenarioId)
              ),
            }
          : draftDoc;
      const issues = [
        ...validateFbrDocument(docForFbrValidation, party, {
          company,
          isDebitNote: form.type === "sale_return",
        }),
        ...(invoiceSandboxTest
          ? validateSandboxScenario(draftDoc.scenarioId, party, company?.ntn)
          : []),
      ];
      if (issues.length) return persistedInvoiceFailure(id!, form.type, formatValidationErrors(issues), issues);
    }
  }

  if (form.action === "fiscalize" || form.action === "offline") {
    const mode = form.action === "offline" ? "offline" : "online";
    const fbrResult = await stage("FBR submission", () => fiscalizeInvoice(id!, mode));
    if (fbrResult.status === "failed") {
      return persistedInvoiceFailure(id!, form.type, fbrResult.message || "FBR rejected the invoice. Check its FBR history.");
    }
    if (fbrResult.status === "fiscalized") await markApprovalUsed(approvalId, user.id);
  }

  if (form.action === "convert" && form.convertTo) {
    const converted = await convertSaleDocument(id!, form.convertTo);
    if (!converted.ok) return { ok: false, message: converted.message };
    return converted;
  }

  if (!isSaleInvoiceType(form.type)) await audit("document", id, form.action);

  // Non-fiscal sale documents (order, challan, quotation) keep their own print template choice too.
  if ((meta?.fiscalize && !isSaleInvoiceType(form.type)) || isSaleWorkspaceType(form.type)) {
    await setDocumentPrintTemplateId(id, form.printFormatId?.trim() || null);
  }

  const saved = await stage("final read", () => db.document.findUnique({ where: { id } }));
  if (!form.skipRevalidate) {
    if (form.action !== "draft") {
      revalidatePath("/");
      revalidatePath("/maintain/items");
      revalidatePath("/add-inventory");
      revalidatePath("/add-inventory/view");
    }
    revalidatePath(`/docs/${form.type}`);
    if (saved) revalidatePath(documentHref(form.type, saved));
  }
  const invoiceTemplateId = form.invoiceTemplateId?.trim() || STANDARD_INVOICE_TEMPLATE_ID;
  return { ok: true, id, type: form.type, number: saved?.number ?? "", invoiceTemplateId };
}

async function documentStrictIssues(form: SaveDocumentInput): Promise<FbrValidationIssue[]> {
  const meta = DOCUMENT_META[form.type];
  const issues = basicInvoiceIssues(form).map((issue) => {
    if (issue.field === "partyId" && meta?.partyKind === "vendor") {
      return { ...issue, message: "Select a vendor before posting." };
    }
    if (issue.field === "date") return { ...issue, message: "Choose a document date." };
    return issue;
  });
  if (meta?.partyKind && form.partyId?.trim() && !issues.some((issue) => issue.field === "partyId")) {
    const tenantId = await requireTenantId("Party");
    const party = await db.party.findFirst({ where: { id: form.partyId, tenantId, kind: meta.partyKind } });
    if (!party) {
      issues.push({
        code: "required",
        field: "partyId",
        message:
          meta.partyKind === "vendor"
            ? "Select an existing vendor before posting."
            : "Select an existing customer before posting.",
      });
    }
  }
  if (isPurchaseWorkspaceType(form.type)) {
    issues.push(...(await purchaseCatalogAndLocationIssues(form)));
  }
  return issues;
}

async function purchaseDraftReferenceIssues(form: SaveDocumentInput): Promise<FbrValidationIssue[]> {
  const issues = await purchaseCatalogAndLocationIssues(form);
  if (!form.partyId?.trim()) return issues;
  const tenantId = await requireTenantId("Party");
  const party = await db.party.findFirst({ where: { id: form.partyId, tenantId, kind: "vendor" } });
  if (!party) {
    issues.push({
      code: "required",
      field: "partyId",
      message:
        form.type === "purchase_order"
          ? "Select an existing vendor before saving this Purchase Order draft."
          : "Select an existing vendor before posting.",
    });
  }
  return issues;
}

async function purchaseCatalogAndLocationIssues(form: SaveDocumentInput): Promise<FbrValidationIssue[]> {
  const issues: FbrValidationIssue[] = [];
  const tenantId = await requireTenantId("Document");
  if (form.locationId?.trim()) {
    const location = await db.location.findFirst({ where: { id: form.locationId, tenantId } });
    if (!location) {
      issues.push({ code: "required", field: "locationId", message: "Select a location in this company." });
    }
  }
  const itemIds = [
    ...new Set(form.lines.map((line) => line.itemId).filter((id) => id && id !== CUSTOM_ITEM_ID)),
  ];
  if (itemIds.length) {
    const items = await db.item.findMany({ where: { id: { in: itemIds }, tenantId } });
    if (items.length !== itemIds.length) {
      issues.push({ code: "invalid", field: "lines", message: "Select catalog items from this company." });
    }
  }
  return issues;
}

async function saleInvoiceValidationIssues(form: SaveDocumentInput, scenarioId?: string): Promise<FbrValidationIssue[]> {
  if (isBillTemplateId(form.invoiceTemplateId)) {
    // The bill's charge line is built from its inputs and has no line editor. Its own rules
    // report what is missing, so the generic "Line 1" checks are skipped for it.
    const billIssues = basicInvoiceIssues(form).filter((issue) => issue.lineIndex === undefined);
    if (isRentalBillTemplateId(form.invoiceTemplateId)) {
      if (!((form.lines[0]?.rate ?? 0) > 0)) {
        billIssues.push({ code: "invalid", field: "lines.rate", message: "Enter the monthly rent amount." });
      }
    } else {
      const quantity = form.lines[0]?.qty ?? 0;
      if (!(quantity > 0)) {
        billIssues.push({
          code: "invalid",
          field: "meter.currentReading",
          message: "Enter the previous and current meter readings. Consumed units must be more than zero.",
        });
      }
    }
    if (billIssues.length) return billIssues;
  }
  const issues = basicInvoiceIssues(form);
  if (issues.length) return issues;
  const tenantId = await requireTenantId("Party");
  const party = await db.party.findFirst({ where: { id: form.partyId!, tenantId, kind: "customer" } });
  if (!party) return [{ code: "required", field: "partyId", message: "Select an existing customer before posting." }];
  if (
    isSaleReturnType(form.type) &&
    (form.action === "post" || form.action === "update") &&
    !form.invoiceRefNo?.trim()
  ) {
    return [{ code: "0029", field: "invoiceRefNo", message: "Debit note requires original FBR invoice number." }];
  }
  if (form.action !== "fiscalize" && form.action !== "offline") return [];
  const company = await resolveCompanyForSession();
  return validateFbrDocument(invoiceForReview({ ...form, lines: form.lines.map((line) => normalizeInvoiceLine(line, form.type !== "sale_invoice_nontax")) }, scenarioId), party, {
    company,
    isDebitNote: isSaleReturnType(form.type),
  });
}

export async function reviewPurchaseDocument(
  form: SaveDocumentInput,
): Promise<{ ok: boolean; issues: FbrValidationIssue[]; message?: string }> {
  if (process.env.VITEST !== "true") {
    return reviewDocumentFastCore(form, "purchase_document");
  }
  try {
    if (!isPurchaseWorkspaceType(form.type)) throw new Error("This review is available for purchase documents only.");
    const { permissions } = await requireSessionPermissions();
    guardPermission(saveDocumentPermissionKey(form.type, form.action, form.id), permissions);
    const issues = await documentStrictIssues(form);
    const missingCodes = await missingPurchasePostingAccounts(
      form.type,
      form.lines,
      effectiveDocumentTaxOn(form.type, form.taxOn),
      form.discount || 0,
    );
    issues.push(...purchasePostingAccountIssues(missingCodes));
    return { ok: !issues.length, issues, message: issues.length ? formatValidationErrors(issues) : undefined };
  } catch (error) {
    return { ok: false, issues: [], message: error instanceof Error ? error.message : "Could not review document." };
  }
}

export async function reviewSaleDocument(
  form: SaveDocumentInput,
): Promise<{ ok: boolean; issues: FbrValidationIssue[]; message?: string }> {
  if (process.env.VITEST !== "true") {
    return reviewDocumentFastCore(form, "sale_document");
  }
  try {
    if (!isSaleWorkspaceType(form.type)) throw new Error("This review is available for sales documents only.");
    const { permissions } = await requireSessionPermissions();
    guardPermission(saveDocumentPermissionKey(form.type, form.action, form.id), permissions);
    const issues = basicInvoiceIssues(form).map((issue) => {
      if (issue.field === "partyId") {
        return { ...issue, message: "Select a customer before posting." };
      }
      if (issue.field === "date") {
        return { ...issue, message: "Choose a document date." };
      }
      return issue;
    });
    return { ok: !issues.length, issues, message: issues.length ? formatValidationErrors(issues) : undefined };
  } catch (error) {
    return { ok: false, issues: [], message: error instanceof Error ? error.message : "Could not review document." };
  }
}

export async function reviewSaleInvoice(form: SaveDocumentInput): Promise<{ ok: boolean; issues: FbrValidationIssue[]; message?: string }> {
  if (process.env.VITEST !== "true") {
    return reviewDocumentFastCore(form, "sale_invoice");
  }
  try {
    if (!isSaleFiscalEditorType(form.type)) throw new Error("This review is available for sale invoices only.");
    const { permissions } = await requireSessionPermissions();
    guardPermission(saveDocumentPermissionKey(form.type, form.action, form.id), permissions);
    if (form.id) {
      const tenantId = await requireTenantId("Document");
      const doc = await db.document.findFirst({ where: { id: form.id, tenantId } });
      if (!doc || doc.type !== form.type) throw new Error("Invoice not found.");
      const error = invoiceMutationError(doc, form.action);
      if (error) throw new Error(error);
    }
    const fbrConfig = await getFbrConfig();
    const productionLiveAt = await readProductionLiveAt(fbrConfig.tenantId);
    const scenarioForReview = isInvoiceSandboxTest(permissions, fbrConfig, form.fbrEnvironment, {
      productionLiveAt,
    })
      ? form.scenarioId
      : undefined;
    const issues = await saleInvoiceValidationIssues(form, scenarioForReview);
    return { ok: !issues.length, issues };
  } catch (error) {
    return { ok: false, issues: [], message: error instanceof Error ? error.message : "Could not review invoice." };
  }
}

async function refreshSavedInvoice(id: string, type: string) {
  const doc = await db.document.findUnique({ where: { id } });
  revalidatePath("/");
  revalidatePath(`/docs/${type}`);
  if (doc) revalidatePath(documentHref(type, doc));
  return doc ? { id: doc.id, type: doc.type, number: doc.number, status: doc.status, fbrStatus: doc.fbrStatus } : undefined;
}

async function persistedInvoiceFailure(id: string, type: string, message: string, issues?: FbrValidationIssue[], inputsSaved = true): Promise<SaveDocumentResult> {
  const document = await refreshSavedInvoice(id, type);
  return { ok: false, message, inputsSaved, ...(issues ? { issues } : {}), ...(document ? { document } : {}) };
}

async function submitSaleInvoiceToFbrImpl(id: string, mode: "online" | "retry" | "offline" = "online"): Promise<SaveDocumentResult> {
  let type: string | undefined;
  try {
    const { user, permissions } = await requireSessionPermissions();
    const tenantId = await requireTenantId("Document");
    const doc = await db.document.findFirst({ where: { id, tenantId } });
    if (!doc || !isSaleFiscalEditorType(doc.type)) throw new Error("Invoice not found.");
    const approvalId = await gateFiscalizeOrPermission(user.id, permissions, doc.type, mode === "offline" ? "offline" : "fiscalize", id);
    const error = invoiceMutationError(doc, "submit");
    if (error) throw new Error(error);
    if (doc.status !== "posted") throw new Error("Post this invoice before sending it to FBR.");
    type = doc.type;
    const result = await fiscalizeInvoice(id, mode);
    if (result.status === "failed") return persistedInvoiceFailure(id, type, result.message || "FBR submission failed.");
    if (result.status === "fiscalized") await markApprovalUsed(approvalId, user.id);
    await audit("document", id, mode === "offline" ? "offline" : "fiscalize");
    await refreshSavedInvoice(id, type);
    return { ok: true, id, type, number: doc.number };
  } catch (error) {
    const message = error instanceof Error ? error.message : "FBR submission failed.";
    return type ? persistedInvoiceFailure(id, type, message) : { ok: false, message };
  }
}

export async function cancelSaleInvoice(id: string): Promise<SaveDocumentResult> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    const tenantId = await requireTenantId("Document");
    const doc = await db.document.findFirst({ where: { id, tenantId } });
    if (!doc || !isSaleInvoiceType(doc.type)) throw new Error("Invoice not found.");
    guardPermission(saveDocumentPermissionKey(doc.type, "cancel", id), permissions);
    const error = invoiceMutationError(doc, "cancel");
    if (error) throw new Error(error);
    await db.document.update({ where: { id }, data: { cancelled: true, status: "cancelled", fbrStatus: "cancelled", updatedAt: nowIso() } });
    await audit("document", id, "cancel");
    await cancelOpenApprovals(id, "Invoice was cancelled.", user.id);
    await closeCancelledSalesDocumentSafely(id);
    await refreshSavedInvoice(id, doc.type);
    return { ok: true, id, type: doc.type, number: doc.number };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not cancel invoice." };
  }
}

export type DeleteDraftDocumentResult = { ok: true; number: string; type: string } | { ok: false; message: string };

export type DeleteSaleInvoiceResult = { ok: true; number: string } | { ok: false; message: string };

export type ConvertSaleDocumentResult =
  | { ok: true; id: string; type: string; number: string }
  | { ok: false; message: string; existing?: { id: string; number: string } };

/**
 * Creates the next document in a sales chain (quotation → order → delivery challan → invoice) from a saved source.
 * Only the mapping in DOCUMENT_META.convertTo is allowed. Lines come from the database, not the form.
 * A second conversion of the same source needs `allowDuplicate` after the user confirms.
 */
async function convertSaleDocumentImpl(
  sourceId: string,
  convertTo: string,
  options?: { allowDuplicate?: boolean },
): Promise<ConvertSaleDocumentResult> {
  const { permissions } = await requireSessionPermissions();
  const src = (await db.document.findUnique({ where: { id: sourceId }, include: { lines: true } })) as DocumentWithRelations | null;
  if (!src) return { ok: false, message: "Save the document before converting it." };
  guardPermission(documentActionKey(src.type, "convert"), permissions);
  guardPermission(documentActionKey(convertTo, "draft-create"), permissions);
  if (DOCUMENT_META[src.type]?.convertTo !== convertTo) {
    return { ok: false, message: "This document cannot be converted to that type." };
  }
  if (src.cancelled) return { ok: false, message: "Cancelled documents cannot be converted." };
  if (!options?.allowDuplicate) {
    const children = await db.document.findMany({ where: { sourceId: src.id, type: convertTo } });
    const existing = children.find((child) => !child.cancelled);
    if (existing) {
      return {
        ok: false,
        message: `${existing.number} already exists for this document.`,
        existing: { id: existing.id, number: existing.number },
      };
    }
  }
  const now = nowIso();
  const converted = await db.document.create({
    data: {
      type: convertTo,
      number: await nextNumber(convertTo),
      date: todayIso(),
      partyId: src.partyId,
      locationId: src.locationId,
      sourceId: src.id,
      poNo: src.type === "purchase_order" ? src.number : src.poNo || "",
      deliveryChallanNo: src.type === "delivery_challan" ? src.number : src.deliveryChallanNo || "",
      fyId: src.fyId,
      fbrEnvironment: "production",
      taxInclusive: src.taxInclusive,
      notes: `Converted from ${src.number}`,
      subtotal: src.subtotal,
      taxAmount: src.taxAmount,
      discount: src.discount,
      grandTotal: src.grandTotal,
      createdAt: now,
      updatedAt: now,
      lines: {
        create: src.lines.map((l) => ({
          itemId: l.itemId,
          itemCode: l.itemCode || "",
          description: l.description,
          descriptionUr: blankUrdu(l.descriptionUr),
          uomCode: l.uomCode || DEFAULT_LINE_UOM,
          qty: l.qty,
          rate: l.rate,
          taxRate: l.taxRate,
          hsCode: l.hsCode,
          amount: l.amount,
          saleType: l.saleType,
          sroScheduleNo: l.sroScheduleNo,
          sroItemSerialNo: l.sroItemSerialNo,
          furtherTax: l.furtherTax,
          extraTax: l.extraTax,
          fedPayable: l.fedPayable,
          salesTaxWithheldAtSource: l.salesTaxWithheldAtSource,
          fixedNotifiedValueOrRetailPrice: l.fixedNotifiedValueOrRetailPrice,
          discount: l.discount,
          rateId: l.rateId,
          rateDesc: l.rateDesc,
        })),
      },
    },
  });
  revalidatePath("/");
  return { ok: true, id: converted.id, type: convertTo, number: converted.number };
}

async function purgeDraftDocumentRecord(doc: { id: string; number: string; type: string }) {
  const id = doc.id;
  await Promise.all([
    db.fbrSubmissionLog.deleteMany({ where: { invoiceId: id } }),
    db.documentEmailLog.deleteMany({ where: { documentId: id } }),
    reverseStock(id),
    reverseLedger(id),
    db.documentLine.deleteMany({ where: { documentId: id } }),
    setDocumentPrintTemplateId(id, null),
  ]);
  await db.document.deleteMany({ where: { id } });
  await audit("document", id, "delete", { number: doc.number, type: doc.type });
}

export async function deleteDraftDocument(id: string): Promise<DeleteDraftDocumentResult> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    if (!canRoleDeleteSalesDocuments(user.role)) {
      throw new Error("Only a company admin or superadmin can delete documents.");
    }
    const tenantId = await requireTenantId("Document");
    const doc = await db.document.findFirst({ where: { id, tenantId } });
    if (!doc || !isSalesOrPurchasesDocumentType(doc.type)) {
      throw new Error("Document not found.");
    }
    guardPermission(documentActionKey(doc.type, "delete"), permissions);
    const deleteState = {
      ...doc,
      sandboxFiscalDeletable: isSandboxFiscalDeletable(doc, user.role),
    };
    const error = isSaleInvoiceType(doc.type) ? invoiceDeleteError(deleteState) : documentDeleteError(deleteState);
    if (error) throw new Error(error);
    // A document that was converted from, or is reversed by a return, keeps its links intact.
    const linked = await db.document.findMany({ where: { sourceId: doc.id } });
    if (linked.some((child) => !child.cancelled)) {
      throw new Error(`${doc.number} has linked documents. Delete or cancel them first.`);
    }
    await purgeDraftDocumentRecord(doc);
    revalidatePath("/");
    revalidatePath(`/docs/${doc.type}`);
    return { ok: true, number: doc.number, type: doc.type };
  } catch (error) {
    if (error instanceof PermissionDeniedError) {
      return { ok: false, message: error.message };
    }
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not delete document.",
    };
  }
}

/** @deprecated Use deleteDraftDocument */
export async function deleteSaleInvoice(id: string): Promise<DeleteSaleInvoiceResult> {
  const result = await deleteDraftDocument(id);
  if (!result.ok) return result;
  return { ok: true, number: result.number };
}

export type LineExportPurgeResult = {
  deletedCount: number;
  skippedCount: number;
};

/** Purge documents after line CSV export; skips ineligible rows (e.g. fiscalized). */
export async function purgeDocumentsAfterLineExport(documentIds: string[]): Promise<LineExportPurgeResult> {
  const { permissions } = await requireSessionPermissions();
  const tenantId = await requireTenantId("Document");
  const typesToRevalidate = new Set<string>();
  let deletedCount = 0;
  let skippedCount = 0;

  for (const id of documentIds) {
    const doc = await db.document.findFirst({ where: { id, tenantId } });
    if (!doc || !isSalesOrPurchasesDocumentType(doc.type)) {
      skippedCount += 1;
      continue;
    }
    try {
      guardPermission(documentActionKey(doc.type, "delete"), permissions);
    } catch {
      skippedCount += 1;
      continue;
    }
    const error = isSaleInvoiceType(doc.type) ? invoiceDeleteError(doc) : documentDeleteError(doc);
    if (error) {
      skippedCount += 1;
      continue;
    }
    await purgeDraftDocumentRecord(doc);
    deletedCount += 1;
    typesToRevalidate.add(doc.type);
  }

  if (deletedCount > 0) {
    revalidatePath("/");
    for (const docType of typesToRevalidate) {
      revalidatePath(`/docs/${docType}`);
    }
  }

  return { deletedCount, skippedCount };
}

export async function retryFbr(id: string) {
  const { user, permissions } = await requireSessionPermissions();
  const doc = await db.document.findFirst({ where: { id } });
  if (!doc) throw new Error("Document not found");
  const approvalId = await gateFiscalizeOrPermission(user.id, permissions, doc.type, "retry", id);
  const r = await fiscalizeInvoice(id, "retry");
  if (r.status === "fiscalized") await markApprovalUsed(approvalId, user.id);
  revalidatePath("/");
  return r;
}

export async function runFbrQueue() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.fbr.update" as PermissionKey, permissions);
  await processFbrQueue();
  revalidatePath("/");
}

export async function listDocuments(type: string) {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey(type), permissions);
  const docs = await db.document.findMany({
    where: { type },
    orderBy: { createdAt: "desc" },
    select: type === "sale_quotation"
      ? "id,number,date,status,fbrStatus,fbrEnvironment,grandTotal,cancelled,partyId,quotationConfig"
      : type === "sale_invoice"
        ? "id,number,date,status,fbrStatus,fbrEnvironment,grandTotal,totalPayable,cancelled,partyId,invoiceTemplateId"
        : "id,number,date,status,fbrStatus,fbrEnvironment,grandTotal,cancelled,partyId",
  });

  const seen = new Set<string>();
  return docs.filter((doc) => {
    if (isSandboxDocumentHiddenFrom({ ...doc, type }, user.role)) return false;
    if (seen.has(doc.number)) return false;
    seen.add(doc.number);
    return true;
  });
}

export type DocumentListRow = {
  id: string;
  number: string;
  date: string;
  status: string;
  fbrStatus: string;
  grandTotal: number;
  cancelled: boolean;
  partyName: string;
  /** Party phone, used only to seed the client avatar. */
  partyPhone?: string | null;
  dueDate?: string;
  /** True when the viewer is a company admin and this is a sandbox-fiscalized invoice. */
  sandboxFiscalDeletable?: boolean;
  /** Sale invoice template id (e.g. Monthly Rental Bill is ERP-only and never fiscalized). */
  invoiceTemplateId?: string | null;
};

const LIST_HEADER_PAGE = 1000;

type ListHeaderDoc = {
  id: string;
  number: string;
  date: string;
  status: string;
  fbrStatus: string;
  fbrEnvironment?: string | null;
  grandTotal: number;
  totalPayable?: number | null;
  cancelled: boolean;
  partyId: string | null;
  quotationConfig?: string;
  invoiceTemplateId?: string | null;
};

async function assembleDocumentListRows(docs: ListHeaderDoc[]): Promise<DocumentListRow[]> {
  // Bills show the total their printed copy shows (in memory; the stored total is not changed).
  await applyPrintedBillTotals(docs);
  const partyIds = [...new Set(docs.map((d) => d.partyId).filter(Boolean))] as string[];
  const parties = partyIds.length
    ? await db.party.findMany({ where: { id: { in: partyIds } }, select: "id,name,phone" })
    : [];
  const partyMap = new Map(parties.map((p) => [p.id, p.name]));
  const phoneMap = new Map(parties.map((p) => [p.id, (p as { phone?: string | null }).phone ?? null]));
  const role = (await getSessionUser())?.role;

  return docs.map((d) => ({
    id: d.id,
    number: d.number,
    date: d.date,
    status: d.cancelled ? "cancelled" : d.status,
    fbrStatus: d.fbrStatus,
    // A bill's list total is the amount it asks for (its total payable), not the FBR sales value.
    grandTotal: documentPayableAmount(d),
    cancelled: d.cancelled,
    partyName: partyMap.get(d.partyId || "") || "—",
    partyPhone: phoneMap.get(d.partyId || "") ?? null,
    ...(isSandboxFiscalDeletable(d, role) ? { sandboxFiscalDeletable: true } : {}),
    ...(d.invoiceTemplateId ? { invoiceTemplateId: d.invoiceTemplateId } : {}),
    ...(d.quotationConfig ? { dueDate: (() => { try { return (JSON.parse(d.quotationConfig) as { dueDate?: string }).dueDate || ""; } catch { return ""; } })() } : {}),
  }));
}

async function listDocumentRowsImpl(type: string): Promise<DocumentListRow[]> {
  return assembleDocumentListRows(await listDocuments(type));
}

/** Superadmin company tab: this tenant's invoices, without switching the acting company first. */
export async function listDocumentRowsForTenant(type: string, tenantId: string): Promise<DocumentListRow[]> {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) return [];

  return runUnscoped(async () => {
    const docs: ListHeaderDoc[] = [];
    for (let from = 0; from < 20000; from += LIST_HEADER_PAGE) {
      const batch = await db.document.findMany({
        where: { type, tenantId: target },
        orderBy: { createdAt: "desc" },
        select: type === "sale_invoice"
          ? "id,number,date,status,fbrStatus,grandTotal,totalPayable,cancelled,partyId,invoiceTemplateId"
          : "id,number,date,status,fbrStatus,grandTotal,cancelled,partyId",
        range: { from, to: from + LIST_HEADER_PAGE - 1 },
      });
      docs.push(...batch);
      if (batch.length < LIST_HEADER_PAGE) break;
    }

    const seen = new Set<string>();
    const unique = docs.filter((doc) => {
      if (seen.has(doc.number)) return false;
      seen.add(doc.number);
      return true;
    });
    return assembleDocumentListRows(unique);
  });
}

export async function getDocument(id: string) {
  const { user, permissions } = await requireSessionPermissions();
  const doc = await db.document.findFirst({ where: { id } });
  if (!doc) return null;
  guardPermission(documentViewKey(doc.type), permissions);
  if (isSandboxDocumentHiddenFrom(doc, user.role)) return null;
  return attachDocumentChildren(doc);
}

/** Resolve a document from URL ref (invoice number or legacy UUID). */
export async function getDocumentByRoute(type: string, ref: string) {
  return loadDocumentByRoute(type, ref);
}

export async function saveDocument(...args: Parameters<typeof saveDocumentImpl>): ReturnType<typeof saveDocumentImpl> {
  return meterCpu("action:documents.saveDocument", () => saveDocumentImpl(...args));
}

export async function submitSaleInvoiceToFbr(...args: Parameters<typeof submitSaleInvoiceToFbrImpl>): ReturnType<typeof submitSaleInvoiceToFbrImpl> {
  return meterCpu("action:documents.submitSaleInvoiceToFbr", () => submitSaleInvoiceToFbrImpl(...args));
}

export async function convertSaleDocument(...args: Parameters<typeof convertSaleDocumentImpl>): ReturnType<typeof convertSaleDocumentImpl> {
  return meterCpu("action:documents.convertSaleDocument", () => convertSaleDocumentImpl(...args));
}

export async function listDocumentRows(...args: Parameters<typeof listDocumentRowsImpl>): ReturnType<typeof listDocumentRowsImpl> {
  return meterCpu("action:documents.listDocumentRows", () => listDocumentRowsImpl(...args));
}
