import "server-only";

import { INVOICE_LOGO_KEY } from "@/lib/app-settings";
import {
  COLLECTIONS_TEMPLATE_CUSTOM_KEY,
  readCollectionCustomizationStore,
} from "@/lib/collections/template-customization";
import { cachedFlyerGrant, cachedTemplateHeading, cachedTemplateRow, clearCollectionPrintCaches } from "@/lib/collections/print-caches";
import { outstandingOf } from "@/lib/collections/status";
import { parseTemplateLayout, SYSTEM_COLLECTION_TEMPLATES, systemTemplateById, type CollectionTemplateLayout } from "@/lib/collections/templates";
import { getCollectionFlyerGrant } from "@/lib/superadmin/collection-flyer-grants";
import { COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID } from "@/lib/templates/catalog";
import {
  getTenantTemplateMatrix,
  isTemplateGrantedForTenant,
  resolveEffectiveTemplate,
} from "@/lib/templates/service";
import type { CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import { fitPreviousBalanceItems, normalizePreviousBalanceItems } from "@/lib/collections/previous-balance";
import { parseQuotationTable } from "@/lib/collections/quotation-table";
import { pickCollectionTaxId } from "@/lib/collections/tax-id-line";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { db } from "@/lib/db";
import { isSalesStructureId, SALES_STRUCTURE_TO_TEMPLATE_ID } from "@/lib/collections/templates";
import type { CollectionSalesExtras } from "@/lib/collections/sales-template-html";
import { UTILITY_BILL_TEMPLATE_ID, isRetiredBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { loadUtilityBillConfig } from "@/lib/invoice-templates/utility-bill/server";
import { collectionCompanyBankDetails } from "@/lib/collections/company-bank-details";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { currentTenantId, runUnscoped } from "@/lib/tenant-scope";

type PrintTemplate = {
  /** Structure id passed to the invoice HTML (`standard`, `claim`, …). */
  templateId: string;
  type: string;
  layout: CollectionTemplateLayout;
  /** Key for a saved document-title override. */
  titleKey: string;
};

/** Seller NTN/STRN/province and the company's bill settings, for the Sales-template structures only. */
async function loadSalesExtras(tenantId: string, templateId: string): Promise<CollectionSalesExtras | undefined> {
  if (!isSalesStructureId(templateId)) return undefined;
  const [company, config] = await Promise.all([
    resolveCompanyForTenant(tenantId).catch(() => null),
    templateId === "sales_standard"
      ? Promise.resolve(null)
      : loadUtilityBillConfig(tenantId, SALES_STRUCTURE_TO_TEMPLATE_ID[templateId] ?? UTILITY_BILL_TEMPLATE_ID).catch(() => null),
  ]);
  return {
    config,
    seller: { ntn: company?.ntn ?? "", strn: company?.strn ?? "", province: company?.province ?? "" },
  };
}

/** System structure, or the company's saved template when that id is a custom row. */
async function resolvePrintTemplate(tenantId: string, templateId: string): Promise<PrintTemplate> {
  const custom = await cachedTemplateRow(tenantId, templateId, () =>
    runUnscoped(() => db.collectionTemplate.findFirst({ where: { id: templateId, tenantId } })),
  );
  if (custom) {
    return {
      templateId: custom.type,
      type: custom.type,
      layout: parseTemplateLayout(custom.layoutConfig),
      titleKey: custom.id,
    };
  }
  const system = systemTemplateById(templateId);
  return {
    templateId: system.id,
    type: system.type,
    layout: { ...system.layout },
    titleKey: templateId,
  };
}

/** Company default structure. Standard Invoice when no active custom default is saved. */
export async function resolveDefaultCollectionTemplate(tenantId: string): Promise<PrintTemplate> {
  const customs = await runUnscoped(() => db.collectionTemplate.findMany({ where: { tenantId } }));
  const chosen = customs.find((row) => row.isDefault && row.isActive) ?? null;
  if (chosen) {
    return {
      templateId: chosen.type,
      type: chosen.type,
      layout: parseTemplateLayout(chosen.layoutConfig),
      titleKey: chosen.id,
    };
  }
  return resolvePrintTemplate(tenantId, "standard");
}

type CachedBrandingBase = {
  at: number;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  bankDetails: string;
  logoUrl: string;
  customizationRaw: string | null;
};

const COLLECTION_BRANDING_CACHE_TTL_MS = 30_000;
const COLLECTION_BRANDING_CACHE_MAX = 100;
const collectionBrandingCache = new Map<string, CachedBrandingBase>();

export function clearCollectionBrandingCache(tenantId?: string): void {
  clearCollectionPrintCaches(tenantId);
  if (!tenantId) {
    collectionBrandingCache.clear();
    return;
  }
  collectionBrandingCache.delete(tenantId);
}

async function loadBrandingBase(tenantId: string): Promise<CachedBrandingBase> {
  const useCache = process.env.VITEST !== "true";
  if (useCache) {
    const cached = collectionBrandingCache.get(tenantId);
    if (cached && Date.now() - cached.at < COLLECTION_BRANDING_CACHE_TTL_MS) {
      return cached;
    }
  }
  const [company, savedBankDetails, logoRow, customizationRow] = await Promise.all([
    resolveCompanyForTenant(tenantId),
    loadCompanyBankDetails(tenantId).catch(() => ""),
    runUnscoped(() => db.appSetting.findFirst({ where: { tenantId, key: INVOICE_LOGO_KEY } })),
    runUnscoped(() =>
      db.appSetting.findFirst({
        where: { tenantId, key: COLLECTIONS_TEMPLATE_CUSTOM_KEY },
      }),
    ),
  ]);
  const entry: CachedBrandingBase = {
    at: Date.now(),
    companyName: company?.name ?? "",
    companyAddress: company?.address ?? "",
    companyPhone: company?.phone ?? "",
    bankDetails: collectionCompanyBankDetails(savedBankDetails),
    logoUrl: logoRow?.value ?? "",
    customizationRaw: customizationRow?.value ?? null,
  };
  if (useCache) {
    collectionBrandingCache.set(tenantId, entry);
    while (collectionBrandingCache.size > COLLECTION_BRANDING_CACHE_MAX) {
      collectionBrandingCache.delete(collectionBrandingCache.keys().next().value!);
    }
  }
  return entry;
}

async function applyCollectionBranding(
  tenantId: string,
  titleKey: string,
  layout: CollectionTemplateLayout,
  preloadedBase?: CachedBrandingBase,
): Promise<CollectionInvoicePrintData["company"]> {
  const base = preloadedBase ?? (await loadBrandingBase(tenantId));
  if (base.bankDetails) {
    layout.bankDetails = base.bankDetails;
    layout.showBankDetails = true;
  }
  const companyBlock = {
    name: base.companyName,
    address: base.companyAddress,
    phone: base.companyPhone,
    secondaryPhone: "",
    logoUrl: base.logoUrl,
  };
  const customization = readCollectionCustomizationStore(base.customizationRaw);
  if (customization.saved) {
    const branding = customization.branding;
    companyBlock.address = branding.address;
    companyBlock.phone = branding.phone;
    companyBlock.secondaryPhone = branding.secondaryPhone;
    if (branding.logoDataUrl) companyBlock.logoUrl = branding.logoDataUrl;
    layout.footerText = branding.footerText;
    const title = customization.titles[titleKey];
    if (title) layout.titleText = title;
  }

  // If no custom title was set in legacy store, apply any heading override from the central template engine.
  if (!layout.titleText) {
    const centralId = COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID[titleKey];
    if (centralId) {
      try {
        const heading = await cachedTemplateHeading(tenantId, centralId, async () => {
          const resolved = await resolveEffectiveTemplate(tenantId, centralId);
          const text = resolved?.effectiveDefinition?.heading;
          return typeof text === "string" ? text.trim() : "";
        });
        if (heading) layout.titleText = heading;
      } catch {
        // Fallback to built-in structure title.
      }
    }
  }

  return companyBlock;
}

/** System structure (when granted to the tenant), or an active company template saved for this tenant. */
export async function collectionInvoiceTemplateSendable(tenantId: string, templateId: string): Promise<boolean> {
  if (SYSTEM_COLLECTION_TEMPLATES.some((template) => template.id === templateId)) {
    const centralId = COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID[templateId] ?? SALES_STRUCTURE_TO_TEMPLATE_ID[templateId];
    if (!centralId) return true;
    try {
      return await isTemplateGrantedForTenant(tenantId, centralId);
    } catch {
      return true;
    }
  }
  if (!templateId || templateId.length > 80) return false;
  const custom = await runUnscoped(() =>
    db.collectionTemplate.findFirst({ where: { id: templateId, tenantId, isActive: true } }),
  );
  return Boolean(custom);
}

export type SendableInvoiceTemplate = {
  id: string;
  name: string;
  description: string;
  isDefault: boolean;
};

/** Same structures as Collections → Invoice Templates, filtered by tenant template grants and excluding inactive company rows. */
export async function listSendableInvoiceTemplates(tenantId: string): Promise<SendableInvoiceTemplate[]> {
  const customs = await runUnscoped(() => db.collectionTemplate.findMany({ where: { tenantId } }));
  const active = customs.filter((row) => row.isActive);
  const hasDefault = active.some((row) => row.isDefault);

  let grantedByCentralId = new Map<string, boolean>();
  try {
    const matrix = await getTenantTemplateMatrix(tenantId);
    grantedByCentralId = new Map(matrix.map((m) => [m.template.id, m.granted]));
  } catch {
    // Default granted when matrix unavailable in isolated unit tests.
  }

  const allowedSystem = SYSTEM_COLLECTION_TEMPLATES.filter((template) => {
    const centralId = COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID[template.id] ?? SALES_STRUCTURE_TO_TEMPLATE_ID[template.id];
    if (isRetiredBillTemplateId(centralId)) return false;
    if (!centralId || !grantedByCentralId.has(centralId)) return true;
    return grantedByCentralId.get(centralId) === true;
  });

  return [
    ...allowedSystem.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      isDefault: template.id === "standard" && !hasDefault,
    })),
    ...active.map((row) => ({
      id: row.id,
      name: row.name,
      description: "Company template",
      isDefault: row.isDefault,
    })),
  ];
}

