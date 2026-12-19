"use server";

import { revalidatePath } from "next/cache";
import { liveBillPayableByReceivable } from "@/lib/collections/whatsapp-billing/source-bill-label";
import { meterCpu } from "@/lib/cpu-meter";
import { clearCollectionPrintCaches } from "@/lib/collections/print-caches";
import { ensureCollectionClientParty } from "@/lib/collections/party-sync";
import { normalizePartyNameKey } from "@/lib/collections/party-sync-rules";
import { requireTenantId } from "@/lib/tenant-scope";
import { isValidEmail, normalizeCcList, normalizeToList } from "@/lib/document-email/recipients";
import { mergeAddressLists } from "@/lib/email-center/company-mail-defaults";
import { partyEmailList } from "@/lib/party-emails";
import { dispatchCollectionInvoice } from "@/lib/collections/dispatch";
import { nextCollectionInvoiceNo } from "@/lib/collections/numbering";
import { loadCollectionsSettings } from "@/lib/collections/settings";
import {
  COLLECTIONS_TEMPLATE_CUSTOM_KEY,
  readCollectionCustomizationStore,
  sanitizeCollectionInvoiceBranding,
  sanitizeCollectionTemplateTitle,
  serializeCollectionCustomizationStore,
  type CollectionCustomizationStore,
  type CollectionInvoiceBranding,
} from "@/lib/collections/template-customization";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { BILL_TYPE_TEMPLATES_KEY, REMOVED_TEMPLATES_KEY, parseBillTypeTemplates, parseRemovedTemplates, type BillTypeTemplateDefaults } from "@/lib/collections/bill-type-templates";
import { fitPreviousBalanceItems, normalizePreviousBalanceItems } from "@/lib/collections/previous-balance";
import {
  mergedPreviousBalance,
  mergedStatementLines,
  invoicesForSendPicker,
  isPendingMergeInvoice,
  sortMergeInvoices,
  validateMergeSelection,
  type MergeInvoiceInput,
} from "@/lib/collections/merge-invoices";
import { activeInvoiceIdsForReceivable } from "@/lib/collections/active-invoice";
import { outstandingOf } from "@/lib/collections/status";
import {
  DEFAULT_TEMPLATE_LAYOUT,
  SALES_STRUCTURE_TO_TEMPLATE_ID,
  SYSTEM_COLLECTION_TEMPLATES,
  parseTemplateLayout,
  type CollectionTemplateLayout,
} from "@/lib/collections/templates";
import { isRetiredBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID } from "@/lib/templates/catalog";
import {
  getTenantTemplateMatrix,
  resetTenantTemplateOverride,
  saveTenantTemplateOverride,
} from "@/lib/templates/service";
import { db } from "@/lib/db";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import type { CollectionInvoice, Receivable } from "@/types/database";
import { parseQuotationTable, quotationTableDescription, quotationTableTotal } from "@/lib/collections/quotation-table";
import { validateReceivableForm } from "@/lib/collections/receivable-form";
import {
  ensureCollectionInvoices,
  createCollectionInvoiceSafe,
  createInvoiceForReceivables,
  updateCollectionInvoiceSafe,
} from "@/lib/collections/ensure-invoice";

type Ctx = Awaited<ReturnType<typeof requireSessionPermissions>>;

