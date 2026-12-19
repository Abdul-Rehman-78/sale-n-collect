import type { PrintParty } from "@/lib/document-print";

export type LogoPosition = "left" | "right";

export type FbrBlockAlign = "left" | "center" | "right";

/** @deprecated Use FbrBlockAlign */
export type FbrBlockZone = FbrBlockAlign;

export const DEFAULT_LOGO_SIZE = 64;
export const MIN_LOGO_SIZE = 40;
export const MAX_LOGO_SIZE = 128;

/** Extra blocks an admin adds below the totals. Required invoice items are never removable. */
export const CUSTOM_BLOCK_KINDS = ["bank", "terms", "signature", "text"] as const;
export type CustomBlockKind = (typeof CUSTOM_BLOCK_KINDS)[number];

export const CUSTOM_BLOCK_LABELS: Record<CustomBlockKind, string> = {
  bank: "Bank details",
  terms: "Terms",
  signature: "Signature",
  text: "Text block",
};

export const CUSTOM_BLOCK_DEFAULT_TITLES: Record<CustomBlockKind, string> = {
  bank: "Bank details",
  terms: "Terms and conditions",
  signature: "Authorised signature",
  text: "Note",
};

export type CustomPrintBlock = {
  id: string;
  kind: CustomBlockKind;
  title: string;
  body: string;
};

export const MAX_CUSTOM_BLOCKS = 12;
export const CUSTOM_BLOCK_TITLE_MAX = 80;
export const CUSTOM_BLOCK_BODY_MAX = 1000;

export type PrintFormatOptions = {
  showPoNo: boolean;
  showDeliveryChallanNo: boolean;
  showNotes: boolean;
  showSellerAddress: boolean;
  showBuyerAddress: boolean;
  showNtn: boolean;
  showStrn: boolean;
  /** Sales tax amount column on the line-item table (totals block unchanged). */
  showLineSalesTax: boolean;
  /** Further tax amount column on the line-item table (totals block unchanged). */
  showLineFurtherTax: boolean;
  /** Added blocks printed below the totals, in order. */
  customBlocks?: CustomPrintBlock[];
  /** Positions of the logo and company block after dragging in Print Formats. */
  headerOffsets?: HeaderOffsets;
  /** Size of the company name and tax-number block, in percent. */
  companyScale?: number;
  /** Size of the notes line at the bottom of the invoice, in percent. */
  notesScale?: number;
  /** Size of the whole footer block (address and contacts), in percent. */
  footerScale?: number;
  /** HS code column on the line-item table. */
  showHsCode?: boolean;
  /** Tax % column on the line-item table. */
  showTaxRate?: boolean;
  /** Font, size, colour and bold/italic per text block. */
  blockStyles?: BlockStyles;
};

/** How far the logo or company block is moved from its side of the header, in CSS pixels. */
export type HeaderOffset = { x: number; y: number };

export type HeaderOffsets = {
  logo: HeaderOffset;
  company: HeaderOffset;
  notes: HeaderOffset;
  footer: HeaderOffset;
  /** The divider line above the footer. Moves on its own, separate from the footer text. */
  line: HeaderOffset;
};

/** Free movement across the A4 sheet (about 210 mm = 794 px wide, 297 mm = 1123 px tall). */
export const HEADER_OFFSET_LIMIT = { x: 600, y: 500 };

export const NO_HEADER_OFFSET: HeaderOffset = { x: 0, y: 0 };

/* Canva-style text styling for each printed text block. */

export const PRINT_FONTS = [
  { id: "inter", label: "Inter", family: "'Inter', system-ui, sans-serif" },
  { id: "roboto", label: "Roboto", family: "'Roboto', Arial, sans-serif" },
  { id: "noto-sans", label: "Noto Sans", family: "'Noto Sans', Arial, sans-serif" },
  { id: "lora", label: "Lora (serif)", family: "'Lora', Georgia, serif" },
  { id: "roboto-mono", label: "Roboto Mono", family: "'Roboto Mono', 'Courier New', monospace" },
  { id: "noto-naskh-arabic", label: "Noto Naskh Arabic", family: "'Noto Naskh Arabic', serif" },
] as const;

export type PrintFontId = (typeof PRINT_FONTS)[number]["id"];

export type BlockTextStyle = {
  bold: boolean;
  italic: boolean;
  font: PrintFontId;
  /** Font size in CSS px on the printed sheet. */
  size: number;
  /** Hex colour, e.g. #1f2937. */
  color: string;
};

export const BLOCK_STYLE_KEYS = ["companyName", "companyMeta", "footerAddress", "footerContacts", "notesLine"] as const;
export type BlockStyleKey = (typeof BLOCK_STYLE_KEYS)[number];
export type BlockStyles = Record<BlockStyleKey, BlockTextStyle>;