/** Loads everything the collections invoice HTML needs (tenant-scoped via db). */
export async function loadCollectionInvoicePrintData(
  invoiceId: string,
  tenantId?: string,
  templateOverride?: string,
): Promise<CollectionInvoicePrintData | null> {
  const actorTenantId = tenantId ?? (await currentTenantId());
  if (!actorTenantId) return null;

  const invoice = await runUnscoped(() =>
    db.collectionInvoice.findFirst({ where: { id: invoiceId } }),
  );
  if (!invoice || invoice.tenantId !== actorTenantId) return null;

  const [lines, receivable, template, flyer, brandingBase] = await Promise.all([
    runUnscoped(() =>
      db.collectionInvoiceLine.findMany({
        where: { invoiceId: invoice.id },
      }),
    ),
    invoice.receivableId
      ? db.receivable.findFirst({ where: { id: invoice.receivableId } })
      : Promise.resolve(null),
    resolvePrintTemplate(invoice.tenantId, templateOverride || invoice.templateId),
    cachedFlyerGrant(invoice.tenantId, () => getCollectionFlyerGrant(invoice.tenantId)),
    loadBrandingBase(invoice.tenantId),
  ]);
  const standaloneQuotation = invoice.type === "quotation" && !receivable ? invoice : null;

  const lineReceivableIds = [
    ...new Set(
      lines
        .map((line) => line.receivableId)
        .filter((id): id is string => Boolean(id) && id !== receivable?.id),
    ),
  ];
  const layout = { ...template.layout };
  const [linkedReceivables, companyBlock] = await Promise.all([
    lineReceivableIds.length
      ? db.receivable.findMany({
          where: { id: { in: lineReceivableIds } },
          select: "id,taxId",
        })
      : Promise.resolve([]),
    applyCollectionBranding(invoice.tenantId, template.titleKey, layout, brandingBase),
  ]);
  const taxIdByReceivable = new Map(linkedReceivables.map((row) => [row.id, row.taxId]));
  const taxId = pickCollectionTaxId([
    receivable?.taxId,
    ...lines.map((line) => (line.receivableId ? taxIdByReceivable.get(line.receivableId) : "")),
  ]);

  const sales = await loadSalesExtras(invoice.tenantId, template.templateId);
  return {
    invoiceNo: invoice.invoiceNo,
    templateId: template.templateId,
    type: templateOverride ? template.type : invoice.type,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    partyName: invoice.partyName || receivable?.partyName || "",
    contactName: standaloneQuotation?.contactName ?? receivable?.contactName ?? "",
    taxId: standaloneQuotation?.taxId || taxId,
    subtotal: Number(invoice.subtotal) || 0,
    tax: Number(invoice.tax) || 0,
    previousBalance: Number(invoice.previousBalance) || 0,
    previousBalanceItems: normalizePreviousBalanceItems(invoice.previousBalanceItems),
    total: Number(invoice.total) || 0,
    version: invoice.version,
    status: invoice.status,
    lines: lines.map((l) => ({
      description: l.description,
      qty: Number(l.qty) || 1,
      rate: Number(l.rate) || 0,
      amount: Number(l.amount) || 0,
    })),
    quotationTable: invoice.type === "quotation"
      ? parseQuotationTable(standaloneQuotation?.quotationConfig || receivable?.quotationConfig)
      : null,
    showQuotationNote: Boolean(standaloneQuotation?.showQuotationNote),
    quotationNote: standaloneQuotation?.quotationNote ?? "",
    company: companyBlock,
    layout,
    flyer,
    ...(sales ? { sales } : {}),
  };
}