function nowIso() {
  return new Date().toISOString();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function revalidateCollections() {
  // A template, flyer or branding edit must show on the next render without waiting for the short print caches.
  clearCollectionPrintCaches();
  revalidatePath("/collections/receivables");
  revalidatePath("/collections/invoices");
  revalidatePath("/collections/board");
  revalidatePath("/collections/templates");
  revalidatePath("/collections/quotations");
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export type TemplateOption = {
  id: string;
  name: string;
  type: string;
  system: boolean;
  isDefault: boolean;
  isActive: boolean;
  description: string;
  layout: CollectionTemplateLayout;
};

async function listCollectionTemplatesImpl(): Promise<TemplateOption[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.view" as PermissionKey, ctx.permissions);

  const custom = await db.collectionTemplate.findMany({ orderBy: { createdAt: "desc" } });
  const customOptions: TemplateOption[] = custom.map((t) => ({
    id: t.id,
    name: t.name,
    type: t.type,
    system: false,
    isDefault: t.isDefault,
    isActive: t.isActive,
    description: "Company template",
    layout: parseTemplateLayout(t.layoutConfig),
  }));

  let matrixById = new Map<string, { granted: boolean; name: string; description: string }>();
  try {
    if (ctx.user.tenantId && ctx.user.tenantId !== "platform") {
      const matrix = await getTenantTemplateMatrix(ctx.user.tenantId);
      matrixById = new Map(
        matrix.map((m) => [
          m.template.id,
          {
            granted: m.granted,
            name: m.template.name,
            description: m.template.description,
          },
        ]),
      );
    }
  } catch {
    // Fallback to default system list if central matrix is unavailable.
  }

  const removed = new Set(parseRemovedTemplates(await getAppSetting(REMOVED_TEMPLATES_KEY)));
  const systemOptions: TemplateOption[] = SYSTEM_COLLECTION_TEMPLATES.filter((t) => {
    if (removed.has(t.id)) return false;
    const centralId = COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID[t.id] ?? SALES_STRUCTURE_TO_TEMPLATE_ID[t.id];
    if (isRetiredBillTemplateId(centralId)) return false;
    if (!centralId) return true;
    const entry = matrixById.get(centralId);
    return entry ? entry.granted : true;
  }).map((t) => {
    const centralId = COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID[t.id] ?? SALES_STRUCTURE_TO_TEMPLATE_ID[t.id];
    const entry = centralId ? matrixById.get(centralId) : undefined;
    return {
      id: t.id,
      name: t.name,
      type: t.type,
      system: true,
      isDefault: t.id === "standard" && !custom.some((c) => c.isDefault),
      isActive: true,
      description: entry?.description || t.description,
      layout: t.layout,
    };
  });
  return [...systemOptions, ...customOptions];
}

export async function saveCollectionTemplate(input: {
  id?: string;
  name: string;
  type: string;
  layout: CollectionTemplateLayout;
  isDefault: boolean;
  isActive: boolean;
}): Promise<{ ok: boolean; message: string; id?: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can manage templates." };

  const name = input.name.trim();
  if (!name) return { ok: false, message: "Template name is required." };
  const type = SYSTEM_COLLECTION_TEMPLATES.some((t) => t.type === input.type) ? input.type : "standard";
  const layoutConfig = JSON.stringify({ ...DEFAULT_TEMPLATE_LAYOUT, ...input.layout });

  if (input.isDefault) {
    // Only one default per company.
    const existing = await db.collectionTemplate.findMany({ where: { isDefault: true } });
    for (const t of existing) {
      if (t.id !== input.id) {
        await db.collectionTemplate.update({ where: { id: t.id }, data: { isDefault: false } });
      }
    }
  }

  if (input.id && !SYSTEM_COLLECTION_TEMPLATES.some((t) => t.id === input.id)) {
    await db.collectionTemplate.update({
      where: { id: input.id },
      data: { name, type, layoutConfig, isDefault: input.isDefault, isActive: input.isActive, updatedAt: nowIso() },
    });
    revalidateCollections();
    return { ok: true, message: "Template updated.", id: input.id };
  }

  const created = await db.collectionTemplate.create({
    data: {
      name,
      type,
      layoutConfig,
      isDefault: input.isDefault,
      isActive: input.isActive,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
  });
  revalidateCollections();
  return { ok: true, message: "Template saved.", id: created.id };
}

async function readStore(): Promise<CollectionCustomizationStore> {
  return readCollectionCustomizationStore(await getAppSetting(COLLECTIONS_TEMPLATE_CUSTOM_KEY));
}

async function writeStore(store: CollectionCustomizationStore): Promise<void> {
  await setAppSetting(
    COLLECTIONS_TEMPLATE_CUSTOM_KEY,
    serializeCollectionCustomizationStore({ branding: store.branding, titles: store.titles }),
  );
}

export async function loadCollectionTemplateCustomizations(): Promise<CollectionCustomizationStore> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.view" as PermissionKey, ctx.permissions);
  const store = await readStore();
  if (store.legacy) await writeStore(store);
  return { ...store, legacy: false, saved: store.saved };
}

export async function saveCollectionInvoiceBranding(
  branding: CollectionInvoiceBranding,
): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can manage templates." };

  const clean = sanitizeCollectionInvoiceBranding(branding);
  if (!clean.ok) return clean;

  const current = await readStore();
  await writeStore({ ...current, saved: true, legacy: false, branding: clean.value });

  // Also record branding customization on the primary collection invoice template in TenantTemplateConfig.
  if (ctx.user.tenantId && ctx.user.tenantId !== "platform") {
    try {
      await saveTenantTemplateOverride(
        ctx.user.tenantId,
        "inv_col_standard",
        {
          footerText: clean.value.footerText,
          address: clean.value.address,
          phone: clean.value.phone,
        },
        ctx.user.id,
      );
    } catch {
      // Ignore in isolated unit test environments.
    }
  }
  return { ok: true, message: "Customization saved." };
}

export async function loadBillTypeTemplateDefaults(): Promise<BillTypeTemplateDefaults> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.view" as PermissionKey, ctx.permissions);
  return parseBillTypeTemplates(await getAppSetting(BILL_TYPE_TEMPLATES_KEY));
}

/** Saves which invoice structure each bill type uses by default. A blank value falls back to the company default. */
export async function saveBillTypeTemplateDefaults(
  input: BillTypeTemplateDefaults,
): Promise<{ ok: boolean; message: string; defaults?: BillTypeTemplateDefaults }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can manage templates." };

  const known = new Set((await listCollectionTemplatesImpl()).filter((t) => t.isActive).map((t) => t.id));
  const clean: BillTypeTemplateDefaults = {};
  for (const [billType, templateId] of Object.entries(input)) {
    if (!templateId) continue;
    if (!known.has(templateId)) return { ok: false, message: "Choose an available invoice structure." };
    clean[billType] = templateId;
  }
  await setAppSetting(BILL_TYPE_TEMPLATES_KEY, JSON.stringify(clean));
  return { ok: true, message: "Bill type defaults saved.", defaults: clean };
}

export async function saveCollectionTemplateTitle(input: {
  templateId: string;
  titleText: string;
}): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can manage templates." };

  const templateId = input.templateId.trim();
  if (!templateId || templateId.length > 80) return { ok: false, message: "Choose an invoice structure." };
  const titleText = sanitizeCollectionTemplateTitle(input.titleText);
  const current = await readStore();
  const titles = { ...current.titles };
  if (titleText) titles[templateId] = titleText;
  else delete titles[templateId];
  await writeStore({ ...current, saved: true, legacy: false, titles });

  const centralId = COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID[templateId];
  if (centralId && ctx.user.tenantId && ctx.user.tenantId !== "platform") {
    try {
      if (titleText) {
        await saveTenantTemplateOverride(
          ctx.user.tenantId,
          centralId,
          { heading: titleText },
          ctx.user.id,
        );
      } else {
        await resetTenantTemplateOverride(ctx.user.tenantId, centralId, ctx.user.id);
      }
    } catch {
      // Ignore in isolated unit test environments.
    }
  }
  return { ok: true, message: "Document title saved." };
}

