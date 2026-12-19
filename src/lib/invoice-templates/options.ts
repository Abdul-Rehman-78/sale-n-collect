import type { InvoiceTemplateManifest } from "@/lib/invoice-templates/fields";
import type { UtilityBillConfig } from "@/lib/invoice-templates/utility-bill/config";

/** One invoice type the signed-in company can create, shown in the sale invoice type picker. */
export type InvoiceTemplateOption = {
  id: string;
  label: string;
  description: string;
  isDefault: boolean;
  /** Input manifest for the form. Null for the standard invoice (no extra inputs). */
  manifest: InvoiceTemplateManifest | null;
  dueDays: number | null;
  lateSurchargePercent: number | null;
  /** Effective company config for bills that print from a template bundle (null otherwise). */
  config: UtilityBillConfig | null;
};

/** The picker is shown only when the company can choose between two or more invoice types. */
export function shouldShowInvoiceTemplatePicker(options: readonly InvoiceTemplateOption[]): boolean {
  return options.length > 1;
}

/** Option used when the company has no granted template list (or it failed to load). */
export function fallbackInvoiceTemplateOption(id: string, label: string, description: string): InvoiceTemplateOption {
  return { id, label, description, isDefault: true, manifest: null, dueDays: null, lateSurchargePercent: null, config: null };
}