/**
 * Print data for a receivable that has no collection invoice yet.
 * Uses the company default structure and the shared Customization branding.
 */
export async function loadReceivableCollectionPrintData(
  tenantId: string,
  receivableId: string,
  documentNumber: string,
  templateOverride?: string,
): Promise<CollectionInvoicePrintData | null> {
  const [receivable, template, brandingBase, flyer] = await Promise.all([
    db.receivable.findFirst({ where: { id: receivableId, tenantId } }),
    templateOverride
      ? resolvePrintTemplate(tenantId, templateOverride)
      : resolveDefaultCollectionTemplate(tenantId),
    loadBrandingBase(tenantId),
    cachedFlyerGrant(tenantId, () => getCollectionFlyerGrant(tenantId)),
  ]);
  if (!receivable || receivable.deletedAt) return null;

  const layout = { ...template.layout };
  const company = await applyCollectionBranding(tenantId, template.titleKey, layout, brandingBase);
  const balance = outstandingOf({
    amountTotal: Number(receivable.amountTotal) || 0,
    amountPaid: Number(receivable.amountPaid) || 0,
  });
  // The stored total already includes the previous balance; never show more than what is still owed.
  const previousBalance = Math.min(Math.max(0, Number(receivable.previousBalance) || 0), balance);
  const currentCharges = balance - previousBalance;
  const reference = documentNumber || receivable.referenceNo;
  const description = (receivable.description ?? "").trim() || `${reference} — ${receivable.partyName}`;

  const sales = await loadSalesExtras(tenantId, template.templateId);
  return {
    invoiceNo: reference,
    templateId: template.templateId,
    type: template.type,
    issueDate: receivable.invoiceDate ?? "",
    dueDate: receivable.dueDate,
    partyName: receivable.partyName,
    contactName: receivable.contactName ?? "",
    taxId: pickCollectionTaxId([receivable.taxId]),
    subtotal: currentCharges,
    tax: 0,
    previousBalance,
    previousBalanceItems:
      previousBalance > 0
        ? fitPreviousBalanceItems(normalizePreviousBalanceItems(receivable.previousBalanceItems), previousBalance)
        : [],
    total: balance,
    version: 1,
    status: "final",
    lines: [{ description, qty: 1, rate: currentCharges, amount: currentCharges }],
    quotationTable: template.type === "quotation" ? parseQuotationTable(receivable.quotationConfig) : null,
    showQuotationNote: false,
    quotationNote: "",
    company,
    layout,
    flyer,
    ...(sales ? { sales } : {}),
  };
}
