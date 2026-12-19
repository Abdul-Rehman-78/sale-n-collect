"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  clearAppSetting,
  getAppSetting,
  INVOICE_FBR_PLACEMENT_KEY,
  INVOICE_FOOTER_KEY,
  INVOICE_LOGO_KEY,
  INVOICE_LOGO_OFFSET_KEY,
  INVOICE_LOGO_POSITION_KEY,
  INVOICE_LOGO_SIZE_KEY,
  INVOICE_PRINT_OPTIONS_KEY,
  setAppSetting,
} from "@/lib/app-settings";
import { dataUrlByteLength } from "@/lib/storage-quota/evaluate";
import { adjustCompanyFileStorageBytes, assertStorageAllowance } from "@/lib/storage-quota/server";
import {
  FOOTER_MAX_LENGTH,
  normalizeNotesLabel,
  parseLogoSize,
  type InvoiceFooter,
  parsePrintFormatTemplateBody,
  type FbrBlockAlign,
  type LogoPosition,
  parseCustomBlocks,
  parseCompanyScale,
  parseHeaderOffsets,
  parseBlockStyles,
  type PrintFormatOptions,
  type PrintFormatTemplateSummary,
} from "@/lib/print-format-editor";
import {
  getDefaultPrintTemplateId,
  setDefaultPrintTemplateId,
} from "@/lib/invoice-print-template-store";
import { saveTenantTemplateOverride } from "@/lib/templates/service";
import { currentTenantId, PLATFORM_TENANT } from "@/lib/tenant-scope";
import { PermissionDeniedError, type PermissionKey } from "@/lib/permissions";
import { requireRequestPermission } from "@/lib/permissions/request-access";

const MAX_LOGO_BYTES = 512_000;

const PRINT_FORMATS_VIEW = "settings.print_formats.view" as PermissionKey;
const PRINT_FORMATS_UPDATE = "settings.print_formats.update" as PermissionKey;

function permissionError(err: unknown) {
  if (err instanceof PermissionDeniedError) {
    return { ok: false as const, error: err.message };
  }
  throw err;
}

async function requirePrintFormatsView() {
  await requireRequestPermission(PRINT_FORMATS_VIEW);
}

async function requirePrintFormatsUpdate() {
  await requireRequestPermission(PRINT_FORMATS_UPDATE);
}

const ALLOWED_LOGO_MIME_PREFIXES = [
  "data:image/png;",
  "data:image/jpeg;",
  "data:image/jpg;",
  "data:image/webp;",
];

function validateLogoData(logoData: string) {
  // Allowlist raster formats only — SVG is rejected so a future inline render
  // cannot turn a stored logo into stored XSS.
  const normalized = logoData.trim().toLowerCase();
  if (!ALLOWED_LOGO_MIME_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return { ok: false as const, error: "Upload a PNG, JPG, or WebP logo." };
  }

  const base64 = logoData.split(",")[1] || "";
  const byteLength = Math.ceil((base64.length * 3) / 4);
  if (byteLength > MAX_LOGO_BYTES) {
    return { ok: false as const, error: "Logo must be 500 KB or smaller." };
  }

  return { ok: true as const };
}

function readPrintOptions(formData: FormData): PrintFormatOptions {
  let customBlocks: unknown = [];
  let headerOffsets: unknown = null;
  let blockStyles: unknown = null;
  try {
    customBlocks = JSON.parse(String(formData.get("customBlocks") || "[]"));
    headerOffsets = JSON.parse(String(formData.get("headerOffsets") || "null"));
    blockStyles = JSON.parse(String(formData.get("blockStyles") || "null"));
  } catch {
    customBlocks = [];
    headerOffsets = null;
    blockStyles = null;
  }
  return {
    customBlocks: parseCustomBlocks(customBlocks),
    headerOffsets: parseHeaderOffsets(headerOffsets),
    blockStyles: parseBlockStyles(blockStyles),
    companyScale: parseCompanyScale(formData.get("companyScale")),
    notesScale: parseCompanyScale(formData.get("notesScale")),
    footerScale: parseCompanyScale(formData.get("footerScale")),
    showPoNo: formData.get("showPoNo") === "on",
    showDeliveryChallanNo: formData.get("showDeliveryChallanNo") === "on",
    showNotes: formData.get("showNotes") === "on",
    showSellerAddress: formData.get("showSellerAddress") === "on",
    showBuyerAddress: formData.get("showBuyerAddress") === "on",
    showNtn: formData.get("showNtn") === "on",
    showStrn: formData.get("showStrn") === "on",
    showLineSalesTax: formData.get("showLineSalesTax") === "on",
    showLineFurtherTax: formData.get("showLineFurtherTax") === "on",
    showHsCode: formData.get("showHsCode") === "on",
    showTaxRate: formData.get("showTaxRate") === "on",
  };
}

