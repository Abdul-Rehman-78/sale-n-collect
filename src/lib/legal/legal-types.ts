import type { AppLocale } from "@/lib/i18n/locale";

/** Inline markup: `**bold**`, `{{email}}` (mailto link) and `{{phone}}` (plain text). */
export type LegalBlock = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Section titles carry no number; the view numbers sections by position. */
export type LegalSection = { title: string; blocks: LegalBlock[] };

/** A short "at a glance" fact shown above the document body. */
export type LegalHighlight = { label: string; text: string };

export type LegalDocument = {
  title: string;
  updated: string;
  /** One or two sentences under the title. */
  summary: string;
  highlights: LegalHighlight[];
  sections: LegalSection[];
};

export type LegalDocumentsByLocale = Record<AppLocale, LegalDocument>;

export const LEGAL_SUPPORT_EMAIL = "support@erp.salesandcollect.com";
export const LEGAL_SUPPORT_PHONE = "+92 339 2003691";