export const BLOCK_STYLE_LABELS: Record<BlockStyleKey, string> = {
  companyName: "Company name",
  companyMeta: "NTN and STRN",
  footerAddress: "Footer address",
  footerContacts: "Footer contacts",
  notesLine: "Notes line",
};

export const BLOCK_FONT_SIZE_MIN = 8;
export const BLOCK_FONT_SIZE_MAX = 40;

export const DEFAULT_BLOCK_STYLES: BlockStyles = {
  companyName: { bold: true, italic: false, font: "inter", size: 20, color: "#000000" },
  companyMeta: { bold: false, italic: false, font: "inter", size: 11, color: "#000000" },
  footerAddress: { bold: false, italic: false, font: "inter", size: 11, color: "#000000" },
  footerContacts: { bold: false, italic: false, font: "inter", size: 11, color: "#000000" },
  notesLine: { bold: false, italic: false, font: "inter", size: 11, color: "#000000" },
};

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

export function parseBlockStyle(raw: unknown, fallback: BlockTextStyle): BlockTextStyle {
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Partial<Record<keyof BlockTextStyle, unknown>>;
  const font = PRINT_FONTS.find((candidate) => candidate.id === value.font)?.id ?? fallback.font;
  const size = typeof value.size === "number" && Number.isFinite(value.size) ? Math.round(value.size) : fallback.size;
  const color = typeof value.color === "string" && HEX_COLOUR.test(value.color) ? value.color : fallback.color;
  return {
    bold: typeof value.bold === "boolean" ? value.bold : fallback.bold,
    italic: typeof value.italic === "boolean" ? value.italic : fallback.italic,
    font,
    size: Math.min(BLOCK_FONT_SIZE_MAX, Math.max(BLOCK_FONT_SIZE_MIN, size)),
    color,
  };
}

export function parseBlockStyles(raw: unknown): BlockStyles {
  const source = raw && typeof raw === "object" ? (raw as Partial<Record<BlockStyleKey, unknown>>) : {};
  const result = { ...DEFAULT_BLOCK_STYLES };
  for (const key of BLOCK_STYLE_KEYS) {
    result[key] = parseBlockStyle(source[key], DEFAULT_BLOCK_STYLES[key]);
  }
  return result;
}

/** Inline CSS for one block. Used by the screen preview, the real invoice and the PDF alike. */
export function blockStyleCss(style: BlockTextStyle): Record<string, string | number> {
  const font = PRINT_FONTS.find((candidate) => candidate.id === style.font) ?? PRINT_FONTS[0];
  return {
    fontFamily: font.family,
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? "italic" : "normal",
    fontSize: `${style.size}px`,
    color: style.color,
  };
}

/** Size of the company name and tax-number block, in percent of its normal size. */
export const COMPANY_SCALE_MIN = 70;
export const COMPANY_SCALE_MAX = 160;
export const DEFAULT_COMPANY_SCALE = 100;

export function parseCompanyScale(raw: unknown): number {
  const value = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_COMPANY_SCALE;
  return Math.min(COMPANY_SCALE_MAX, Math.max(COMPANY_SCALE_MIN, Math.round(value)));
}

export const DEFAULT_HEADER_OFFSETS: HeaderOffsets = {
  logo: NO_HEADER_OFFSET,
  company: NO_HEADER_OFFSET,
  notes: NO_HEADER_OFFSET,
  footer: NO_HEADER_OFFSET,
  line: NO_HEADER_OFFSET,
};

export function clampHeaderOffset(offset: HeaderOffset): HeaderOffset {
  const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, Math.round(value)));
  return {
    x: clamp(Number.isFinite(offset.x) ? offset.x : 0, HEADER_OFFSET_LIMIT.x),
    y: clamp(Number.isFinite(offset.y) ? offset.y : 0, HEADER_OFFSET_LIMIT.y),
  };
}

export function parseHeaderOffsets(raw: unknown): HeaderOffsets {
  if (!raw || typeof raw !== "object") return DEFAULT_HEADER_OFFSETS;
  const source = raw as Partial<Record<keyof HeaderOffsets, unknown>>;
  const read = (value: unknown): HeaderOffset => {
    if (!value || typeof value !== "object") return NO_HEADER_OFFSET;
    const point = value as Partial<HeaderOffset>;
    return clampHeaderOffset({
      x: typeof point.x === "number" ? point.x : 0,
      y: typeof point.y === "number" ? point.y : 0,
    });
  };
  return {
    logo: read(source.logo),
    company: read(source.company),
    notes: read(source.notes),
    footer: read(source.footer),
    line: read(source.line),
  };
}

/** The yes/no options that the Print Formats toggles edit. */
export type PrintFormatToggleKey = Exclude<
  keyof PrintFormatOptions,
  "customBlocks" | "headerOffsets" | "companyScale" | "notesScale" | "footerScale" | "blockStyles"