const FOOTER_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readInvoiceFooter(formData: FormData): { ok: true; value: InvoiceFooter } | { ok: false; error: string } {
  const value: InvoiceFooter = {
    address: String(formData.get("footerAddress") || "").trim(),
    email: String(formData.get("footerEmail") || "").trim(),
    phone: String(formData.get("footerPhone") || "").trim(),
    landline: String(formData.get("footerLandline") || "").trim(),
    notes: String(formData.get("footerNotes") || "").trim(),
  };
  if (Object.values(value).some((line) => line.length > FOOTER_MAX_LENGTH)) {
    return { ok: false as const, error: `Footer lines must be ${FOOTER_MAX_LENGTH} characters or fewer.` };
  }
  if (value.email && !FOOTER_EMAIL_PATTERN.test(value.email)) {
    return { ok: false as const, error: "Enter a valid footer email address, or leave it empty." };
  }
  return { ok: true as const, value };
}

function readFbrAlign(raw: string): FbrBlockAlign {
  if (raw === "left" || raw === "center" || raw === "right") return raw;
  if (raw === "title-left") return "left";
  if (raw === "title-center" || raw === "below-title") return "center";
  if (raw === "title-right") return "right";
  return "right";
}

export async function listPrintFormatTemplates(): Promise<PrintFormatTemplateSummary[]> {
  try {
    await requirePrintFormatsView();
  } catch (err) {
    permissionError(err);
    return [];
  }

  const rows = await db.printFormat.findMany({
    orderBy: { name: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    valid: Boolean(parsePrintFormatTemplateBody(row.body)),
  }));
}

export async function getPrintFormatTemplate(id: string) {
  try {
    await requirePrintFormatsView();
  } catch (err) {
    return permissionError(err);
  }

  const row = await db.printFormat.findFirst({ where: { id } });
  if (!row) return { ok: false as const, error: "Template not found." };
  const body = parsePrintFormatTemplateBody(row.body);
  if (!body) {
    return {
      ok: false as const,
      error: "This template uses an old or invalid format. Delete it and save a new template.",
    };
  }
  return { ok: true as const, name: row.name, body };
}

export async function savePrintFormatTemplate(formData: FormData) {
  try {
    await requirePrintFormatsUpdate();
  } catch (err) {
    return permissionError(err);
  }

  const name = String(formData.get("templateName") || "").trim();
  if (!name) return { ok: false as const, error: "Enter a template name." };

  const bodyRaw = String(formData.get("templateBody") || "").trim();
  if (!bodyRaw) {
    return { ok: false as const, error: "Template data is missing. Save the template again from Print Formats." };
  }

  const body = parsePrintFormatTemplateBody(bodyRaw);
  if (!body) {
    return {
      ok: false as const,
      error: "Template data could not be read. Refresh the page and try saving again.",
    };
  }

  const existing = await db.printFormat.findFirst({ where: { name } });
  const tenantId = await currentTenantId();
  const nextLogoBytes = dataUrlByteLength(body.logoData);
  const prevLogoBytes = existing ? dataUrlByteLength(parsePrintFormatTemplateBody(existing.body)?.logoData) : 0;
  const deltaLogoBytes = nextLogoBytes - prevLogoBytes;
  if (tenantId && tenantId !== PLATFORM_TENANT && deltaLogoBytes > 0) {
    const allowance = await assertStorageAllowance(tenantId, deltaLogoBytes);
    if (!allowance.ok) return { ok: false as const, error: allowance.message };
  }

  if (existing) {
    await db.printFormat.update({ where: { id: existing.id }, data: { body: bodyRaw } });
    if (tenantId && tenantId !== PLATFORM_TENANT && (deltaLogoBytes !== 0 || (prevLogoBytes === 0 && nextLogoBytes > 0))) {
      await adjustCompanyFileStorageBytes(
        tenantId,
        "brandingLogoBytes",
        deltaLogoBytes,
        prevLogoBytes > 0 ? (nextLogoBytes > 0 ? 0 : -1) : nextLogoBytes > 0 ? 1 : 0,
      );
    }
    revalidatePath("/maintain/print-formats");
    return { ok: true as const, id: existing.id, name };
  }

  const created = await db.printFormat.create({ data: { name, body: bodyRaw } });
  if (tenantId && tenantId !== PLATFORM_TENANT && nextLogoBytes > 0) {
    await adjustCompanyFileStorageBytes(tenantId, "brandingLogoBytes", nextLogoBytes, 1);
  }
  revalidatePath("/maintain/print-formats");
  return { ok: true as const, id: created.id, name };
}