export async function deleteCollectionTemplate(id: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can manage templates." };
  const before = await listCollectionTemplatesImpl();
  const target = before.find((t) => t.id === id);
  if (!target) return { ok: false, message: "Template not found." };
  if (before.filter((t) => t.isActive).length <= 1) {
    return { ok: false, message: "Keep at least one invoice layout." };
  }

  if (SYSTEM_COLLECTION_TEMPLATES.some((t) => t.id === id)) {
    // Built-in layouts are hidden for this company only; they can be restored.
    const removed = new Set(parseRemovedTemplates(await getAppSetting(REMOVED_TEMPLATES_KEY)));
    removed.add(id);
    await setAppSetting(REMOVED_TEMPLATES_KEY, JSON.stringify([...removed]));
  } else {
    await db.collectionTemplate.deleteMany({ where: { id } });
  }

  // A bill type that used this layout falls back to the company default.
  const defaults = parseBillTypeTemplates(await getAppSetting(BILL_TYPE_TEMPLATES_KEY));
  const cleaned = Object.fromEntries(Object.entries(defaults).filter(([, templateId]) => templateId !== id));
  if (Object.keys(cleaned).length !== Object.keys(defaults).length) {
    await setAppSetting(BILL_TYPE_TEMPLATES_KEY, JSON.stringify(cleaned));
  }
  revalidateCollections();
  return { ok: true, message: `${target.name} removed.` };
}

export async function restoreRemovedCollectionTemplates(): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can manage templates." };
  await setAppSetting(REMOVED_TEMPLATES_KEY, JSON.stringify([]));
  revalidateCollections();
  return { ok: true, message: "Removed layouts restored." };
}

// ---------------------------------------------------------------------------
// Invoice generation
// ---------------------------------------------------------------------------

/** One invoice per receivable, or one consolidated invoice per party when `consolidated`. */
async function generateCollectionInvoicesImpl(input: {
  receivableIds: string[];
  templateId: string;
  consolidated?: boolean;
}): Promise<{ ok: boolean; message: string; invoiceIds: string[] }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.generate" as PermissionKey, ctx.permissions);

  if (!input.receivableIds.length) return { ok: false, message: "Select at least one receivable.", invoiceIds: [] };

  const invoiceIds: string[] = [];
  const failures: string[] = [];

  if (input.consolidated) {
    // Group by party name.
    const receivables = [];
    for (const id of input.receivableIds) {
      const r = await db.receivable.findFirst({ where: { id } });
      if (r && !r.deletedAt) receivables.push(r);
    }
    const byParty = new Map<string, string[]>();
    for (const r of receivables) {
      byParty.set(r.partyName, [...(byParty.get(r.partyName) ?? []), r.id]);
    }
    for (const [partyName, ids] of byParty) {
      const res = await createInvoiceForReceivables({
        actor: { id: ctx.user.id, name: ctx.user.name },
        receivableIds: ids,
        templateId: input.templateId || "statement",
        consolidatedPartyName: partyName,
      });
      if (res.ok && res.invoiceId) invoiceIds.push(res.invoiceId);
      else failures.push(`${partyName}: ${res.message}`);
    }
  } else {
    for (const id of input.receivableIds) {
      const res = await createInvoiceForReceivables({ actor: { id: ctx.user.id, name: ctx.user.name }, receivableIds: [id], templateId: input.templateId });
      if (res.ok && res.invoiceId) invoiceIds.push(res.invoiceId);
      else failures.push(res.message);
    }
  }

  revalidateCollections();
  const message = failures.length
    ? `${invoiceIds.length} invoice(s) generated; ${failures.length} failed: ${failures[0]}`
    : `${invoiceIds.length} invoice(s) generated.`;
  return { ok: invoiceIds.length > 0, message, invoiceIds };
}

export async function regenerateCollectionInvoice(id: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.generate" as PermissionKey, ctx.permissions);
  const invoice = await db.collectionInvoice.findFirst({ where: { id } });
  if (!invoice) return { ok: false, message: "Invoice not found." };
  await db.collectionInvoice.update({
    where: { id },
    data: { version: invoice.version + 1, updatedAt: nowIso() },
  });
  revalidateCollections();
  return { ok: true, message: `Invoice ${invoice.invoiceNo} regenerated (v${invoice.version + 1}).` };
}

export async function voidCollectionInvoice(id: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.generate" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can void invoices." };
  const invoice = await db.collectionInvoice.findFirst({ where: { id } });
  if (!invoice) return { ok: false, message: "Invoice not found." };
  await db.collectionInvoice.update({ where: { id }, data: { status: "void", updatedAt: nowIso() } });
  revalidateCollections();
  return { ok: true, message: `Invoice ${invoice.invoiceNo} voided.` };
}

// ---------------------------------------------------------------------------
// Standalone quotations
// ---------------------------------------------------------------------------

export type SaveCollectionQuotationInput = {
  id?: string;
  partyId?: string | null;
  partyType: string;
  partyName: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  description?: string;
  projectRef?: string;
  invoiceDate?: string | null;
  dueDate?: string | null;
  taxId?: string | null;
  amountTotal?: number;
  quotationConfig: string;
  showQuotationNote?: boolean;
  quotationNote?: string;
};

export type CollectionQuotationRow = CollectionInvoice & {
  quotationConfig: string;
  lines: { id: string; description: string; qty: number; rate: number; amount: number }[];
};