>;

/** Keeps only well-formed blocks, so stored or submitted JSON can never break the invoice. */
export function parseCustomBlocks(raw: unknown): CustomPrintBlock[] {
  if (!Array.isArray(raw)) return [];
  const blocks: CustomPrintBlock[] = [];
  for (const item of raw) {
    if (blocks.length >= MAX_CUSTOM_BLOCKS) break;
    if (!item || typeof item !== "object") continue;
    const block = item as Partial<Record<keyof CustomPrintBlock, unknown>>;
    const kind = CUSTOM_BLOCK_KINDS.find((candidate) => candidate === block.kind);
    if (!kind) continue;
    const id = typeof block.id === "string" && block.id.trim() ? block.id.trim().slice(0, 40) : `block-${blocks.length + 1}`;
    const title = typeof block.title === "string" ? block.title.slice(0, CUSTOM_BLOCK_TITLE_MAX) : CUSTOM_BLOCK_DEFAULT_TITLES[kind];
    const body = typeof block.body === "string" ? block.body.slice(0, CUSTOM_BLOCK_BODY_MAX) : "";
    blocks.push({ id, kind, title, body });
  }
  return blocks;
}

export const DEFAULT_PRINT_FORMAT_OPTIONS: PrintFormatOptions = {
  showPoNo: true,
  showDeliveryChallanNo: true,
  showNotes: true,
  showSellerAddress: true,
  showBuyerAddress: true,
  showNtn: true,
  showStrn: true,
  showLineSalesTax: true,
  showLineFurtherTax: true,
  showHsCode: true,
  showTaxRate: true,
  customBlocks: [],
  blockStyles: DEFAULT_BLOCK_STYLES,
};

export const DEFAULT_NOTES_LABEL = "Notes:";

/** Footer lines printed at the bottom of the invoice. An empty value hides that line. */
export type InvoiceFooter = {
  address: string;
  email: string;
  phone: string;
  landline: string;
  /** Fallback note text: shown when the invoice itself has no notes. */
  notes: string;
};

export const FOOTER_MAX_LENGTH = 200;

/** Quick choices for the notes line, offered as a dropdown when editing the invoice. */
export const NOTES_SUGGESTIONS = [
  "Thank you for your business.",
  "Payment due within 15 days of the invoice date.",
  "Goods once sold are not returnable.",
  "Please quote the invoice number with your payment.",
] as const;

/** Parses the saved footer JSON; when nothing is saved yet, returns the defaults (company details). */
export function parseInvoiceFooter(raw: string | null, defaults: InvoiceFooter): InvoiceFooter {
  if (raw === null) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<InvoiceFooter>;
    const pick = (value: unknown, fallback: string) => (typeof value === "string" ? value.trim() : fallback);
    return {
      address: pick(parsed.address, defaults.address),
      email: pick(parsed.email, defaults.email),
      phone: pick(parsed.phone, defaults.phone),
      landline: pick(parsed.landline, defaults.landline),
      notes: pick(parsed.notes, defaults.notes),
    };
  } catch {
    return defaults;
  }
}

export type PrintFormatSettings = {
  options: PrintFormatOptions;
  notesLabel: string;
};

export type PrintFormatTemplateBody = {
  version: 1;
  logoPosition: LogoPosition;
  logoSize: number;
  fbrAlign: FbrBlockAlign;
  printOptions: PrintFormatOptions;
  notesLabel: string;
  logoData: string | null;
};

export type PrintFormatTemplateSummary = {
  id: string;
  name: string;
  valid: boolean;
};

export const FBR_ALIGN_LABELS: Record<FbrBlockAlign, string> = {
  left: "Left",
  center: "Center",
  right: "Right",
};

export const FBR_ALIGN_DESCRIPTIONS: Record<FbrBlockAlign, string> = {
  left: "FBR block on the left, company details on the right",
  center: "FBR block and company details centered in the header row",
  right: "Company details on the left, FBR block on the right",
};

/** @deprecated Use FBR_ALIGN_LABELS */
export const FBR_ZONE_LABELS = FBR_ALIGN_LABELS;

export type DemoPrintLine = {
  id: string;
  itemCode: string;
  description: string;
  hsCode: string;
  qty: number;
  rate: number;
  taxRate: number;
  amount: number;
  unitCode: string;
};

export type DemoPrintDoc = {
  type: string;
  number: string;
  date: string;
  createdAt: string;
  subtotal: number;
  taxAmount: number;
  discount: number;
  grandTotal: number;
  fbrIrn: string | null;
  fbrQrPayload: string | null;
  fbrStatus: string;
  notes: string;
  poNo: string;
  deliveryChallanNo: string;
};