export async function deletePrintFormatTemplate(id: string) {
  try {
    await requirePrintFormatsUpdate();
  } catch (err) {
    return permissionError(err);
  }

  const existing = await db.printFormat.findFirst({ where: { id } });
  const prevLogoBytes = existing ? dataUrlByteLength(parsePrintFormatTemplateBody(existing.body)?.logoData) : 0;
  await db.printFormat.deleteMany({ where: { id } });
  const tenantId = await currentTenantId();
  if (tenantId && tenantId !== PLATFORM_TENANT && prevLogoBytes > 0) {
    await adjustCompanyFileStorageBytes(tenantId, "brandingLogoBytes", -prevLogoBytes, -1);
  }
  const defaultId = await getDefaultPrintTemplateId();
  if (defaultId === id) await setDefaultPrintTemplateId(null);
  revalidatePath("/maintain/print-formats");
  revalidatePath("/docs");
  return { ok: true as const };
}

export async function saveDefaultPrintTemplate(templateId: string | null) {
  try {
    await requirePrintFormatsUpdate();
  } catch (err) {
    return permissionError(err);
  }

  if (templateId) {
    const row = await db.printFormat.findFirst({ where: { id: templateId } });
    if (!row || !parsePrintFormatTemplateBody(row.body)) {
      return { ok: false as const, error: "Choose a valid print template." };
    }
  }
  await setDefaultPrintTemplateId(templateId);
  revalidatePath("/maintain/print-formats");
  revalidatePath("/docs");
  return { ok: true as const };
}

export async function getPrintTemplatePickerData(documentId?: string | null) {
  try {
    await requirePrintFormatsView();
  } catch (err) {
    permissionError(err);
    return {
      templates: [],
      defaultTemplateId: null,
      selectedTemplateId: "",
    };
  }

  const [templates, defaultTemplateId] = await Promise.all([
    listPrintFormatTemplates(),
    getDefaultPrintTemplateId(),
  ]);
  const validTemplates = templates.filter((template) => template.valid);
  let selectedTemplateId = defaultTemplateId;
  if (documentId) {
    const { getDocumentPrintTemplateId } = await import("@/lib/invoice-print-template-store");
    selectedTemplateId = (await getDocumentPrintTemplateId(documentId)) || defaultTemplateId;
  }
  return {
    templates: validTemplates,
    defaultTemplateId,
    selectedTemplateId: selectedTemplateId && validTemplates.some((t) => t.id === selectedTemplateId)
      ? selectedTemplateId
      : "",
  };
}