function quotationData(input: SaveCollectionQuotationInput) {
  const table = parseQuotationTable(input.quotationConfig);
  if (!table) return { ok: false as const, message: "Add at least one valid quotation table before saving." };
  const description = (input.description?.trim() || quotationTableDescription(table)).trim();
  if (!description) return { ok: false as const, message: "Add at least one quotation row before saving." };
  const amountTotal = quotationTableTotal(table);
  const checked = validateReceivableForm({
    partyName: input.partyName,
    contactPhone: input.contactPhone ?? "",
    description,
    amountTotal,
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    taxId: input.taxId,
  });
  if (!checked.ok) return { ok: false as const, message: checked.issues[0]?.message ?? "Check the required fields." };
  return {
    ok: true as const,
    value: {
      partyName: checked.value.partyName,
      contactName: input.contactName?.trim() ?? "",
      contactEmail: input.contactEmail?.trim() ?? "",
      contactPhone: checked.value.contactPhone,
      description: checked.value.description,
      projectRef: input.projectRef?.trim() ?? "",
      issueDate: checked.value.invoiceDate,
      dueDate: checked.value.dueDate,
      taxId: checked.value.taxId,
      total: checked.value.amountTotal,
      quotationConfig: JSON.stringify(table),
      showQuotationNote: Boolean(input.showQuotationNote),
      quotationNote: input.quotationNote?.trim() ?? "",
    },
  };
}

