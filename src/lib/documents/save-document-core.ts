import "server-only";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { meterCpu } from "@/lib/cpu-meter";
import { measureInvoiceStage } from "@/lib/invoice-performance";
import { db } from "@/lib/db";
import { readCookieSessionPointer } from "@/lib/auth/request-session";
import { isSuperadmin } from "@/lib/auth/roles";
import { currentSystemActor } from "@/lib/system-context";
import { ACTING_TENANT_COOKIE, TenantScopeError } from "@/lib/tenant-scope";
import { computePermissionsFromRows, type PolicyRow } from "@/lib/permissions/resolve";
import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import {
  documentViewKey,
  hasPermission,
  PermissionDeniedError,
  saveDocumentPermissionKey,
} from "@/lib/permissions";
import type { PermissionKey } from "@/lib/permissions/catalog";
import type { ResolvedPermissions } from "@/lib/permissions/types";
import { guardPermission } from "@/lib/permissions/session-guard";
import { markApprovalUsed, NOT_APPROVED_MESSAGE } from "@/lib/fiscalize-approval";
import { documentFinancialYearId } from "@/lib/financial-years";
import { nowIso, todayIso } from "@/lib/format";
import { DOCUMENT_META, PREFIX } from "@/lib/nav";
import {
  MissingPurchasePostingAccountsError,
  missingPurchasePostingAccountCodes,
  PURCHASE_POSTING_ACCOUNT_ISSUE_CODE,
} from "@/lib/document-post-plan";
import { lineTotals, planPostFromContext } from "@/lib/posting";
import { isFeedableSalesType, parseSalesFeed, salesFeedIncludes } from "@/lib/collections/sales-feed";
import { parseCollectionsPrefixes } from "@/lib/collections/settings";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { fiscalizeInvoice, type FiscalizePreloadedContext } from "@/lib/fbr";
import { resolveFbrConfigFromRows } from "@/lib/fbr-config";
import { isInvoiceSandboxTest } from "@/lib/fbr-sandbox-access";
import { parseProductionLiveAtFromRaw } from "@/lib/superadmin/platform-company-ops-persist";
import {
  formatValidationErrors,
  validateFbrDocument,
  validateSandboxScenario,
  type FbrValidationIssue,
} from "@/lib/fbr-validation";
import { blankUrdu } from "@/lib/document-line-urdu";
import { basicInvoiceIssues, invoiceForReview, normalizeInvoiceLine } from "@/lib/sale-invoice-input";
import { documentAmountIssues } from "@/lib/document-number-limits";
import {
  effectiveDocumentTaxOn,
  isPurchaseInvoiceType,
  isPurchaseWorkspaceType,
  lockPurchaseLineTax,
} from "@/lib/purchase-document-workspace";
import { isSaleWorkspaceType } from "@/lib/sale-document-workspace";
import {
  documentMutationError,
  invoiceMutationError,
  isSaleFiscalEditorType,
  isSaleInvoiceType,
  isSaleReturnType,
} from "@/lib/sale-invoice-workflow";
import { documentHref } from "@/lib/document-routes";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { mergeSandboxFbrAlignment, normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import {
  ensureCatalogItem,
  findCatalogItemByName,
  resolveExistingCatalogItemId,
} from "@/lib/catalog-items";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import { queuePendingInvoiceCatalogItem } from "@/lib/invoice-catalog-sync";
import { ensureFbrScenarioBuyer } from "@/actions/fbr-scenario-buyers";
import { validatePurchaseOrderDraft } from "@/lib/purchase-order-draft-validation";
import {
  parseSalesQuotationConfig,
  salesQuotationDescription,
  salesQuotationTableTotal,
} from "@/lib/sales-quotation";
import { validateReceivableForm } from "@/lib/collections/receivable-form";
import { isInvoiceTemplateId, STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import {
  resolveInvoiceTemplateSave,
  standardInvoiceTemplateColumns,
  type InvoiceTemplateSaveResult,
  type TemplateChargeLine,
} from "@/lib/invoice-templates/save";
import { loadPartyMeterSnapshot, utilityBillPartyData } from "@/lib/invoice-templates/utility-bill/server";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import {
  isMeterBillTemplateId,
  isBillTemplateId,
  isRentalBillTemplateId,
  serializeBillConfig,
  templateForNewBill,
  UTILITY_BILL_TEMPLATE_ID,
  utilityBillConfigFrom,
} from "@/lib/invoice-templates/utility-bill/config";
import { getCanonicalSeedTemplate, isGrantedByDefaultPolicy } from "@/lib/templates/catalog";
import { scheduleBackground } from "@/lib/schedule-background";
import { notify } from "@/lib/notifications";
import type { PreloadedHsUomCache } from "@/lib/fbr-hs-uom";
import type {
  Company,
  Document,
  DocumentLine,
  DocumentWithRelations,
  FbrConfig,
  FiscalizeApproval,
  Party,
  PlatformTemplate,
  TenantTemplateConfig,
} from "@/types/database";
import type {
  LineInput,
  ReviewDocumentResult,
  SavedInvoiceIdentity,
  SaveDocumentInput,
  SaveDocumentResult,
} from "@/lib/documents/save-types";

const STRICT_ACTIONS = new Set(["post", "update", "fiscalize", "offline"]);

type SaveContextUser = {
  id: string;
  role: string;
  tenantId: string;
  active?: boolean;
  sessionVersion?: number;
  name?: string;
  email?: string;
};

type SaveContextChildDoc = {
  id: string;
  type: string;
  status: string;
  cancelled: boolean;
};

/** The customer's meter for a meter bill (electricity or backup). The context RPC does not include it. */
async function loadMeterSnapshotFor(form: { partyId?: string; id?: string; invoiceTemplateId?: string }) {
  const partyId = form.partyId?.trim() || "";
  if (!partyId || !isMeterBillTemplateId(form.invoiceTemplateId)) return null;
  return loadPartyMeterSnapshot(partyId, form.id || undefined);
}

type SaveContextRpcResult = {
  authenticated: boolean;
  user?: SaveContextUser | null;
  tenantId?: string | null;
  orgPolicies?: PolicyRow[];
  userAssignments?: PolicyRow[];
  existingDoc?: Document | null;
  existingChildren?: SaveContextChildDoc[];
  sourceDoc?: Document | null;
  sourceDocLines?: DocumentLine[];
  party?: Party | null;
  partyRegionName?: string | null;
  company?: Company | null;
  fbrConfigs?: FbrConfig[];
  productionLiveAtRaw?: string | null;
  locationExists?: boolean;
  defaultLocationId?: string | null;
  validItemIds?: string[];
  accounts?: { id: string; code: string }[];
  miscItemId?: string | null;
  catalogSyncPaused?: string | null;
  currentFyId?: string | null;
  numberClash?: boolean;
  platformTemplate?: PlatformTemplate | null;
  tenantTemplateConfig?: TenantTemplateConfig | null;
  meterSnapshot?: { number: string; type: string; previousReading: number | null } | null;
  takenBillingPeriods?: string[];
  existingRentalRate?: number | null;
  openApproval?: FiscalizeApproval | null;
  fbrUoms?: { code: string; name: string }[];
  fbrAttemptCount?: number;
  hsUomCache?: PreloadedHsUomCache;
  collectionsFeedRaw?: string | null;
  collectionsSettingsRaw?: string | null;
  defaultCollectionTemplate?: { id: string; type: string } | null;
  existingReceivableId?: string | null;
};

type CancelledApprovalRow = {
  id: string;
  tenantId: string;
  documentId: string;
  assignedTo: string;
  requestedBy: string;
};

type CommitBundleRpcResult = {
  id: string;
  number: string;
  status: string;
  fbrStatus: string;
  collectionsLinked?: boolean;
  collectionsError?: string | null;
  cancelledApprovals?: CancelledApprovalRow[];
  previousLineIds?: string[];
  previousMeterIds?: string[];
};

function stage<T>(name: string, work: () => Promise<T>): Promise<T> {
  return meterCpu(`save:${name}`, () => measureInvoiceStage(name, work));
}

function purchasePostingAccountIssues(accountCodes: string[]): FbrValidationIssue[] {
  if (!accountCodes.length) return [];
  return [
    {
      code: PURCHASE_POSTING_ACCOUNT_ISSUE_CODE,
      field: "accountMappings",
      message: accountCodes.join(","),
    },
  ];
}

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

async function readAuthArgs(): Promise<{
  userId?: string;
  sessionVersion?: number;
  actingTenantId?: string | null;
  systemTenantId?: string;
  systemActorName?: string;
} | null> {
  const system = currentSystemActor();
  if (system) {
    return {
      userId: system.id,
      systemTenantId: system.tenantId,
      systemActorName: system.name,
    };
  }
  const pointer = await readCookieSessionPointer();
  if (!pointer) return null;
  const jar = await cookies();
  const actingTenantId = jar.get(ACTING_TENANT_COOKIE)?.value?.trim() || null;
  return {
    userId: pointer.sub,
    sessionVersion: pointer.sv,
    actingTenantId,
  };
}

function resolvePermissionsFromContext(ctx: SaveContextRpcResult): ResolvedPermissions {
  const user = ctx.user!;
  const role =
    user.role === "superadmin" || user.role === "admin" || user.role === "staff"
      ? user.role
      : "staff";
  return computePermissionsFromRows(
    {
      role,
      tenantId: user.tenantId,
      actingTenantId: isSuperadmin(role) ? ctx.tenantId ?? null : null,
    },
    ctx.orgPolicies ?? [],
    ctx.userAssignments ?? [],
  );
}

function checkFiscalizeOrPermissionFromContext(
  userId: string,
  permissions: ResolvedPermissions,
  docType: string,
  action: SaveDocumentInput["action"],
  documentId: string | undefined,
  openApproval: FiscalizeApproval | null | undefined,
): string | null {
  const isFiscalAction = action === "fiscalize" || action === "offline";
  if (docType === "sale_invoice" && isFiscalAction) {
    if (
      !permissions.isSuperadminBypass &&
      (!hasPermission(documentViewKey("sale_invoice"), permissions) ||
        !hasPermission("sales.sale_invoice.post" as PermissionKey, permissions))
    ) {
      throw new Error("You do not have permission to send sale invoices.");
    }
    const direct = canApproveSaleInvoices(permissions);
    if (!documentId) {
      if (!direct) throw new Error(NOT_APPROVED_MESSAGE);
      return null;
    }
    if (direct) return openApproval?.id ?? null;
    if (
      openApproval &&
      openApproval.requestedBy === userId &&
      openApproval.status === "approved"
    ) {
      return openApproval.id;
    }
    throw new Error(NOT_APPROVED_MESSAGE);
  }
  guardPermission(saveDocumentPermissionKey(docType, action, documentId), permissions);
  return null;
}

function resolveBillTemplateFromContext(
  form: SaveDocumentInput,
  enforceRequired: boolean,
  ctx: SaveContextRpcResult,
): InvoiceTemplateSaveResult {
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
  if (!isInvoiceTemplateId(templateId)) {
    return { ok: false, message: "Unknown invoice template.", missing: [] };
  }
  if (templateId === STANDARD_INVOICE_TEMPLATE_ID) return standard();

  const seed = getCanonicalSeedTemplate(templateId);
  const dbTpl = ctx.platformTemplate ?? null;
  const isActive = dbTpl ? Boolean(dbTpl.isActive) : Boolean(seed?.isActive);
  if (!isActive || (!dbTpl && !seed)) {
    return { ok: false, message: "This invoice template is not enabled for your company.", missing: [] };
  }

  const grantPolicy = dbTpl?.grantPolicy ?? seed?.grantPolicy ?? "explicit_grant";
  const cfg = ctx.tenantTemplateConfig ?? null;
  const granted =
    grantPolicy === "platform_only"
      ? false
      : cfg
        ? Boolean(cfg.granted)
        : isGrantedByDefaultPolicy(grantPolicy);
  if (!granted) {
    return { ok: false, message: "This invoice template is not enabled for your company.", missing: [] };
  }

  const baseDef: Record<string, unknown> = {
    ...(seed?.definition ?? {}),
    ...(dbTpl?.definition && typeof dbTpl.definition === "object" && !Array.isArray(dbTpl.definition)
      ? (dbTpl.definition as Record<string, unknown>)
      : {}),
  };
  const override =
    cfg?.overrideDefinition &&
    typeof cfg.overrideDefinition === "object" &&
    !Array.isArray(cfg.overrideDefinition) &&
    Object.keys(cfg.overrideDefinition).length > 0
      ? (cfg.overrideDefinition as Record<string, unknown>)
      : null;
  const effectiveDef = { ...baseDef, ...(override ?? {}) };
  const config = utilityBillConfigFrom(effectiveDef, templateId);

  const isRental = isRentalBillTemplateId(templateId);
  const partyId = form.partyId?.trim() || "";
  const meter =
    partyId && isMeterBillTemplateId(templateId) ? ctx.meterSnapshot ?? null : null;

  const saved = resolveInvoiceTemplateSave({
    templateId,
    date: form.date || "",
    creationDate: todayIso(),
    values: form.templateInputs ?? {},
    openedKeys: form.openedTemplateInputs ?? [],
    party: utilityBillPartyData(ctx.party ?? null, meter),
    config,
    enforceRequired,
  });

  if (saved.ok && isRental && form.id && saved.partyUpdates.monthlyRent !== undefined) {
    const existingRate = Number(ctx.existingRentalRate);
    if (Number.isFinite(existingRate) && Math.abs(saved.partyUpdates.monthlyRent - existingRate) < 0.005) {
      delete saved.partyUpdates.monthlyRent;
    }
  }

  if (saved.ok && partyId && saved.columns.billingPeriod) {
    const taken = ctx.takenBillingPeriods ?? [];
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

function purchaseCatalogAndLocationIssuesFromContext(
  form: SaveDocumentInput,
  ctx: SaveContextRpcResult,
): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  if (form.locationId?.trim() && !ctx.locationExists) {
    issues.push({
      code: "required",
      field: "locationId",
      message: "Select a location in this company.",
    });
  }
  const itemIds = [
    ...new Set(form.lines.map((line) => line.itemId).filter((id) => id && id !== CUSTOM_ITEM_ID)),
  ];
  if (itemIds.length) {
    const valid = new Set(ctx.validItemIds ?? []);
    if (itemIds.some((id) => !valid.has(id))) {
      issues.push({
        code: "invalid",
        field: "lines",
        message: "Select catalog items from this company.",
      });
    }
  }
  return issues;
}

function documentStrictIssuesFromContext(
  form: SaveDocumentInput,
  ctx: SaveContextRpcResult,
): FbrValidationIssue[] {
  const meta = DOCUMENT_META[form.type];
  const issues = basicInvoiceIssues(form).map((issue) => {
    if (issue.field === "partyId" && meta?.partyKind === "vendor") {
      return { ...issue, message: "Select a vendor before posting." };
    }
    if (issue.field === "date") return { ...issue, message: "Choose a document date." };
    return issue;
  });
  if (meta?.partyKind && form.partyId?.trim() && !issues.some((issue) => issue.field === "partyId")) {
    const party = ctx.party;
    if (!party || party.kind !== meta.partyKind) {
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
    issues.push(...purchaseCatalogAndLocationIssuesFromContext(form, ctx));
  }
  return issues;
}

function purchaseDraftReferenceIssuesFromContext(
  form: SaveDocumentInput,
  ctx: SaveContextRpcResult,
): FbrValidationIssue[] {
  const issues = purchaseCatalogAndLocationIssuesFromContext(form, ctx);
  if (!form.partyId?.trim()) return issues;
  if (!ctx.party || ctx.party.kind !== "vendor") {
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

function saleInvoiceValidationIssuesFromContext(
  form: SaveDocumentInput,
  ctx: SaveContextRpcResult,
  scenarioId?: string,
): FbrValidationIssue[] {
  if (isBillTemplateId(form.invoiceTemplateId)) {
    const billIssues = basicInvoiceIssues(form).filter((issue) => issue.lineIndex === undefined);
    if (isRentalBillTemplateId(form.invoiceTemplateId)) {
      if (!((form.lines[0]?.rate ?? 0) > 0)) {
        billIssues.push({
          code: "invalid",
          field: "lines.rate",
          message: "Enter the monthly rent amount.",
        });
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

  const party = ctx.party;
  if (!party || party.kind !== "customer") {
    return [
      {
        code: "required",
        field: "partyId",
        message: "Select an existing customer before posting.",
      },
    ];
  }

  if (
    isSaleReturnType(form.type) &&
    (form.action === "post" || form.action === "update") &&
    !form.invoiceRefNo?.trim()
  ) {
    return [
      {
        code: "0029",
        field: "invoiceRefNo",
        message: "Debit note requires original FBR invoice number.",
      },
    ];
  }

  if (form.action !== "fiscalize" && form.action !== "offline") return [];

  return validateFbrDocument(
    invoiceForReview(
      {
        ...form,
        lines: form.lines.map((line) =>
          normalizeInvoiceLine(line, form.type !== "sale_invoice_nontax"),
        ),
      },
      scenarioId,
    ),
    party,
    {
      company: ctx.company ?? null,
      isDebitNote: isSaleReturnType(form.type),
    },
  );
}

async function getOrCreateMiscItemId(preloadedMiscId: string | null | undefined): Promise<string> {
  if (preloadedMiscId) return preloadedMiscId;
  const existing = await db.item.findFirst({ where: { sku: "MISC" } });
  if (existing) return existing.id;
  const created = await db.item.create({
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
  });
  return created.id;
}

async function resolveLinesFromContext(
  lines: LineInput[],
  action: string,
  docType: string,
  scenarioId: string | undefined,
  ctx: SaveContextRpcResult,
) {
  if (!lines.length) throw new Error("Add at least one line item");
  const strict = action !== "draft";
  const isSaleDoc = isSaleInvoiceType(docType);
  const needsCustomItem = lines.some((line) => !line.itemId || line.itemId === CUSTOM_ITEM_ID);
  const miscId = needsCustomItem ? await getOrCreateMiscItemId(ctx.miscItemId) : "";
  const sandboxScenario = isSaleDoc && scenarioId?.trim() ? scenarioId.trim() : undefined;
  const catalogSyncPaused = isSaleDoc && needsCustomItem && ctx.catalogSyncPaused === "true";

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
        itemId = await resolveExistingCatalogItemId({ itemCode: l.itemCode, description }, miscId);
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
            description,
          )
        ).id;
      }
    }

    const base = lockPurchaseLineTax(
      docType,
      isSaleDoc
        ? normalizeInvoiceLine(l, docType !== "sale_invoice_nontax")
        : sandboxScenario
          ? mergeSandboxFbrAlignment(l, sandboxScenario)
          : l,
    );

    resolved.push({
      ...base,
      itemId,
      itemCode: base.itemCode.trim(),
      description,
      uomCode: base.uomCode.trim() || DEFAULT_LINE_UOM,
      amount: typeof l.valueExSt === "number" ? l.valueExSt : base.qty * base.rate,
      saleType: DOCUMENT_META[docType]?.fiscalize ? base.saleType?.trim() || DEFAULT_SALE_TYPE : "",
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

function revalidateAfterSave(form: SaveDocumentInput, saved: { id: string; number: string }) {
  if (form.skipRevalidate) return;
  try {
    if (form.action !== "draft") {
      revalidatePath("/");
      revalidatePath("/maintain/items");
      revalidatePath("/add-inventory");
      revalidatePath("/add-inventory/view");
    }
    revalidatePath(`/docs/${form.type}`);
    revalidatePath(documentHref(form.type, saved));
  } catch {
    // Outside a Next.js cache scope (scripts/tests).
  }
}

function mapCommitRpcError(error: unknown, requestedNumber?: string): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/Document_tenant_type_number_uidx/i.test(message)) {
    return requestedNumber
      ? `Invoice number ${requestedNumber} is already used. Enter a different number.`
      : "That document number is already used.";
  }
  if (/document_not_found/i.test(message)) return "Document not found.";
  if (/document_type_mismatch/i.test(message)) return "Document type does not match.";
  if (/document_fiscalized/i.test(message)) {
    return "Fiscalized documents cannot be edited. Create a debit note for corrections.";
  }
  if (/document_not_draft/i.test(message)) {
    return "This document is already posted. Use Update to change it.";
  }
  if (/document_not_posted/i.test(message)) return "Only posted documents can be updated.";
  if (/document_pending/i.test(message)) {
    return "FBR submission is pending. Wait for it to finish before changing this document.";
  }
  if (/document_cancelled/i.test(message)) return "Cancelled documents cannot be changed.";
  return message || "Could not save document";
}

function buildPersistedFailure(
  doc: SavedInvoiceIdentity,
  message: string,
  issues?: FbrValidationIssue[],
  inputsSaved = true,
): SaveDocumentResult {
  try {
    revalidatePath("/");
    revalidatePath(`/docs/${doc.type}`);
    revalidatePath(documentHref(doc.type, doc));
  } catch {
    // Ignore outside request scope.
  }
  return {
    ok: false,
    message,
    inputsSaved,
    ...(issues ? { issues } : {}),
    document: doc,
  };
}

/**
 * Can this save run on the 2-to-3 RTT atomic RPC fast path?
 * Bypassed under VITEST (so unit tests mocking `db.*` stay untouched), and for rare
 * `cancel`, `convert`, and `sourceImportId` flows which stay on the existing handler.
 */
export function canUseFastSaveCore(form: SaveDocumentInput): boolean {
  if (process.env.VITEST === "true") return false;
  if (form.action === "cancel" || form.action === "convert") return false;
  if (form.sourceImportId) return false;
  return true;
}

/**
 * Single-RTT context + single-RTT atomic commit engine for saving, posting, updating, and
 * fiscalizing sales & purchase documents.
 */
export async function saveDocumentFastCore(form: SaveDocumentInput): Promise<SaveDocumentResult> {
  // 1. Cheap synchronous guards (0 DB calls)
  if (
    isRentalBillTemplateId(form.invoiceTemplateId) &&
    ["fiscalize", "offline", "retry"].includes(form.action as string)
  ) {
    return {
      ok: false,
      message: "The monthly rental bill is not posted to FBR. Post it in the ERP instead.",
    };
  }

  const taxOn = effectiveDocumentTaxOn(form.type, form.taxOn);
  const amountIssues = documentAmountIssues({ ...form, taxOn });
  if (amountIssues.length) {
    return { ok: false, message: formatValidationErrors(amountIssues), issues: amountIssues };
  }

  const meta = DOCUMENT_META[form.type];
  const isStrict = STRICT_ACTIONS.has(form.action);
  const isFiscalAction = form.action === "fiscalize" || form.action === "offline";
  const isSaleDoc = isSaleInvoiceType(form.type);
  const isFiscalType = Boolean(meta?.fiscalize);
  const isBillTpl = form.type === "sale_invoice" && isBillTemplateId(form.invoiceTemplateId);

  if (meta?.partyKind && isStrict && !form.partyId?.trim()) {
    return {
      ok: false,
      message:
        meta.partyKind === "customer"
          ? "Select a customer before posting"
          : "Select a vendor before posting",
    };
  }

  if (form.type === "sale_quotation") {
    if ((form.quotationConfig?.length ?? 0) > 50_000) {
      return { ok: false, message: "Quotation details are too large." };
    }
    if (!form.partyId?.trim()) {
      return { ok: false, message: "Select a customer for this quotation." };
    }
  }

  if (form.type === "purchase_order" && form.action === "draft") {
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

  if (form.type === "sale_invoice") {
    const templateId = form.invoiceTemplateId?.trim() || STANDARD_INVOICE_TEMPLATE_ID;
    if (!isInvoiceTemplateId(templateId)) {
      return { ok: false, message: "Unknown invoice template." };
    }
  }

  // 2. Verify signed cookie in memory (0 DB calls)
  const auth = await readAuthArgs();
  if (!auth) {
    return { ok: false, message: "Unauthorized" };
  }

  const needsCustomItem =
    isBillTpl || form.lines.some((line) => !line.itemId || line.itemId === CUSTOM_ITEM_ID);
  const validateItemIds = isPurchaseWorkspaceType(form.type)
    ? [...new Set(form.lines.map((l) => l.itemId).filter((id) => id && id !== CUSTOM_ITEM_ID))]
    : [];
  const hsCodes =
    isFiscalAction && isFiscalType
      ? [...new Set(form.lines.map((l) => normalizeFbrHsCode(l.hsCode)).filter(Boolean))]
      : [];

  const needFbr = isSaleFiscalEditorType(form.type) || isFiscalAction;
  const needCompany = isFiscalAction && isFiscalType;
  const needAccounts = isStrict;
  const needCollections =
    isFeedableSalesType(form.type) &&
    (form.action === "post" || form.action === "fiscalize" || form.action === "offline");

  let committedDoc: SavedInvoiceIdentity | null = null;

  try {
    // 3. RPC #1: Single round-trip context load (auth + permissions + doc + party + FBR + accounts + collections)
    const ctx = await stage("context", () =>
      db.rpc<SaveContextRpcResult>("load_save_document_context", {
        p_args: {
          ...auth,
          docId: form.id || null,
          docType: form.type,
          partyId: form.partyId?.trim() || null,
          locationId: form.locationId?.trim() || null,
          sourceId: isSaleReturnType(form.type) ? form.sourceId?.trim() || null : null,
          requestedNumber: !form.id ? form.number?.trim() || null : null,
          invoiceTemplateId: form.invoiceTemplateId?.trim() || STANDARD_INVOICE_TEMPLATE_ID,
          needFbr,
          needCompany,
          needAccounts,
          needMisc: needsCustomItem,
          needCatalogSync: isSaleDoc && needsCustomItem,
          needFy: !form.id,
          needDefaultLocation: isStrict && !form.locationId?.trim(),
          needCollections,
          needFiscalize: isFiscalAction && isFiscalType,
          isDebitNote: isSaleReturnType(form.type),
          needApproval: form.type === "sale_invoice" && isFiscalAction && Boolean(form.id),
          isBillTemplate: isBillTpl,
          isUtilityBill: form.invoiceTemplateId?.trim() === UTILITY_BILL_TEMPLATE_ID,
          isRentalBill: isRentalBillTemplateId(form.invoiceTemplateId),
          validateItemIds,
          hsCodes,
        },
      }),
    );
    if (ctx?.authenticated) ctx.meterSnapshot = await loadMeterSnapshotFor(form);

    if (!ctx?.authenticated || !ctx.user) {
      return { ok: false, message: "Unauthorized" };
    }
    if (!ctx.tenantId) {
      throw new TenantScopeError("Document");
    }

    const tenantId = ctx.tenantId;
    const permissions = resolvePermissionsFromContext(ctx);
    const approvalId = checkFiscalizeOrPermissionFromContext(
      ctx.user.id,
      permissions,
      form.type,
      form.action,
      form.id,
      ctx.openApproval,
    );

    // 4. FBR sandbox vs production decision (0 DB calls when tenant already has FbrConfig)
    let fbrConfig: FbrConfig | null = null;
    let productionLiveAt: string | null = null;
    let invoiceSandboxTest = false;
    if (needFbr) {
      fbrConfig = await resolveFbrConfigFromRows(tenantId, ctx.fbrConfigs ?? []);
      productionLiveAt = parseProductionLiveAtFromRaw(ctx.productionLiveAtRaw, tenantId);
      invoiceSandboxTest = isInvoiceSandboxTest(permissions, fbrConfig, form.fbrEnvironment, {
        productionLiveAt,
      });
    }
    const effectiveScenarioId = invoiceSandboxTest ? form.scenarioId?.trim() || undefined : undefined;
    const scenarioIdForDb = invoiceSandboxTest ? effectiveScenarioId ?? "" : "";

    // 5. Sale quotation validation (0 DB calls)
    let normalizedQuotationConfig = form.quotationConfig;
    if (form.type === "sale_quotation") {
      const quotation = parseSalesQuotationConfig(form.quotationConfig);
      if (!ctx.party || ctx.party.kind !== "customer") {
        return { ok: false, message: "Select an existing customer for this quotation." };
      }
      const checked = validateReceivableForm({
        partyName: ctx.party.name,
        contactPhone: quotation.contactPhone,
        description: salesQuotationDescription(quotation.table),
        amountTotal: salesQuotationTableTotal(quotation.table),
        invoiceDate: form.date,
        dueDate: quotation.dueDate,
        taxId: quotation.taxId,
      });
      if (!checked.ok) {
        return { ok: false, message: checked.issues[0]?.message ?? "Check the quotation details." };
      }
      normalizedQuotationConfig = JSON.stringify({
        ...quotation,
        contactPhone: checked.value.contactPhone,
        taxId: checked.value.taxId,
      });
    }

    // 6. Existing document state guard (0 DB calls)
    const existingDoc = ctx.existingDoc ?? null;
    if (form.id) {
      if (!existingDoc) return { ok: false, message: "Document not found." };
      if (existingDoc.type !== form.type) return { ok: false, message: "Document type does not match." };
      const mutationError = isSaleDoc
        ? invoiceMutationError(existingDoc, form.action)
        : documentMutationError(existingDoc, form.action);
      if (mutationError) return { ok: false, message: mutationError };
      if (existingDoc.fbrStatus === "fiscalized") {
        return {
          ok: false,
          message: "Fiscalized documents cannot be edited. Create a debit note for corrections.",
        };
      }
    }

    // 7. Strict / draft validation purely in memory (0 DB calls)
    if (isSaleDoc && isStrict) {
      const issues = saleInvoiceValidationIssuesFromContext(form, ctx, effectiveScenarioId);
      if (issues.length) {
        return { ok: false, message: formatValidationErrors(issues), issues };
      }
    } else if (isStrict) {
      const issues = documentStrictIssuesFromContext(form, ctx);
      if (issues.length) {
        return { ok: false, message: formatValidationErrors(issues), issues };
      }
    } else if (isPurchaseWorkspaceType(form.type) && form.action === "draft") {
      const issues = purchaseDraftReferenceIssuesFromContext(form, ctx);
      if (issues.length) {
        return { ok: false, message: formatValidationErrors(issues), issues };
      }
    }

    // 8. Purchase posting accounts check (0 DB calls)
    const headerDiscount = form.discount || 0;
    if (
      isPurchaseInvoiceType(form.type) &&
      ["post", "update"].includes(form.action) &&
      lineTotals(form.lines, taxOn, headerDiscount).grandTotal !== 0
    ) {
      const missingCodes = missingPurchasePostingAccountCodes(
        (ctx.accounts ?? []).map((a) => a.code),
      );
      const issues = purchasePostingAccountIssues(missingCodes);
      if (issues.length) {
        return { ok: false, message: formatValidationErrors(issues), issues };
      }
    }

    // 9. Sale return sourceId check (0 DB calls)
    let validatedSourceId: string | null | undefined;
    if (isSaleReturnType(form.type)) {
      const requestedSource = form.sourceId?.trim() || "";
      if (!requestedSource) {
        validatedSourceId = null;
      } else {
        const src = ctx.sourceDoc;
        if (
          !src ||
          src.type !== "sale_invoice" ||
          src.status !== "posted" ||
          src.cancelled ||
          src.partyId !== form.partyId
        ) {
          throw new Error("Choose a posted sale invoice for this customer as the original invoice.");
        }
        validatedSourceId = src.id;
      }
    }

    // 10. Explicit number clash check on new doc (0 DB calls)
    if (!form.id && form.number?.trim() && ctx.numberClash) {
      return {
        ok: false,
        message: `Invoice number ${form.number.trim()} is already used. Enter a different number.`,
      };
    }

    // 11. Bill template resolution (0 DB calls)
    const templateSave = resolveBillTemplateFromContext(form, isStrict, ctx);
    if (!templateSave.ok) {
      return { ok: false, message: templateSave.message };
    }

    // 12. Resolve lines (0 DB calls when using catalog items; only custom lines touch catalog)
    const linesToResolve = templateSave.line ? [templateChargeLineInput(templateSave.line)] : form.lines;
    const resolvedLines = await stage("resolve lines", () =>
      resolveLinesFromContext(linesToResolve, form.action, form.type, effectiveScenarioId, ctx),
    );
    const totals = lineTotals(resolvedLines, taxOn, headerDiscount);
    const now = nowIso();
    const docId = form.id || crypto.randomUUID();
    const isNew = !form.id;

    // 13. Pre-commit FBR validation & sandbox buyer sync (for fiscalize / offline)
    let effectiveParty = ctx.party ?? null;
    let effectivePartyId = form.partyId?.trim() || null;
    if (isFiscalAction && isFiscalType && invoiceSandboxTest && scenarioIdForDb && !effectivePartyId) {
      const buyer = await ensureFbrScenarioBuyer(scenarioIdForDb);
      effectivePartyId = buyer.id;
      effectiveParty = (await db.party.findUnique({ where: { id: buyer.id } })) as Party | null;
    }

    const docDate = form.date || todayIso();
    const fbrEnvironment = isSaleFiscalEditorType(form.type) && invoiceSandboxTest ? "sandbox" : "production";
    const docPayload = {
      id: docId,
      type: form.type,
      number: isNew ? form.number?.trim() || null : existingDoc?.number ?? null,
      date: docDate,
      partyId: effectivePartyId,
      locationId: form.locationId?.trim() || null,
      posCounterId: null,
      jobId: form.jobId?.trim() || null,
      fyId: documentFinancialYearId(existingDoc, ctx.currentFyId ?? undefined),
      poNo: form.poNo || "",
      deliveryChallanNo: form.deliveryChallanNo || "",
      notes: form.notes || "",
      ...(form.type === "sale_quotation" ? { quotationConfig: normalizedQuotationConfig || "" } : {}),
      discount: headerDiscount,
      taxInclusive: taxOn,
      subtotal: totals.subtotal,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      fbrEnvironment,
      scenarioId: scenarioIdForDb,
      invoiceRefNo: form.invoiceRefNo?.trim() || "",
      ...(isSaleReturnType(form.type) ? { sourceId: validatedSourceId ?? null } : {}),
      ...templateSave.columns,
    };

    const linesWithIds = resolvedLines.map((line) => ({
      ...line,
      id: crypto.randomUUID(),
      documentId: docId,
    }));

    let fbrPreIssues: FbrValidationIssue[] = [];
    if (isFiscalAction && isFiscalType) {
      const preDoc: DocumentWithRelations = {
        ...(existingDoc ?? {}),
        ...docPayload,
        tenantId,
        number: docPayload.number || "TEMP",
        status: "posted",
        fbrStatus: "draft",
        fbrIrn: null,
        fbrQrPayload: null,
        fbrInvoiceNumber: null,
        sourceId: isSaleReturnType(form.type)
          ? validatedSourceId ?? null
          : existingDoc?.sourceId ?? null,
        cancelled: false,
        createdAt: existingDoc?.createdAt ?? now,
        updatedAt: now,
        lines: linesWithIds as unknown as DocumentLine[],
      } as DocumentWithRelations;

      const docForFbrValidation =
        invoiceSandboxTest && !isSaleDoc && scenarioIdForDb
          ? {
              ...preDoc,
              lines: preDoc.lines.map((line) => mergeSandboxFbrAlignment(line, scenarioIdForDb)),
            }
          : preDoc;

      fbrPreIssues = [
        ...validateFbrDocument(docForFbrValidation, effectiveParty, {
          company: ctx.company ?? null,
          isDebitNote: form.type === "sale_return",
        }),
        ...(invoiceSandboxTest
          ? validateSandboxScenario(scenarioIdForDb, effectiveParty, ctx.company?.ntn)
          : []),
      ];
    }

    // 14. In-memory accounting plan (0 DB calls)
    const postMode =
      form.action === "draft"
        ? "draft"
        : form.action === "update"
          ? "update"
          : "post";

    let moves: unknown[] = [];
    let journal: Record<string, unknown> | null = null;
    if (postMode === "post" || postMode === "update") {
      const effectiveLocationId = form.locationId?.trim() || ctx.defaultLocationId || null;
      const related = [
        ...(ctx.sourceDoc ? [ctx.sourceDoc] : []),
        ...(ctx.existingChildren ?? []),
      ];
      const planned = planPostFromContext(
        {
          id: docId,
          type: form.type,
          number: existingDoc?.number || "PENDING",
          date: docDate,
          notes: docPayload.notes,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          discount: headerDiscount,
          grandTotal: totals.grandTotal,
          lines: linesWithIds.map((l) => ({ itemId: l.itemId, qty: l.qty })),
        },
        effectiveLocationId,
        related,
        ctx.accounts ?? [],
      );
      moves = planned.moves;
      journal = planned.journal as unknown as Record<string, unknown> | null;
    }

    // 15. Collections link payload (pure TS from RPC #1 — 0 DB calls)
    let collectionsArg: Record<string, unknown> | null = null;
    if (
      postMode === "post" &&
      (isNew || existingDoc?.status === "draft") &&
      isFeedableSalesType(form.type) &&
      effectivePartyId &&
      totals.grandTotal > 0 &&
      !ctx.existingReceivableId
    ) {
      const feed = parseSalesFeed(ctx.collectionsFeedRaw);
      if (salesFeedIncludes(feed, form.type)) {
        const { referencePrefix } = parseCollectionsPrefixes(ctx.collectionsSettingsRaw);
        const phone =
          effectiveParty?.phone?.trim() && isValidPhone(effectiveParty.phone)
            ? normalizePhone(effectiveParty.phone)
            : "";
        const description =
          resolvedLines
            .map((line) => (line.description ?? "").trim())
            .filter(Boolean)
            .slice(0, 3)
            .join(", ") || "";
        collectionsArg = {
          enabled: true,
          referencePrefix,
          partyName: effectiveParty?.name?.trim() || "",
          contactName: effectiveParty?.contactName?.trim() ?? "",
          contactEmail: effectiveParty?.email?.trim() ?? "",
          contactPhone: phone,
          taxId: (effectiveParty?.ntn || effectiveParty?.cnic || "").trim(),
          description,
          dueDate: null,
          templateTitleKey: ctx.defaultCollectionTemplate?.id || "standard",
          templateType: ctx.defaultCollectionTemplate?.type || "standard",
        };
      }
    }

    const billConfigSnapshot =
      postMode === "post" && templateSave.billConfig && !existingDoc?.billConfigSnapshot
        ? serializeBillConfig(templateSave.billConfig)
        : null;

    const shouldUpdatePrintTemplate =
      (isFiscalType || isSaleWorkspaceType(form.type)) &&
      (!isNew || Boolean(form.printFormatId?.trim()));

    const shouldSetFbrPending =
      form.action === "fiscalize" && isFiscalType && fbrPreIssues.length === 0;

    const partyUpdatesArg =
      Object.keys(templateSave.partyUpdates).length > 0 ? templateSave.partyUpdates : null;

    // 16. RPC #2: Single atomic DB commit (number + doc + lines + stock + journal + status + audit + template + collections)
    const commitRes = await stage("commit", () =>
      db.rpc<CommitBundleRpcResult>("commit_save_document_bundle", {
        p_args: {
          isNew,
          postMode,
          tenantId,
          prefix: PREFIX[form.type] || "DOC",
          now,
          auditAction: form.action,
          billConfigSnapshot,
          setFbrPending: shouldSetFbrPending,
          document: docPayload,
          lines: linesWithIds,
          moves,
          journal,
          meterReading: templateSave.meterReading ?? null,
          partyUpdates: partyUpdatesArg,
          updatePrintTemplate: shouldUpdatePrintTemplate,
          printFormatId: form.printFormatId?.trim() || null,
          collections: collectionsArg,
          cancelApprovalsReason:
            postMode === "update"
              ? "Invoice was edited, so the request was cancelled."
              : null,
        },
      }),
    );

    committedDoc = {
      id: commitRes.id,
      type: form.type,
      number: commitRes.number,
      status: commitRes.status,
      fbrStatus: commitRes.fbrStatus,
    };

    // The commit writes the receivable from the sales value. A bill is owed its total payable, so set that
    // on the receivable this post created (same condition as collectionsArg above).
    if (collectionsArg && postMode === "post" && isBillTemplateId(form.invoiceTemplateId)) {
      await db.receivable.updateMany({
        where: { sourceDocumentId: commitRes.id, deletedAt: null },
        data: {
          amountTotal: documentPayableAmount({
            invoiceTemplateId: templateSave.columns.invoiceTemplateId,
            totalPayable: templateSave.columns.totalPayable,
            grandTotal: totals.grandTotal,
          }),
          updatedAt: nowIso(),
        },
      });
    }

    // Replaced lines and meter rows are deleted inside commit_save_document_bundle (same transaction).

    if (commitRes.collectionsError) {
      console.error("[collections] could not link sales document", commitRes.id, commitRes.collectionsError);
    }

    if (partyUpdatesArg) {
      try {
        revalidatePath("/maintain/clients");
      } catch {
        // Ignore outside request scope.
      }
    }

    // Notify cancelled approval stakeholders in background (non-blocking)
    const cancelledApprovals = commitRes.cancelledApprovals ?? [];
    if (cancelledApprovals.length) {
      const actorId = ctx.user.id;
      const docNo = commitRes.number;
      scheduleBackground(async () => {
        for (const row of cancelledApprovals) {
          await notify({
            tenantId: row.tenantId,
            userIds: [row.assignedTo].filter((uid) => uid !== actorId),
            kind: "fiscalize_cancelled",
            title: `Request cancelled: invoice ${docNo}`.trim(),
            body: "Invoice was edited, so the request was cancelled.",
            href: `/approvals/fiscalize/${row.id}`,
          });
          await notify({
            tenantId: row.tenantId,
            userIds: [row.requestedBy].filter((uid) => uid !== actorId),
            kind: "fiscalize_cancelled",
            title: `Request cancelled: invoice ${docNo}`.trim(),
            body: "Invoice was edited, so the request was cancelled.",
            href: `/approvals/fiscalize/${row.id}`,
          });
        }
      });
    }

    // 17. FBR pre-validation failure after persisting/posting (matches legacy recovery behavior)
    if (fbrPreIssues.length) {
      return buildPersistedFailure(
        committedDoc,
        formatValidationErrors(fbrPreIssues),
        fbrPreIssues,
        true,
      );
    }

    // 18. FBR submission (uses preloaded context from RPC #1 -> 1 DB write via RPC #3)
    if (isFiscalAction) {
      const mode = form.action === "offline" ? "offline" : "online";
      const fullDoc: DocumentWithRelations = {
        ...(existingDoc ?? {}),
        ...docPayload,
        id: commitRes.id,
        tenantId,
        number: commitRes.number,
        status: commitRes.status,
        fbrStatus: commitRes.fbrStatus,
        fbrIrn: existingDoc?.fbrIrn ?? null,
        fbrQrPayload: existingDoc?.fbrQrPayload ?? null,
        fbrInvoiceNumber: existingDoc?.fbrInvoiceNumber ?? null,
        sourceId: isSaleReturnType(form.type)
          ? validatedSourceId ?? null
          : existingDoc?.sourceId ?? null,
        cancelled: false,
        createdAt: existingDoc?.createdAt ?? now,
        updatedAt: now,
        lines: linesWithIds as unknown as DocumentLine[],
      } as DocumentWithRelations;

      const originalDoc: DocumentWithRelations | null =
        isSaleReturnType(form.type) && ctx.sourceDoc
          ? ({
              ...ctx.sourceDoc,
              lines: ctx.sourceDocLines ?? [],
            } as DocumentWithRelations)
          : null;

      const preloaded: FiscalizePreloadedContext = {
        tenantId,
        doc: fullDoc,
        party: effectiveParty,
        partyRegionName: ctx.partyRegionName ?? null,
        company: ctx.company ?? null,
        config: fbrConfig!,
        productionLiveAt,
        isSuperadminUser: isSuperadmin(ctx.user.role),
        originalDoc,
        fbrUoms: ctx.fbrUoms ?? [],
        attemptCount: ctx.fbrAttemptCount ?? 0,
        hsUomCache: ctx.hsUomCache ?? {},
        alreadyPending: shouldSetFbrPending,
        approvalId,
        actorId: ctx.user.id,
      };

      const fbrResult = await stage("FBR submission", () =>
        fiscalizeInvoice(commitRes.id, mode, preloaded),
      );

      if (fbrResult.status === "failed") {
        return buildPersistedFailure(
          { ...committedDoc, fbrStatus: "failed" },
          fbrResult.message || "FBR rejected the invoice. Check its FBR history.",
          undefined,
          true,
        );
      }
      if (fbrResult.status === "fiscalized" && approvalId && !fbrResult.approvalConsumed) {
        await markApprovalUsed(approvalId, ctx.user.id);
      }
    } else if (form.action === "post" && (isNew || existingDoc?.status === "draft")) {
      const docType = form.type;
      const postedId = commitRes.id;
      scheduleBackground(async () => {
        const { maybeEnqueueDocumentEmail } = await import("@/lib/document-email/automation");
        await maybeEnqueueDocumentEmail({
          documentType: docType,
          documentId: postedId,
          trigger: "on_post",
        });
      });
    }

    revalidateAfterSave(form, { id: commitRes.id, number: commitRes.number });
    return { ok: true, id: commitRes.id, type: form.type, number: commitRes.number };
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return { ok: false, message: err.message };
    }
    const message = mapCommitRpcError(err, form.number?.trim());
    const issues =
      err instanceof MissingPurchasePostingAccountsError
        ? purchasePostingAccountIssues(err.accountCodes)
        : undefined;
    if (committedDoc) {
      return buildPersistedFailure(committedDoc, message, issues, true);
    }
    return { ok: false, message, ...(issues ? { issues } : {}) };
  }
}

/** Single-RTT review engine for Sale Invoice, Purchase Document, and Sale Document. */
export async function reviewDocumentFastCore(
  form: SaveDocumentInput,
  kind: "sale_invoice" | "purchase_document" | "sale_document",
): Promise<ReviewDocumentResult> {
  try {
    if (kind === "purchase_document" && !isPurchaseWorkspaceType(form.type)) {
      return { ok: false, issues: [], message: "This review is available for purchase documents only." };
    }
    if (kind === "sale_document" && !isSaleWorkspaceType(form.type)) {
      return { ok: false, issues: [], message: "This review is available for sales documents only." };
    }
    if (kind === "sale_invoice" && !isSaleFiscalEditorType(form.type)) {
      return { ok: false, issues: [], message: "This review is available for sale invoices only." };
    }

    const auth = await readAuthArgs();
    if (!auth) {
      return { ok: false, issues: [], message: "Unauthorized" };
    }

    const validateItemIds =
      kind === "purchase_document"
        ? [...new Set(form.lines.map((l) => l.itemId).filter((id) => id && id !== CUSTOM_ITEM_ID))]
        : [];
    const needFbr = kind === "sale_invoice";
    const needCompany =
      kind === "sale_invoice" && (form.action === "fiscalize" || form.action === "offline");
    const needAccounts = kind === "purchase_document" && isPurchaseInvoiceType(form.type);

    const ctx = await db.rpc<SaveContextRpcResult>("load_save_document_context", {
      p_args: {
        ...auth,
        docId: form.id || null,
        docType: form.type,
        partyId: form.partyId?.trim() || null,
        locationId: form.locationId?.trim() || null,
        needFbr,
        needCompany,
        needAccounts,
        validateItemIds,
      },
    });
    if (ctx?.authenticated) ctx.meterSnapshot = await loadMeterSnapshotFor(form);

    if (!ctx?.authenticated || !ctx.user) {
      return { ok: false, issues: [], message: "Unauthorized" };
    }
    if (!ctx.tenantId) {
      throw new TenantScopeError("Document");
    }

    const permissions = resolvePermissionsFromContext(ctx);
    guardPermission(saveDocumentPermissionKey(form.type, form.action, form.id), permissions);

    if (kind === "sale_document") {
      const issues = basicInvoiceIssues(form).map((issue) => {
        if (issue.field === "partyId") {
          return { ...issue, message: "Select a customer before posting." };
        }
        if (issue.field === "date") {
          return { ...issue, message: "Choose a document date." };
        }
        return issue;
      });
      return {
        ok: !issues.length,
        issues,
        message: issues.length ? formatValidationErrors(issues) : undefined,
      };
    }

    if (kind === "purchase_document") {
      const issues = documentStrictIssuesFromContext(form, ctx);
      const taxOn = effectiveDocumentTaxOn(form.type, form.taxOn);
      if (
        isPurchaseInvoiceType(form.type) &&
        lineTotals(form.lines, taxOn, form.discount || 0).grandTotal !== 0
      ) {
        const missingCodes = missingPurchasePostingAccountCodes(
          (ctx.accounts ?? []).map((a) => a.code),
        );
        issues.push(...purchasePostingAccountIssues(missingCodes));
      }
      return {
        ok: !issues.length,
        issues,
        message: issues.length ? formatValidationErrors(issues) : undefined,
      };
    }

    // sale_invoice / sale_return review
    if (form.id) {
      const doc = ctx.existingDoc;
      if (!doc || doc.type !== form.type) throw new Error("Invoice not found.");
      const error = invoiceMutationError(doc, form.action);
      if (error) throw new Error(error);
    }
    const fbrConfig = await resolveFbrConfigFromRows(ctx.tenantId, ctx.fbrConfigs ?? []);
    const productionLiveAt = parseProductionLiveAtFromRaw(ctx.productionLiveAtRaw, ctx.tenantId);
    const scenarioForReview = isInvoiceSandboxTest(permissions, fbrConfig, form.fbrEnvironment, {
      productionLiveAt,
    })
      ? form.scenarioId
      : undefined;
    const issues = saleInvoiceValidationIssuesFromContext(form, ctx, scenarioForReview);
    return { ok: !issues.length, issues };
  } catch (error) {
    return {
      ok: false,
      issues: [],
      message:
        error instanceof Error
          ? error.message
          : kind === "sale_invoice"
            ? "Could not review invoice."
            : "Could not review document.",
    };
  }
}
