import { cache } from "react";
import { getAppSettingValues } from "@/lib/app-settings";
import type {
  COMPANY_LANDLINE_KEY,
  INVOICE_DEFAULT_PRINT_TEMPLATE_KEY,
  INVOICE_DOC_PRINT_TEMPLATES_KEY,
  INVOICE_FBR_PLACEMENT_KEY,
  INVOICE_FOOTER_KEY,
  INVOICE_LOGO_KEY,
  INVOICE_LOGO_POSITION_KEY,
  INVOICE_LOGO_SIZE_KEY,
  INVOICE_PRINT_OPTIONS_KEY,
} from "@/lib/app-settings";

/**
 * Every company setting the invoice print page reads. They arrive in one database read.
 * The strings repeat the `app-settings` key constants (and the SQL function `load_document_print_bundle`);
 * the type below fails to compile if one drifts from its constant.
 */
export const INVOICE_PRINT_SETTING_KEYS = [
  "invoice_logo_url",
  "invoice_logo_position",
  "invoice_logo_size",
  "invoice_fbr_placement",
  "invoice_print_options",
  "invoice_doc_print_templates",
  "invoice_default_print_template_id",
  "invoice_footer",
  "company_landline",
] as const satisfies readonly [
  typeof INVOICE_LOGO_KEY,
  typeof INVOICE_LOGO_POSITION_KEY,
  typeof INVOICE_LOGO_SIZE_KEY,
  typeof INVOICE_FBR_PLACEMENT_KEY,
  typeof INVOICE_PRINT_OPTIONS_KEY,
  typeof INVOICE_DOC_PRINT_TEMPLATES_KEY,
  typeof INVOICE_DEFAULT_PRINT_TEMPLATE_KEY,
  typeof INVOICE_FOOTER_KEY,
  typeof COMPANY_LANDLINE_KEY,
];

export type InvoicePrintSettingKey = (typeof INVOICE_PRINT_SETTING_KEYS)[number];
export type InvoicePrintSettingValues = Record<InvoicePrintSettingKey, string | null>;

/**
 * One read for the whole print page (settings, template ids and footer) instead of nine, shared
 * by everything that renders in the same request. Always current: it skips the cross-request cache.
 */
export const loadInvoicePrintSettingValues = cache(
  (): Promise<InvoicePrintSettingValues> => getAppSettingValues(INVOICE_PRINT_SETTING_KEYS),
);

/** Template for one document: its own override, else the company default. Same rule as `resolvePrintTemplateId`. */
export function printTemplateIdFromValues(
  documentId: string | null | undefined,
  values: Pick<
    InvoicePrintSettingValues,
    "invoice_doc_print_templates" | "invoice_default_print_template_id"
  >,
): string | null {
  const rawMap = values.invoice_doc_print_templates;
  if (documentId && rawMap) {
    try {
      const map = JSON.parse(rawMap) as Record<string, string> | null;
      const own = map && typeof map === "object" ? map[documentId]?.trim() : "";
      if (own) return own;
    } catch {
      // A damaged map falls back to the default, as the per-key reader does.
    }
  }
  return values.invoice_default_print_template_id?.trim() || null;
}