export function parseLogoPosition(raw: string | null): LogoPosition {
  if (raw === "left" || raw === "right") return raw;
  return "left";
}

export function parseLogoSize(raw: string | null): number {
  const size = Number(raw);
  if (!Number.isFinite(size)) return DEFAULT_LOGO_SIZE;
  return Math.min(MAX_LOGO_SIZE, Math.max(MIN_LOGO_SIZE, Math.round(size)));
}

export function parseFbrBlockAlign(raw: string | null): FbrBlockAlign {
  if (raw === "left" || raw === "center" || raw === "right") return raw;
  if (raw === "title-left") return "left";
  if (raw === "title-center" || raw === "below-title") return "center";
  if (raw === "title-right") return "right";
  return "right";
}

/** @deprecated Use parseFbrBlockAlign */
export const parseFbrBlockZone = parseFbrBlockAlign;

export function parsePrintFormatSettings(raw: string | null): PrintFormatSettings {
  if (!raw) {
    return { options: DEFAULT_PRINT_FORMAT_OPTIONS, notesLabel: DEFAULT_NOTES_LABEL };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PrintFormatOptions & { notesLabel?: string }>;
    return {
      options: {
        showPoNo: parsed.showPoNo ?? true,
        showDeliveryChallanNo: parsed.showDeliveryChallanNo ?? true,
        showNotes: parsed.showNotes ?? true,
        showSellerAddress: parsed.showSellerAddress ?? true,
        showBuyerAddress: parsed.showBuyerAddress ?? true,
        showNtn: parsed.showNtn ?? true,
        showStrn: parsed.showStrn ?? true,
        showLineSalesTax: parsed.showLineSalesTax ?? true,
        showLineFurtherTax: parsed.showLineFurtherTax ?? true,
        customBlocks: parseCustomBlocks((parsed as { customBlocks?: unknown }).customBlocks),
        headerOffsets: parseHeaderOffsets((parsed as { headerOffsets?: unknown }).headerOffsets),
        companyScale: parseCompanyScale((parsed as { companyScale?: unknown }).companyScale),
        notesScale: parseCompanyScale((parsed as { notesScale?: unknown }).notesScale),
        showHsCode: parsed.showHsCode ?? true,
        showTaxRate: parsed.showTaxRate ?? true,
        footerScale: parseCompanyScale((parsed as { footerScale?: unknown }).footerScale),
        blockStyles: parseBlockStyles((parsed as { blockStyles?: unknown }).blockStyles),
      },
      notesLabel: normalizeNotesLabel(parsed.notesLabel),
    };
  } catch {
    return { options: DEFAULT_PRINT_FORMAT_OPTIONS, notesLabel: DEFAULT_NOTES_LABEL };
  }
}

export function parsePrintFormatOptions(raw: string | null): PrintFormatOptions {
  return parsePrintFormatSettings(raw).options;
}

/**
 * Line-table column toggles (HS code, Tax %, Sales tax, Further tax) always come from the
 * Print Formats page (global settings), even when a saved template is the default or was chosen
 * for an invoice. All other settings still come from the template.
 */
export function applyGlobalColumnFlags(
  templateOptions: PrintFormatOptions,
  globalOptions: PrintFormatOptions,
): PrintFormatOptions {
  return {
    ...templateOptions,
    showHsCode: globalOptions.showHsCode ?? true,
    showTaxRate: globalOptions.showTaxRate ?? true,
    showLineSalesTax: globalOptions.showLineSalesTax,
    showLineFurtherTax: globalOptions.showLineFurtherTax,
  };
}

export function normalizeNotesLabel(raw: string | null | undefined) {
  const label = String(raw ?? DEFAULT_NOTES_LABEL).trim();
  return label || DEFAULT_NOTES_LABEL;
}

export function parsePrintFormatTemplateBody(raw: string): PrintFormatTemplateBody | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PrintFormatTemplateBody>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      version: 1,
      logoPosition: parseLogoPosition(parsed.logoPosition ?? null),
      logoSize: parseLogoSize(String(parsed.logoSize ?? "")),
      fbrAlign: parseFbrBlockAlign(parsed.fbrAlign ?? null),
      printOptions: parsePrintFormatOptions(JSON.stringify(parsed.printOptions ?? {})),
      notesLabel: normalizeNotesLabel(parsed.notesLabel),
      logoData: typeof parsed.logoData === "string" ? parsed.logoData : null,
    };
  } catch {
    return null;
  }
}

export function buildPrintFormatTemplateBody(input: Omit<PrintFormatTemplateBody, "version">): string {
  return JSON.stringify({ version: 1, ...input } satisfies PrintFormatTemplateBody);
}

export type DemoPrintState = {
  doc: DemoPrintDoc;
  seller: PrintParty;
  buyer: PrintParty;
  lines: DemoPrintLine[];
};