export async function savePrintFormatSettings(formData: FormData) {
  try {
    await requirePrintFormatsUpdate();
  } catch (err) {
    return permissionError(err);
  }

  const logoData = String(formData.get("logoData") || "").trim();
  const logoPosition = String(formData.get("logoPosition") || "left") as LogoPosition;
  const position: LogoPosition = logoPosition === "right" ? "right" : "left";
  const logoSize = parseLogoSize(String(formData.get("logoSize") || ""));
  const fbrAlign = readFbrAlign(String(formData.get("fbrAlign") || formData.get("fbrZone") || "right"));
  const printOptions = readPrintOptions(formData);
  const notesLabel = normalizeNotesLabel(String(formData.get("notesLabel") || ""));
  const footer = readInvoiceFooter(formData);
  if (!footer.ok) return footer;

  const tenantId = await currentTenantId();
  const prevLogoBytes = tenantId && tenantId !== PLATFORM_TENANT
    ? dataUrlByteLength(await getAppSetting(INVOICE_LOGO_KEY))
    : 0;
  const nextLogoBytes = logoData ? dataUrlByteLength(logoData) : 0;
  const deltaLogoBytes = nextLogoBytes - prevLogoBytes;

  if (logoData) {
    const valid = validateLogoData(logoData);
    if (!valid.ok) return valid;
    if (tenantId && tenantId !== PLATFORM_TENANT && deltaLogoBytes > 0) {
      const allowance = await assertStorageAllowance(tenantId, deltaLogoBytes);
      if (!allowance.ok) return { ok: false as const, error: allowance.message };
    }
    await setAppSetting(INVOICE_LOGO_KEY, logoData);
  } else {
    await clearAppSetting(INVOICE_LOGO_KEY);
  }
  if (tenantId && tenantId !== PLATFORM_TENANT && (deltaLogoBytes !== 0 || (prevLogoBytes > 0 && nextLogoBytes === 0))) {
    await adjustCompanyFileStorageBytes(
      tenantId,
      "brandingLogoBytes",
      deltaLogoBytes,
      prevLogoBytes > 0 ? (nextLogoBytes > 0 ? 0 : -1) : nextLogoBytes > 0 ? 1 : 0,
    );
  }

  await setAppSetting(INVOICE_LOGO_POSITION_KEY, position);
  await setAppSetting(INVOICE_LOGO_SIZE_KEY, String(logoSize));
  await setAppSetting(INVOICE_FBR_PLACEMENT_KEY, fbrAlign);
  await setAppSetting(INVOICE_PRINT_OPTIONS_KEY, JSON.stringify({ ...printOptions, notesLabel }));
  await setAppSetting(INVOICE_FOOTER_KEY, JSON.stringify(footer.value));
  await clearAppSetting(INVOICE_LOGO_OFFSET_KEY);

  try {
    const tenantId = await currentTenantId();
    if (tenantId && tenantId !== PLATFORM_TENANT) {
      await saveTenantTemplateOverride(tenantId, "inv_fbr_tax_standard", {
        logoPosition: position,
        logoSize,
        fbrAlign,
        showPoNumber: printOptions.showPoNo,
        showDeliveryChallan: printOptions.showDeliveryChallanNo,
        showNotes: printOptions.showNotes,
        showSellerAddress: printOptions.showSellerAddress,
        showSellerStrn: printOptions.showStrn,
        showBuyerAddress: printOptions.showBuyerAddress,
        notesLabel,
      });
    }
  } catch {
    // Keep AppSetting write authoritative in isolated unit test environments.
  }

  revalidatePath("/maintain/print-formats");
  revalidatePath("/docs");
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function saveInvoiceLogo(formData: FormData) {
  return savePrintFormatSettings(formData);
}

export async function removeInvoiceLogo() {
  try {
    await requirePrintFormatsUpdate();
  } catch (err) {
    return permissionError(err);
  }

  const tenantId = await currentTenantId();
  const prevLogoBytes = tenantId && tenantId !== PLATFORM_TENANT
    ? dataUrlByteLength(await getAppSetting(INVOICE_LOGO_KEY))
    : 0;
  await clearAppSetting(INVOICE_LOGO_KEY);
  if (tenantId && tenantId !== PLATFORM_TENANT && prevLogoBytes > 0) {
    await adjustCompanyFileStorageBytes(tenantId, "brandingLogoBytes", -prevLogoBytes, -1);
  }
  await clearAppSetting(INVOICE_LOGO_POSITION_KEY);
  await clearAppSetting(INVOICE_LOGO_SIZE_KEY);
  await clearAppSetting(INVOICE_LOGO_OFFSET_KEY);
  revalidatePath("/maintain/print-formats");
  revalidatePath("/docs");
  revalidatePath("/", "layout");
  return { ok: true as const };
}
