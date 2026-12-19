import type { CollectionInvoice } from "@/types/database";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";

/** Visual knobs stored on CollectionTemplate.layoutConfig (JSON). */
export type CollectionTemplateLayout = {
  brandColor: string;
  /** Secondary accent (top-bar tail, status badge). Falls back to the brand colour when blank. */
  accentColor?: string;
  headerText: string;
  footerText: string;
  /** Optional document title. Empty uses the structure's built-in title. */
  titleText?: string;
  bankDetails: string;
  terms: string;
  showTax: boolean;
  showQtyRate: boolean;
  showBankDetails: boolean;
  showSignature: boolean;
  paperSize: "A4";
};

export const DEFAULT_TEMPLATE_LAYOUT: CollectionTemplateLayout = {
  brandColor: "#232f6b",
  accentColor: "#8a1c1c",
  headerText: "",
  footerText: "This is a system generated payment document.",
  bankDetails: "",
  terms: "",
  showTax: false,
  showQtyRate: true,
  showBankDetails: true,
  showSignature: false,
  paperSize: "A4",
};

export type SystemCollectionTemplate = {
  id: string;
  name: string;
  type: CollectionInvoice["type"];
  titleText: string;
  description: string;
  /** Compact layout = large amount block, minimal table (best for WhatsApp). */
  compact: boolean;
  layout: CollectionTemplateLayout;
};

/** Ship-with-product invoice structures. Custom/per-company templates live in CollectionTemplate. */
export const SYSTEM_COLLECTION_TEMPLATES: readonly SystemCollectionTemplate[] = [
  {
    id: "standard",
    name: "Standard Invoice",
    type: "standard",
    titleText: "INVOICE",
    description: "Classic itemised invoice — one receivable per invoice.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true },
  },
  {
    id: "description",
    name: "Description Invoice",
    type: "standard",
    titleText: "INVOICE",
    description: "Recurring invoice with the service description. Same layout as Standard for now.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true },
  },
  {
    id: "minimal",
    name: "Minimal Invoice",
    type: "standard",
    titleText: "INVOICE",
    description: "Minimal recurring invoice. Same layout as Standard for now.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true },
  },
  {
    id: "payment_request",
    name: "Payment Request",
    type: "payment_request",
    titleText: "PAYMENT REQUEST",
    description: "Compact pay-now layout with a large amount and bank details. Best for WhatsApp.",
    compact: true,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: false },
  },
  {
    id: "statement",
    name: "Consolidated Statement",
    type: "statement",
    titleText: "STATEMENT OF ACCOUNT",
    description: "One document per company listing many receivables as line items.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true },
  },
  {
    id: "reminder",
    name: "Reminder / Overdue Notice",
    type: "reminder",
    titleText: "PAYMENT REMINDER",
    description: "References the original amount and shows days overdue; firm but polite.",
    compact: true,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: false },
  },
  {
    id: "proforma",
    name: "Proforma",
    type: "proforma",
    titleText: "PROFORMA INVOICE",
    description: "Quotation-style document for work not yet formally billed.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true },
  },
  {
    id: "quotation",
    name: "Quotation",
    type: "quotation",
    titleText: "QUOTATION",
    description: "Invoice-style quotation without an invoice number, due date, bank details, or a second page.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true, showBankDetails: false },
  },
  {
    id: "claim",
    name: "Employee / Individual Claim",
    type: "claim",
    titleText: "PAYMENT CLAIM",
    description: "Simplified layout for non-company parties.",
    compact: true,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: false, showBankDetails: true },
  },
  {
    id: "sales_standard",
    name: "Standard Sales Invoice",
    type: "sales_standard",
    titleText: "TAX INVOICE",
    description: "The sales tax invoice layout from Sales, filled from the receivable. No FBR number or QR.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: true, showBankDetails: false },
  },
  {
    id: "sales_electricity",
    name: "Electricity Bill",
    type: "sales_electricity",
    titleText: "ELECTRICITY BILL",
    description: "The electricity bill from Sales with the company's saved tariff, bank and contact settings.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: false, showBankDetails: false },
  },
  {
    id: "sales_rental",
    name: "Monthly Rental Bill",
    type: "sales_rental",
    titleText: "RENTAL BILL",
    description: "The monthly rental bill from Sales with the company's saved bank and contact settings.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: false, showBankDetails: false },
  },
  {
    id: "sales_backup",
    name: "Backup Generation Bill",
    type: "sales_backup",
    titleText: "BACKUP GENERATION BILL",
    description: "The backup generation bill from Sales with the company's saved card text, bank and contact settings.",
    compact: false,
    layout: { ...DEFAULT_TEMPLATE_LAYOUT, showQtyRate: false, showBankDetails: false },
  },
] as const;

export function systemTemplateById(id: string): SystemCollectionTemplate {
  return (
    SYSTEM_COLLECTION_TEMPLATES.find((t) => t.id === id) ?? SYSTEM_COLLECTION_TEMPLATES[0]
  );
}

export function parseTemplateLayout(raw: string | null | undefined): CollectionTemplateLayout {
  if (!raw) return { ...DEFAULT_TEMPLATE_LAYOUT };
  try {
    return { ...DEFAULT_TEMPLATE_LAYOUT, ...(JSON.parse(raw) as Partial<CollectionTemplateLayout>) };
  } catch {
    return { ...DEFAULT_TEMPLATE_LAYOUT };
  }
}

/** Structures a recurring collections plan can choose. Empty string = company default. */
export const RECURRING_PLAN_TEMPLATE_IDS = ["description", "minimal"] as const;

/** Returns the id when it is a plan template, else "" (use the company default). */
export function cleanRecurringPlanTemplateId(raw: string | null | undefined): string {
  const id = (raw ?? "").trim();
  return (RECURRING_PLAN_TEMPLATE_IDS as readonly string[]).includes(id) ? id : "";
}

/** Structures that print through the Sales templates instead of the collection layouts. */
export const SALES_BILL_STRUCTURE_IDS = ["sales_standard", "sales_electricity", "sales_rental", "sales_backup"] as const;
export function isSalesStructureId(id: string | null | undefined): boolean {
  return !!id && (SALES_BILL_STRUCTURE_IDS as readonly string[]).includes(id);
}

/**
 * Sales invoice template each Sales structure prints. A company sees a Sales structure in Collections
 * only when that template is selected for it at Sales (granted in the template matrix).
 */
export const SALES_STRUCTURE_TO_TEMPLATE_ID: Record<string, string> = {
  sales_standard: STANDARD_INVOICE_TEMPLATE_ID,
  sales_electricity: UTILITY_BILL_TEMPLATE_ID,
  sales_rental: RENTAL_BILL_TEMPLATE_ID,
  sales_backup: BACKUP_BILL_TEMPLATE_ID,
};