export async function saveCollectionQuotation(input: SaveCollectionQuotationInput): Promise<{ ok: boolean; message: string; id?: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.manage" as PermissionKey, ctx.permissions);
  const checked = quotationData(input);
  if (!checked.ok) return checked;

  const value = checked.value;
  try {
    const tenantId = await requireTenantId("Collections");
    if (input.id) {
      const existing = await db.collectionInvoice.findFirst({ where: { id: input.id, type: "quotation" } });
      if (!existing) return { ok: false, message: "Quotation not found." };
      const nameChanged = normalizePartyNameKey(existing.partyName) !== normalizePartyNameKey(value.partyName);
      const candidatePartyId =
        input.partyId !== undefined
          ? (nameChanged && input.partyId === (existing.partyId ?? null) ? null : input.partyId)
          : (nameChanged ? null : (existing.partyId ?? null));
      const linked = await ensureCollectionClientParty({
        tenantId: existing.tenantId || tenantId,
        partyId: candidatePartyId,
        partyName: value.partyName,
        taxId: value.taxId,
        contactPhone: value.contactPhone,
        contactEmail: value.contactEmail,
        allowEnrich: true,
      });
      await updateCollectionInvoiceSafe(input.id, {
        templateId: "quotation",
        type: "quotation",
        partyId: linked.partyId,
        partyName: value.partyName,
        contactName: value.contactName,
        contactEmail: value.contactEmail,
        contactPhone: value.contactPhone,
        taxId: value.taxId,
        description: value.description,
        projectRef: value.projectRef,
        quotationConfig: value.quotationConfig,
        showQuotationNote: value.showQuotationNote,
        quotationNote: value.quotationNote,
        issueDate: value.issueDate,
        dueDate: value.dueDate,
        subtotal: value.total,
        tax: 0,
        total: value.total,
        updatedAt: nowIso(),
      });
      await db.collectionInvoiceLine.deleteMany({ where: { invoiceId: input.id } });
      await db.collectionInvoiceLine.create({
        data: {
          invoiceId: input.id,
          receivableId: null,
          description: value.description,
          qty: 1,
          rate: value.total,
          amount: value.total,
        },
      });
      revalidateCollections();
      if (linked.created || linked.enriched) {
        revalidatePath("/maintain/clients");
        revalidatePath("/");
      }
      return { ok: true, message: "Quotation updated.", id: input.id };
    }

    const linked = await ensureCollectionClientParty({
      tenantId,
      partyId: input.partyId ?? null,
      partyName: value.partyName,
      taxId: value.taxId,
      contactPhone: value.contactPhone,
      contactEmail: value.contactEmail,
      allowEnrich: true,
    });
    const invoiceNo = await nextCollectionInvoiceNo();
    const created = await createCollectionInvoiceSafe({
      invoiceNo,
      receivableId: null,
      partyId: linked.partyId,
      templateId: "quotation",
      type: "quotation",
      partyName: value.partyName,
      contactName: value.contactName,
      contactEmail: value.contactEmail,
      contactPhone: value.contactPhone,
      taxId: value.taxId,
      description: value.description,
      projectRef: value.projectRef,
      quotationConfig: value.quotationConfig,
      showQuotationNote: value.showQuotationNote,
      quotationNote: value.quotationNote,
      issueDate: value.issueDate,
      dueDate: value.dueDate,
      currency: "PKR",
      subtotal: value.total,
      tax: 0,
      total: value.total,
      status: "final",
      version: 1,
      createdBy: ctx.user.id,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    await db.collectionInvoiceLine.create({
      data: {
        invoiceId: created.id,
        receivableId: null,
        description: value.description,
        qty: 1,
        rate: value.total,
        amount: value.total,
      },
    });
    revalidateCollections();
    if (linked.created || linked.enriched) {
      revalidatePath("/maintain/clients");
      revalidatePath("/");
    }
    return { ok: true, message: `Quotation ${invoiceNo} saved.`, id: created.id };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save quotation." };
  }
}

export async function listCollectionQuotations(): Promise<CollectionQuotationRow[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.quotations.view" as PermissionKey, ctx.permissions);
  const invoices = await db.collectionInvoice.findMany({ where: { type: "quotation" }, orderBy: { createdAt: "desc" } });
  if (!invoices.length) return [];
  const lines = await db.collectionInvoiceLine.findMany({ where: { invoiceId: { in: invoices.map((invoice) => invoice.id) } } });
  const linesByInvoice = new Map<string, CollectionQuotationRow["lines"]>();
  for (const line of lines) {
    const current = linesByInvoice.get(line.invoiceId) ?? [];
    current.push({ id: line.id, description: line.description, qty: Number(line.qty) || 1, rate: Number(line.rate) || 0, amount: Number(line.amount) || 0 });
    linesByInvoice.set(line.invoiceId, current);
  }
  return invoices.map((invoice) => ({
    ...invoice,
    subtotal: Number(invoice.subtotal) || 0,
    tax: Number(invoice.tax) || 0,
    total: Number(invoice.total) || 0,
    quotationConfig: invoice.quotationConfig ?? "",
    lines: linesByInvoice.get(invoice.id) ?? [],
  }));
}

// ---------------------------------------------------------------------------
// Invoice list + dispatch
// ---------------------------------------------------------------------------

export type CollectionInvoiceRow = CollectionInvoice & {
  receivableRef: string;
  lastDispatch: { channel: string; status: string; sentAt: string; error: string } | null;
};

export async function listCollectionInvoices(): Promise<CollectionInvoiceRow[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoices.view" as PermissionKey, ctx.permissions);

  const [invoices, receivables, dispatches] = await Promise.all([
    db.collectionInvoice.findMany({ orderBy: { createdAt: "desc" } }),
    db.receivable.findMany({ select: "id,referenceNo" }),
    db.collectionDispatchLog.findMany({ orderBy: { sentAt: "desc" } }),
  ]);
  const rMap = new Map(receivables.map((r) => [r.id, r.referenceNo]));
  const lastByInvoice = new Map<string, (typeof dispatches)[number]>();
  for (const d of dispatches) {
    if (d.invoiceId && !lastByInvoice.has(d.invoiceId)) lastByInvoice.set(d.invoiceId, d);
  }

  return invoices.map((i) => {
    const last = lastByInvoice.get(i.id) ?? null;
    return {
      ...i,
      subtotal: Number(i.subtotal) || 0,
      tax: Number(i.tax) || 0,
      total: Number(i.total) || 0,
      receivableRef: i.receivableId ? (rMap.get(i.receivableId) ?? "") : "",
      lastDispatch: last
        ? { channel: last.channel, status: last.status, sentAt: last.sentAt, error: last.error }
        : null,
    };
  });
}

export type DispatchLogRow = {
  id: string;
  invoiceNo: string;
  receivableRef: string;
  channel: string;
  recipient: string;
  status: string;
  error: string;
  sentAt: string;
};

export async function listCollectionDispatchLog(): Promise<DispatchLogRow[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoices.view" as PermissionKey, ctx.permissions);

  const [logs, invoices, receivables] = await Promise.all([
    db.collectionDispatchLog.findMany({ orderBy: { sentAt: "desc" }, take: 200 }),
    db.collectionInvoice.findMany({ select: "id,invoiceNo" }),
    db.receivable.findMany({ select: "id,referenceNo" }),
  ]);
  const iMap = new Map(invoices.map((i) => [i.id, i.invoiceNo]));
  const rMap = new Map(receivables.map((r) => [r.id, r.referenceNo]));

  return logs.map((l) => ({
    id: l.id,
    invoiceNo: l.invoiceId ? (iMap.get(l.invoiceId) ?? "") : "",
    receivableRef: rMap.get(l.receivableId) ?? "",
    channel: l.channel,
    recipient: l.recipient,
    status: l.status,
    error: l.error,
    sentAt: l.sentAt,
  }));
}

export type PartyPendingInvoice = {
  id: string;
  invoiceNo: string;
  issueDate: string;
  total: number;
  /** Invoice template of the source sale document (sales invoice, electricity bill, monthly rental). */
  billTypeId: string;
  /** Successful sends of this invoice so far, per channel. */
  sends: { email: number; whatsapp: number };
  /** Still due (not yet combined or paid). Only these are selected by default and can be combined. */
  pending: boolean;
};

/** Successful sends per invoice, split by channel. Each dispatch row is one channel delivery. */
async function sendCountsByInvoice(invoiceIds: string[]): Promise<Map<string, { email: number; whatsapp: number }>> {
  const counts = new Map<string, { email: number; whatsapp: number }>();
  if (!invoiceIds.length) return counts;
  const logs = await db.collectionDispatchLog.findMany({
    where: { invoiceId: { in: invoiceIds }, status: { in: ["sent", "delivered"] } },
    select: "invoiceId,channel",
  });
  for (const log of logs) {
    if (!log.invoiceId) continue;
    const entry = counts.get(log.invoiceId) ?? { email: 0, whatsapp: 0 };
    if (log.channel === "email") entry.email += 1;
    else if (log.channel === "whatsapp") entry.whatsapp += 1;
    counts.set(log.invoiceId, entry);
  }
  return counts;
}

function toMergeInput(invoice: CollectionInvoice, receivable: Receivable | null): MergeInvoiceInput {
  return {
    id: invoice.id,
    invoiceNo: invoice.invoiceNo,
    issueDate: String(invoice.issueDate ?? ""),
    dueDate: invoice.dueDate,
    total: Number(invoice.total) || 0,
    previousBalance: Number(invoice.previousBalance) || 0,
    previousBalanceItems: normalizePreviousBalanceItems(invoice.previousBalanceItems),
    status: invoice.status,
    mergedIntoId: invoice.mergedIntoId ?? null,
    receivableId: receivable?.id ?? null,
    sourceDocumentId: receivable?.sourceDocumentId ?? null,
    partyId: receivable?.partyId ?? invoice.partyId ?? null,
    partyName: receivable?.partyName || invoice.partyName,
    receivableStatus: receivable?.status ?? "",
    receivableDeleted: !receivable || Boolean(receivable.deletedAt),
    outstanding: receivable ? outstandingOf(receivable) : 0,
  };
}

async function loadPartyMergeInputs(invoiceId: string): Promise<MergeInvoiceInput[]> {
  const anchorInv = await db.collectionInvoice.findFirst({ where: { id: invoiceId } });
  if (!anchorInv) return [];
  const anchorRec = anchorInv.receivableId
    ? await db.receivable.findFirst({ where: { id: anchorInv.receivableId } })
    : null;
  const partyName = (anchorRec?.partyName || anchorInv.partyName || "").trim();
  if (!partyName) return [];

  // Scope reads to receivables matching this party ID (or name) instead of scanning the entire tenant.
  const receivables = anchorRec?.partyId
    ? await db.receivable.findMany({ where: { deletedAt: null, partyId: anchorRec.partyId } })
    : await db.receivable.findMany({
        where: { deletedAt: null, partyName: { contains: partyName } },
      });
  const recMap = new Map(receivables.map((row) => [row.id, row]));
  if (anchorRec && !recMap.has(anchorRec.id)) recMap.set(anchorRec.id, anchorRec);
  const recIds = [...recMap.keys()];
  const invoices = recIds.length
    ? await db.collectionInvoice.findMany({
        // Merged originals stay in: the send picker lists them as sent. Merge rules still refuse them (isPendingMergeInvoice).
        where: { receivableId: { in: recIds }, status: { not: "void" } },
      })
    : [];
  if (!invoices.some((inv) => inv.id === anchorInv.id)) invoices.push(anchorInv);
  return invoices.map((invoice) =>
    toMergeInput(invoice, invoice.receivableId ? (recMap.get(invoice.receivableId) ?? null) : null),
  );
}

/** Invoice template per pending invoice, read from its receivable's source sale document. Sales invoices are the default. */
async function billTypeIdsForInvoices(rows: MergeInvoiceInput[]): Promise<Map<string, string>> {
  const docIds = [...new Set(rows.map((row) => row.sourceDocumentId).filter((id): id is string => Boolean(id)))];
  const docs = docIds.length
    ? await db.document.findMany({ where: { id: { in: docIds } }, select: "id,invoiceTemplateId" })
    : [];
  const templateByDoc = new Map(docs.map((d) => [d.id, d.invoiceTemplateId ?? null]));
  return new Map(
    rows.map((row) => [
      row.id,
      (row.sourceDocumentId ? templateByDoc.get(row.sourceDocumentId) : null) ?? STANDARD_INVOICE_TEMPLATE_ID,
    ]),
  );
}

/** Pending collection invoices for the same party as `invoiceId`. */

async function listPartyPendingInvoicesImpl(invoiceId: string): Promise<{
  partyName: string;
  invoices: PartyPendingInvoice[];
  /** True when WhatsApp Billing is on for this company and its sending account is ready. */
  whatsAppAvailable: boolean;
}> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.send" as PermissionKey, ctx.permissions);

  const rows = await loadPartyMergeInputs(invoiceId);
  const listed = invoicesForSendPicker(invoiceId, rows);
  const billTypeById = await billTypeIdsForInvoices(listed);
  // Backup / rental bills show the live payable total (the same amount their PDF prints).
  const liveTotals = await liveBillPayableByReceivable(
    await requireTenantId("CollectionInvoice"),
    listed.map((row) => row.receivableId ?? ""),
  );
  // An original merged into a statement shares the statement's sends, so both count toward its chips.
  const sendsById = await sendCountsByInvoice(
    listed.flatMap((row) => (row.mergedIntoId ? [row.id, row.mergedIntoId] : [row.id])),
  );
  const sendsFor = (row: MergeInvoiceInput) => {
    const own = sendsById.get(row.id) ?? { email: 0, whatsapp: 0 };
    const via = row.mergedIntoId ? (sendsById.get(row.mergedIntoId) ?? { email: 0, whatsapp: 0 }) : { email: 0, whatsapp: 0 };
    return { email: own.email + via.email, whatsapp: own.whatsapp + via.whatsapp };
  };
  let whatsAppAvailable = false;
  if (hasPermission("collections.whatsapp.send" as PermissionKey, ctx.permissions)) {
    try {
      const tenantId = await requireTenantId("CollectionInvoice");
      whatsAppAvailable = (await resolveCompanyWhatsAppSendingAccount(tenantId)).status === "ready";
    } catch {
      whatsAppAvailable = false;
    }
  }
  return {
    whatsAppAvailable,
    partyName: listed[0]?.partyName ?? rows.find((row) => row.id === invoiceId)?.partyName ?? "",
    invoices: listed.map((row) => ({
      id: row.id,
      invoiceNo: row.invoiceNo,
      issueDate: row.issueDate.slice(0, 10),
      total: (row.receivableId && liveTotals.get(row.receivableId)) || row.total,
      billTypeId: billTypeById.get(row.id) ?? STANDARD_INVOICE_TEMPLATE_ID,
      sends: sendsFor(row),
      pending: isPendingMergeInvoice(row),
    })),
  };
}

async function mergePendingCollectionInvoices(
  ctx: Ctx,
  ids: string[],
  anchorInvoiceId: string,
): Promise<{ ok: boolean; message: string; invoiceId?: string; invoiceNo?: string }> {
  const uniqueIds = [...new Set(ids)];
  const rawInvoices = uniqueIds.length
    ? await db.collectionInvoice.findMany({ where: { id: { in: uniqueIds } } })
    : [];
  const recIds = [...new Set(rawInvoices.map((inv) => inv.receivableId).filter((id): id is string => Boolean(id)))];
  const receivables = recIds.length
    ? await db.receivable.findMany({ where: { id: { in: recIds } } })
    : [];
  const receivablesById = new Map(receivables.map((row) => [row.id, row]));
  const rows = rawInvoices.map((invoice) =>
    toMergeInput(invoice, invoice.receivableId ? (receivablesById.get(invoice.receivableId) ?? null) : null),
  );
  const selected = uniqueIds.map((id) => rows.find((row) => row.id === id)).filter((row): row is MergeInvoiceInput => Boolean(row));
  if (selected.length !== uniqueIds.length) {
    return { ok: false, message: "One or more invoices were not found." };
  }
  const check = validateMergeSelection(selected);
  if (!check.ok) return check;

  for (const id of uniqueIds) {
    const fresh = await db.collectionInvoice.findFirst({ where: { id } });
    if (!fresh || fresh.status === "void" || fresh.mergedIntoId) {
      return { ok: false, message: "One of those invoices can no longer be merged." };
    }
  }

  const ordered = sortMergeInvoices(selected);
  const anchor = selected.find((row) => row.id === anchorInvoiceId) ?? ordered[0]!;
  const settings = await loadCollectionsSettings();
  const invoiceNo = await nextCollectionInvoiceNo();
  const dueDates = selected.map((row) => row.dueDate).filter((date): date is string => Boolean(date)).sort();
  const dueDate =
    dueDates[0] ?? new Date(Date.now() + settings.defaultDueDays * 86_400_000).toISOString().slice(0, 10);
  const lines = mergedStatementLines(ordered);
  const previousBalance = mergedPreviousBalance(selected);
  const previousBalanceItems =
    previousBalance > 0
      ? fitPreviousBalanceItems(normalizePreviousBalanceItems(ordered[0]?.previousBalanceItems), previousBalance)
      : [];
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const total = subtotal + previousBalance;

  const invoice = await createCollectionInvoiceSafe({
    invoiceNo,
    receivableId: anchor.receivableId,
    partyId: anchor.partyId ?? null,
    templateId: "statement",
    type: "statement",
    partyName: anchor.partyName,
    issueDate: todayIso(),
    dueDate,
    currency: "PKR",
    subtotal,
    tax: 0,
    previousBalance,
    previousBalanceItems,
    total,
    status: "final",
    version: 1,
    createdBy: ctx.user.id,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  });

  for (let index = 0; index < ordered.length; index += 1) {
    const source = ordered[index]!;
    const line = lines[index]!;
    await db.collectionInvoiceLine.create({
      data: {
        invoiceId: invoice.id,
        receivableId: source.receivableId,
        description: line.description,
        qty: line.qty,
        rate: line.rate,
        amount: line.amount,
      },
    });
  }

  const linked: string[] = [];
  for (const source of selected) {
    const fresh = await db.collectionInvoice.findFirst({ where: { id: source.id } });
    if (!fresh || fresh.mergedIntoId || fresh.status === "void") {
      for (const id of linked) {
        await db.collectionInvoice.update({
          where: { id },
          data: { mergedIntoId: null, updatedAt: nowIso() },
        });
      }
      await db.collectionInvoice.update({
        where: { id: invoice.id },
        data: { status: "void", updatedAt: nowIso() },
      });
      return { ok: false, message: "One of those invoices was already merged." };
    }
    await db.collectionInvoice.update({
      where: { id: source.id },
      data: { mergedIntoId: invoice.id, updatedAt: nowIso() },
    });
    linked.push(source.id);
  }

  return { ok: true, message: `Merged into ${invoiceNo}.`, invoiceId: invoice.id, invoiceNo };
}

/** The addresses a collection invoice can be emailed to: the receivable's contact first, then the client's saved emails. */
export async function getInvoiceEmailOptions(invoiceId: string): Promise<string[]> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.send" as PermissionKey, ctx.permissions);
  const invoice = await db.collectionInvoice.findFirst({ where: { id: invoiceId } });
  if (!invoice) return [];
  const receivable = await db.receivable.findFirst({ where: { id: invoice.receivableId } });
  if (!receivable) return [];
  const party = receivable.partyId ? await db.party.findFirst({ where: { id: receivable.partyId } }) : null;
  return mergeAddressLists([receivable.contactEmail ?? ""], partyEmailList(party)).filter(isValidEmail);
}

