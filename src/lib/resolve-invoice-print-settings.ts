import {
  getAppSetting,
  INVOICE_FBR_PLACEMENT_KEY,
  INVOICE_LOGO_KEY,
  INVOICE_LOGO_POSITION_KEY,
  INVOICE_LOGO_SIZE_KEY,
  INVOICE_PRINT_OPTIONS_KEY,
} from "@/lib/app-settings";
import { cacheMeterHooks } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import type { PrintFormat } from "@/types/database";
import { createTtlCache } from "@/lib/ttl-cache";
import {
  applyGlobalColumnFlags,
  DEFAULT_PRINT_FORMAT_OPTIONS,
  parseFbrBlockAlign,
  parseLogoPosition,
  parseLogoSize,
  parsePrintFormatSettings,
  parsePrintFormatTemplateBody,
  type FbrBlockAlign,
  type LogoPosition,
  type PrintFormatOptions,
} from "@/lib/print-format-editor";
import { resolvePrintTemplateId } from "@/lib/invoice-print-template-store";
import { printTemplateIdFromValues, type InvoicePrintSettingValues } from "@/lib/invoice-print-setting-values";
import { resolveEffectiveTemplate } from "@/lib/templates/service";
import { currentTenantId, PLATFORM_TENANT } from "@/lib/tenant-scope";

export type ResolvedInvoicePrintSettings = {
  logoUrl: string | null;
  logoPosition: LogoPosition;
  logoSize: number;
  fbrAlign: FbrBlockAlign;
  printOptions: PrintFormatOptions;
  notesLabel: string;
  templateId: string | null;
  templateName: string | null;
};

// The central FBR tax-invoice template changes only when a superadmin edits it, so a short per-instance
// cache saves two reads (platform template and tenant override) on every print.
const centralPrintDefaultsCache = createTtlCache<Record<string, unknown>>(
  30_000,
  200,
  Date.now,
  cacheMeterHooks("central-print-defaults"),
);

/** `useCache` is for the print page; the Print Formats editor reads the central template fresh. */
async function loadCentralFbrPrintDefaults(useCache = false): Promise<Record<string, unknown>> {
  try {
    const tenantId = await currentTenantId();
    const target = tenantId && tenantId !== PLATFORM_TENANT ? tenantId : null;
    const load = async () => {
      const resolved = await resolveEffectiveTemplate(target, "inv_fbr_tax_standard");
      return resolved?.effectiveDefinition ?? {};
    };
    return useCache ? await centralPrintDefaultsCache.get(target ?? PLATFORM_TENANT, load) : await load();
  } catch {
    return {};
  }
}

/**
 * `values` carries settings the caller already read in one batch (`loadInvoicePrintSettingValues`);
 * without it each setting is read on its own, as the Print Formats editor expects.
 */
export async function resolveGlobalInvoicePrintDefaults(
  values?: InvoicePrintSettingValues,
): Promise<Omit<ResolvedInvoicePrintSettings, "templateId" | "templateName">> {
  const [logoUrl, logoPositionRaw, logoSizeRaw, fbrZoneRaw, printOptionsRaw, centralDef] = values
    ? [
        values[INVOICE_LOGO_KEY],
        values[INVOICE_LOGO_POSITION_KEY],
        values[INVOICE_LOGO_SIZE_KEY],
        values[INVOICE_FBR_PLACEMENT_KEY],
        values[INVOICE_PRINT_OPTIONS_KEY],
        await loadCentralFbrPrintDefaults(true),
      ]
    : await Promise.all([
        getAppSetting(INVOICE_LOGO_KEY),
        getAppSetting(INVOICE_LOGO_POSITION_KEY),
        getAppSetting(INVOICE_LOGO_SIZE_KEY),
        getAppSetting(INVOICE_FBR_PLACEMENT_KEY),
        getAppSetting(INVOICE_PRINT_OPTIONS_KEY),
        loadCentralFbrPrintDefaults(),
      ]);

  const centralPrint = parsePrintFormatSettings(null);
  centralPrint.options = {
    ...DEFAULT_PRINT_FORMAT_OPTIONS,
    showPoNo: typeof centralDef.showPoNumber === "boolean" ? centralDef.showPoNumber : true,
    showDeliveryChallanNo:
      typeof centralDef.showDeliveryChallan === "boolean" ? centralDef.showDeliveryChallan : true,
    showNotes: typeof centralDef.showNotes === "boolean" ? centralDef.showNotes : true,
    showSellerAddress:
      typeof centralDef.showSellerAddress === "boolean" ? centralDef.showSellerAddress : true,
    showBuyerAddress:
      typeof centralDef.showBuyerAddress === "boolean" ? centralDef.showBuyerAddress : true,
    showStrn:
      typeof centralDef.showSellerStrn === "boolean" ? centralDef.showSellerStrn : true,
  };
  if (typeof centralDef.notesLabel === "string" && centralDef.notesLabel.trim()) {
    centralPrint.notesLabel = centralDef.notesLabel.trim();
  }

  const parsedSettings =
    printOptionsRaw !== null ? parsePrintFormatSettings(printOptionsRaw) : centralPrint;

  return {
    logoUrl,
    logoPosition: parseLogoPosition(
      logoPositionRaw ??
        (typeof centralDef.logoPosition === "string" ? centralDef.logoPosition : null),
    ),
    logoSize: parseLogoSize(
      logoSizeRaw ??
        (centralDef.logoSize !== undefined ? String(centralDef.logoSize) : null),
    ),
    fbrAlign: parseFbrBlockAlign(
      fbrZoneRaw ??
        (typeof centralDef.fbrAlign === "string"
          ? centralDef.fbrAlign
          : typeof centralDef.fbrPosition === "string"
            ? centralDef.fbrPosition
            : null),
    ),
    printOptions: parsedSettings.options,
    notesLabel: parsedSettings.notesLabel,
  };
}

export async function resolveInvoicePrintSettings(
  documentId?: string | null,
  preferredTemplateId?: string | null,
  values?: InvoicePrintSettingValues,
  /** The print format row a bundle loader already read, with the template id it was read for. */
  preloaded?: { templateId: string | null; row: PrintFormat | null },
): Promise<ResolvedInvoicePrintSettings> {
  const preferred = preferredTemplateId?.trim();
  // With the batched values the template id is known at once, so the print format row loads
  // alongside the central defaults instead of after them.
  const [templateId, global] = await Promise.all([
    preferred
      ? Promise.resolve(preferred)
      : values
        ? Promise.resolve(printTemplateIdFromValues(documentId, values))
        : resolvePrintTemplateId(documentId),
    resolveGlobalInvoicePrintDefaults(values),
  ]);

  if (!templateId) {
    return {
      ...global,
      templateId: null,
      templateName: null,
    };
  }

  const row =
    preloaded && preloaded.templateId === templateId
      ? preloaded.row
      : await db.printFormat.findFirst({ where: { id: templateId } });
  const body = row ? parsePrintFormatTemplateBody(row.body) : null;
  if (!body) {
    return {
      ...global,
      templateId: null,
      templateName: null,
    };
  }

  return {
    logoUrl: body.logoData || global.logoUrl,
    logoPosition: body.logoPosition,
    logoSize: body.logoSize,
    fbrAlign: body.fbrAlign,
    printOptions: applyGlobalColumnFlags(body.printOptions, global.printOptions),
    notesLabel: body.notesLabel,
    templateId,
    templateName: row?.name ?? null,
  };
}