async function sendCollectionInvoiceImpl(input: {
  invoiceId: string;
  /** When two or more ids are sent, they are merged into one statement and that statement is sent. */
  mergeInvoiceIds?: string[];
  channels: ("whatsapp" | "email")[];
  recipientEmail?: string;
  /** CC list from the send dialog (pre-filled from the company default). Email channel only. */
  cc?: string[];
  recipientPhone?: string;
  message?: string;
}): Promise<{ ok: boolean; message: string; results: { channel: string; ok: boolean; message: string }[] }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.send" as PermissionKey, ctx.permissions);

  if (!input.channels.length) return { ok: false, message: "Pick at least one channel.", results: [] };

  const emailsChecked = input.channels.includes("email") && input.recipientEmail?.trim() ? normalizeToList(input.recipientEmail) : null;
  if (emailsChecked && !emailsChecked.ok) return { ok: false, message: emailsChecked.message, results: [] };
  const ccChecked = input.cc ? normalizeCcList(input.cc, emailsChecked?.ok ? emailsChecked.to : input.recipientEmail ?? "") : null;
  if (ccChecked && !ccChecked.ok) return { ok: false, message: ccChecked.message, results: [] };

  const mergeIds = [...new Set((input.mergeInvoiceIds ?? []).map((id) => id.trim()).filter(Boolean))];
  let targetId = input.invoiceId;
  let mergedNo = "";
  if (mergeIds.length >= 2) {
    const merged = await mergePendingCollectionInvoices(ctx, mergeIds, input.invoiceId);
    if (!merged.ok || !merged.invoiceId) return { ok: false, message: merged.message, results: [] };
    targetId = merged.invoiceId;
    mergedNo = merged.invoiceNo ?? "";
  } else if (mergeIds.length === 1) {
    targetId = mergeIds[0]!;
  }

  const target = await db.collectionInvoice.findFirst({ where: { id: targetId } });
  if (!target) return { ok: false, message: "Invoice not found.", results: [] };
  // A merged invoice is only re-sent when the user picked it alone; a combined selection never merges it again.
  const explicitResend = mergeIds.length === 1;
  if (target.mergedIntoId && !explicitResend) {
    return {
      ok: false,
      message: "This invoice was merged into another invoice. Send that invoice instead.",
      results: [],
    };
  }
  if (target.status === "void") return { ok: false, message: "Cannot send a void invoice.", results: [] };

  const results: { channel: string; ok: boolean; message: string }[] = [];
  for (const channel of input.channels) {
    const res = await dispatchCollectionInvoice({
      invoiceId: targetId,
      channel,
      recipientOverride: channel === "email" ? input.recipientEmail : input.recipientPhone,
      ...(channel === "email" && ccChecked ? { cc: ccChecked.cc } : {}),
      messageOverride: input.message,
      sentBy: { id: ctx.user.id, name: ctx.user.name },
      allowMerged: explicitResend && Boolean(target.mergedIntoId),
    });
    results.push({ channel, ...res });
  }

  revalidateCollections();
  const okCount = results.filter((r) => r.ok).length;
  const channelMessage = results.map((r) => `${r.channel === "whatsapp" ? "WhatsApp" : "Email"}: ${r.message}`).join(" ");
  return {
    ok: okCount > 0,
    message:
      mergedNo && okCount === 0
        ? `Merged into ${mergedNo}, but nothing was sent. ${channelMessage}`
        : mergedNo
          ? `Merged into ${mergedNo}. ${channelMessage}`
          : channelMessage,
    results,
  };
}

/**
 * Generate-inside-send: makes sure every receivable has an active collection invoice, creating the missing ones
 * (the given structure, or each bill type's default). Receivables that already have one are left untouched.
 */
export async function ensureReceivableInvoices(input: {
  receivableIds: string[];
  /** Blank uses each bill type's default structure. */
  templateId?: string;
}): Promise<{
  ok: boolean;
  message: string;
  invoices: { receivableId: string; invoiceId: string }[];
  created: number;
  failures: { receivableId: string; message: string }[];
}> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.generate" as PermissionKey, ctx.permissions);
  const ids = [...new Set((input.receivableIds ?? []).map((id) => id.trim()).filter(Boolean))].slice(0, 200);
  if (!ids.length) return { ok: false, message: "Select at least one receivable.", invoices: [], created: 0, failures: [] };

  const result = await ensureCollectionInvoices({
    actor: { id: ctx.user.id, name: ctx.user.name },
    receivableIds: ids,
    templateId: input.templateId?.trim() || undefined,
  });
  if (result.createdCount > 0) revalidateCollections();
  const failures = [...result.failures].map(([receivableId, message]) => ({ receivableId, message }));
  return {
    ok: failures.length === 0,
    message: failures.length
      ? `${result.invoiceByReceivable.size} ready; ${failures.length} could not be generated: ${failures[0]!.message}`
      : result.createdCount
        ? `${result.createdCount} invoice${result.createdCount === 1 ? "" : "s"} generated.`
        : "Invoices already exist.",
    invoices: [...result.invoiceByReceivable].map(([receivableId, invoiceId]) => ({ receivableId, invoiceId })),
    created: result.createdCount,
    failures,
  };
}

/** What the send dialog can offer this user: WhatsApp (company account ready and permitted) and generate-inside-send. */
export async function getSendChannelAvailability(): Promise<{ email: boolean; whatsAppAvailable: boolean; canGenerate: boolean }> {
  const ctx = await requireSessionPermissions();
  const canSend = hasPermission("collections.invoice.send" as PermissionKey, ctx.permissions);
  let whatsAppAvailable = false;
  if (hasPermission("collections.whatsapp.send" as PermissionKey, ctx.permissions)) {
    try {
      const tenantId = await requireTenantId("CollectionInvoice");
      whatsAppAvailable = (await resolveCompanyWhatsAppSendingAccount(tenantId)).status === "ready";
    } catch {
      whatsAppAvailable = false;
    }
  }
  return {
    email: canSend,
    whatsAppAvailable,
    canGenerate: hasPermission("collections.invoice.generate" as PermissionKey, ctx.permissions),
  };
}

export async function retryCollectionDispatch(logId: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.invoice.send" as PermissionKey, ctx.permissions);

  const log = await db.collectionDispatchLog.findFirst({ where: { id: logId } });
  if (!log) return { ok: false, message: "Dispatch log not found." };
  if (!log.invoiceId) return { ok: false, message: "No invoice linked to this dispatch." };

  const res = await dispatchCollectionInvoice({
    invoiceId: log.invoiceId,
    channel: log.channel,
    recipientOverride: log.recipient || undefined,
    sentBy: { id: ctx.user.id, name: ctx.user.name },
    retryOf: log.id,
  });
  revalidateCollections();
  return res;
}

// CPU metering wrappers (audit #3): each one makes the action visible under its own label.
export async function listCollectionTemplates(...args: Parameters<typeof listCollectionTemplatesImpl>): ReturnType<typeof listCollectionTemplatesImpl> {
  return meterCpu("action:collections-invoices.listCollectionTemplates", () => listCollectionTemplatesImpl(...args));
}
export async function generateCollectionInvoices(...args: Parameters<typeof generateCollectionInvoicesImpl>): ReturnType<typeof generateCollectionInvoicesImpl> {
  return meterCpu("action:collections-invoices.generateCollectionInvoices", () => generateCollectionInvoicesImpl(...args));
}
export async function sendCollectionInvoice(...args: Parameters<typeof sendCollectionInvoiceImpl>): ReturnType<typeof sendCollectionInvoiceImpl> {
  return meterCpu("action:collections-invoices.sendCollectionInvoice", () => sendCollectionInvoiceImpl(...args));
}
export async function listPartyPendingInvoices(...args: Parameters<typeof listPartyPendingInvoicesImpl>): ReturnType<typeof listPartyPendingInvoicesImpl> {
  return meterCpu("action:collections-invoices.listPartyPendingInvoices", () => listPartyPendingInvoicesImpl(...args));
}
