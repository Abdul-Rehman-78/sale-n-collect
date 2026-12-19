/**
 * Company-level settings of the electricity backup generation bill. Defaults come from the
 * template bundle (manifest `defaults`, sample values). A company's stored overrides
 * (TenantTemplateConfig.overrideDefinition) replace them field by field.
 *
 * Pure: no DB or React imports, so the form and the server share it.
 */

import {
  BACKUP_BILL_CARD_DEFAULTS,
  BACKUP_BILL_PRINT_DEFAULTS,
  type BackupBillCardText,
  type BackupBillPrintText,
} from "@/lib/invoice-templates/utility-bill/backup-bill-defaults";

/** Card and Urdu notice text printed by the backup generation bill. */
export type BillCardText = BackupBillCardText & BackupBillPrintText;

export const UTILITY_BILL_TEMPLATE_ID = "inv_fbr_utility_bill";
export const RENTAL_BILL_TEMPLATE_ID = "inv_fbr_rental_bill";
export const BACKUP_BILL_TEMPLATE_ID = "inv_fbr_backup_generation_bill";

/** Every invoice template that prints through the bill engine (utility-bill folder). */
export function isBillTemplateId(id: string | null | undefined): boolean {
  return id === UTILITY_BILL_TEMPLATE_ID || id === RENTAL_BILL_TEMPLATE_ID || id === BACKUP_BILL_TEMPLATE_ID;
}

/**
 * Retired bill templates. They are no longer offered in any list, menu or print page, and new bills
 * are created with the replacement. Bills already saved with a retired template still print from it.
 */
export const RETIRED_BILL_REPLACEMENTS: Readonly<Record<string, string>> = {
  [UTILITY_BILL_TEMPLATE_ID]: BACKUP_BILL_TEMPLATE_ID,
};

export function isRetiredBillTemplateId(id: string | null | undefined): boolean {
  return !!id && Object.prototype.hasOwnProperty.call(RETIRED_BILL_REPLACEMENTS, id);
}

/** The template a new bill is created with: a retired template becomes its replacement, anything else is unchanged. */
export function templateForNewBill(id: string): string {
  return isRetiredBillTemplateId(id) ? RETIRED_BILL_REPLACEMENTS[id] : id;
}

export function isRentalBillTemplateId(id: string | null | undefined): boolean {
  return id === RENTAL_BILL_TEMPLATE_ID;
}

/** The backup generation bill: the designed three-copy bill (customer, bank and office copies). */
export function isBackupBillTemplateId(id: string | null | undefined): boolean {
  return id === BACKUP_BILL_TEMPLATE_ID;
}

/** Bills with a customer meter: the electricity bill and the backup generation bill. */
export function isMeterBillTemplateId(id: string | null | undefined): boolean {
  return id === UTILITY_BILL_TEMPLATE_ID || isBackupBillTemplateId(id);
}

export type UtilityBillBankAccount = {
  bankName: string;
  accountTitle: string;
  branchCode: string;
  accountNo: string;
  iban: string;
};

/** Header page size in mm: the printable width of the A4 sheet and the header's height. */
export const BILL_HEADER_WIDTH_MM = 194;
export const BILL_HEADER_HEIGHT_MM = 25.4;
/** Printed width of the header row inside the bill border (the editor's coordinate space is wider). */
export const BILL_HEADER_INNER_WIDTH_MM = 189.6;
/** The seller logo is always the same square as the FBR logo box (.fbr-logo), so it is not resizable. */
export const BILL_LOGO_WIDTH_MM = 25.4;
/** The electricity bill's logo: about 3 px (0.8 mm) larger than the FBR box, kept inside the right border. */
export const ELECTRICITY_LOGO_WIDTH_MM = BILL_LOGO_WIDTH_MM + 0.8;
/** Width of the title block at scale 1, in mm. The title scale grows or shrinks it. */
export const BILL_TITLE_BASE_WIDTH_MM = 120;

/** Header layout in mm from the header's top-left corner. The logo has a width; the title block has a scale. */
export type BillHeaderConfig = {
  logo: { x: number; y: number; widthMm: number };
  title: { x: number; y: number; scale: number };
};

export type UtilityBillConfig = {
  dueDays: number;
  lateSurchargePercent: number;
  /** Backup generation bill: administrative fee in PKR, added after the due date. Zero means none. */
  adminFee: number;
  /** Company default further tax (PKR) added to the bill. Zero means none. */
  furtherTax: number;
  /** Further tax percent of the value excluding tax, charged on electricity sold to an unregistered buyer. */
  unregisteredFurtherTaxPercent: number;
  /** Local asset name under the template's assets/ folder (e.g. "logo-lake-city.png"). */
  sellerLogo: string;
  /** Header layout: logo and title positions and sizes, set by dragging in the preview. */
  header: BillHeaderConfig;
  electricity: {
    description: string;
    hsCode: string;
    uom: string;
    /** Per-unit tariff. Zero means not configured; posting is blocked until it is set. */
    rate: number;
    taxRate: number;
  };
  bankAccounts: UtilityBillBankAccount[];
  customerServicePhones: string[];
  complaintEmails: string[];
  payment: { note: string; disclaimer: string };
  /** Card text of the backup generation bill (security and customer-services card, Urdu notice). */
  card: BillCardText;
};

/** Default header: logo at the top-left, title block centered on the page. */
export const DEFAULT_BILL_HEADER: BillHeaderConfig = {
  logo: { x: 0, y: 1, widthMm: BILL_LOGO_WIDTH_MM },
  title: { x: (BILL_HEADER_WIDTH_MM - BILL_TITLE_BASE_WIDTH_MM) / 2, y: 1, scale: 1 },
};

/**
 * Electricity bill header: the FBR block stays on the left, the logo sits at the right edge
 * (flush with the page's right margin, 25.4 mm wide) and the title is centred between them.
 */
export const ELECTRICITY_BILL_HEADER: BillHeaderConfig = {
  logo: { x: BILL_HEADER_INNER_WIDTH_MM - ELECTRICITY_LOGO_WIDTH_MM, y: 0, widthMm: ELECTRICITY_LOGO_WIDTH_MM },
  title: { x: 51.5, y: 4, scale: 1 },
};

const LAKE_CITY_TITLE = "Lake City Management (Pvt) Ltd.";

/**
 * Bundle defaults (template.manifest.json `defaults`). For the rental bill the `electricity`
 * key holds the rent line (description, unit, tax, and the rate typed per bill).
 */
export const UTILITY_BILL_DEFAULT_CONFIG: UtilityBillConfig = {
  dueDays: 15,
  lateSurchargePercent: 10,
  adminFee: 0,
  furtherTax: 0,
  unregisteredFurtherTaxPercent: 4,
  sellerLogo: "logo-lake-city.png",
  header: ELECTRICITY_BILL_HEADER,
  electricity: {
    description: "Electricity",
    hsCode: "2716.0000",
    uom: "Unit",
    rate: 57.97,
    taxRate: 18,
  },
  bankAccounts: [
    {
      bankName: "Bank Al Habib Limited",
      accountTitle: "CDC - Trustee Lake City Mall Islamic Rental REIT",
      branchCode: "5001",
      accountNo: "5001-1865-0308-8401-7",
      iban: "PK19BAHL5001186503088401",
    },
  ],
  customerServicePhones: ["0308-4449696", "0317-4215794", "111-000-096 (Ext-157 & 192)"],
  complaintEmails: ["qazal@thelakecity.com.pk", "faizan@thelakecity.com.pk"],
  card: { ...BACKUP_BILL_CARD_DEFAULTS, ...BACKUP_BILL_PRINT_DEFAULTS },
  payment: {
    note: "Please share the evidence of online Payment on Emails mentioned below:",
    disclaimer:
      "The Lake City Holdings/Management (Pvt) Ltd and its Management has no nexus whatsoever with the attached advertisement (if any), hence can not be held responsible for any claim",
  },
};

/** Stored header layout where valid; otherwise the fallback, value by value. */
export function billHeaderFrom(value: unknown, fallback: BillHeaderConfig): BillHeaderConfig {
  const h = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const logo = (h.logo && typeof h.logo === "object" ? h.logo : {}) as Record<string, unknown>;
  const title = (h.title && typeof h.title === "object" ? h.title : {}) as Record<string, unknown>;
  const pick = (v: unknown, min: number, max: number, fb: number) => {
    const n = finite(v);
    return n !== undefined && n >= min && n <= max ? n : fb;
  };
  return {
    logo: {
      x: pick(logo.x, 0, BILL_HEADER_WIDTH_MM, fallback.logo.x),
      y: pick(logo.y, 0, BILL_HEADER_HEIGHT_MM, fallback.logo.y),
      widthMm: BILL_LOGO_WIDTH_MM,
    },
    title: {
      x: pick(title.x, 0, BILL_HEADER_WIDTH_MM, fallback.title.x),
      y: pick(title.y, 0, BILL_HEADER_HEIGHT_MM, fallback.title.y),
      scale: pick(title.scale, 0.6, 1.6, fallback.title.scale),
    },
  };
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function finite(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.replace(/,/g, ""));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim());
}

function bankList(value: unknown): UtilityBillBankAccount[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const rows: UtilityBillBankAccount[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const iban = text(row.iban)?.trim() ?? "";
    const bankName = text(row.bankName)?.trim() ?? "";
    if (!bankName && !iban) continue;
    rows.push({
      bankName,
      accountTitle: text(row.accountTitle)?.trim() ?? "",
      branchCode: text(row.branchCode)?.trim() ?? "",
      accountNo: text(row.accountNo)?.trim() ?? "",
      iban,
    });
  }
  return rows;
}

/**
 * Builds the effective config: stored definition values where valid, defaults elsewhere.
 * Unknown or malformed stored values fall back to defaults instead of breaking the bill.
 */
/** Bundle defaults for one bill template. */
export function billDefaultConfigFor(templateId: string): UtilityBillConfig {
  if (isBackupBillTemplateId(templateId)) {
    // The designed bill prints the bank name as "Bank Al Habib" (the company can change it).
    const first = UTILITY_BILL_DEFAULT_CONFIG.bankAccounts[0];
    return {
      ...UTILITY_BILL_DEFAULT_CONFIG,
      bankAccounts: [{ ...first, bankName: "Bank Al Habib" }],
      customerServicePhones: ["0308-4449696 · 0317-4215794"],
    };
  }
  if (!isRentalBillTemplateId(templateId)) return UTILITY_BILL_DEFAULT_CONFIG;
  return {
    ...UTILITY_BILL_DEFAULT_CONFIG,
    header: DEFAULT_BILL_HEADER,
    dueDays: 11,
    electricity: { description: "Monthly rent", hsCode: "9972.0000", uom: "Month", rate: 0, taxRate: 0 },
  };
}

export function utilityBillConfigFrom(
  definition: Record<string, unknown> | null | undefined,
  templateId: string = UTILITY_BILL_TEMPLATE_ID,
): UtilityBillConfig {
  const d = definition ?? {};
  const d0 = billDefaultConfigFor(templateId);
  const electricity = (d.electricity && typeof d.electricity === "object" ? d.electricity : {}) as Record<string, unknown>;
  const payment = (d.payment && typeof d.payment === "object" ? d.payment : {}) as Record<string, unknown>;
  const dueDays = finite(d.dueDays);
  const surcharge = finite(d.lateSurchargePercent);
  const adminFee = finite(d.adminFee);
  const furtherTax = finite(d.furtherTax);
  const unregisteredPercent = finite(d.unregisteredFurtherTaxPercent);
  const rate = finite(electricity.rate);
  const taxRate = finite(electricity.taxRate);
  const banks = bankList(d.bankAccounts);
  return {
    dueDays: dueDays !== undefined && dueDays >= 0 ? Math.trunc(dueDays) : d0.dueDays,
    lateSurchargePercent: surcharge !== undefined && surcharge >= 0 ? surcharge : d0.lateSurchargePercent,
    adminFee: adminFee !== undefined && adminFee >= 0 ? adminFee : d0.adminFee,
    furtherTax: furtherTax !== undefined && furtherTax >= 0 ? furtherTax : d0.furtherTax,
    unregisteredFurtherTaxPercent:
      unregisteredPercent !== undefined && unregisteredPercent >= 0 && unregisteredPercent <= 100
        ? unregisteredPercent
        : d0.unregisteredFurtherTaxPercent,
    sellerLogo: text(d.sellerLogo)?.trim() || d0.sellerLogo,
    header: billHeaderFrom(d.header, d0.header),
    electricity: {
      description: text(electricity.description)?.trim() || d0.electricity.description,
      hsCode: text(electricity.hsCode)?.trim() || d0.electricity.hsCode,
      uom: text(electricity.uom)?.trim() || d0.electricity.uom,
      rate: rate !== undefined && rate >= 0 ? rate : d0.electricity.rate,
      taxRate: taxRate !== undefined && taxRate >= 0 ? taxRate : d0.electricity.taxRate,
    },
    bankAccounts: banks && banks.length ? banks : d0.bankAccounts,
    customerServicePhones: stringList(d.customerServicePhones) ?? d0.customerServicePhones,
    complaintEmails: stringList(d.complaintEmails) ?? d0.complaintEmails,
    payment: {
      note: text(payment.note) ?? d0.payment.note,
      disclaimer: text(payment.disclaimer) ?? d0.payment.disclaimer,
    },
    card: cardFrom(d.card, d0.card),
  };
}

/** Card text from a saved override; a field that is not saved keeps its default. */
function cardFrom(value: unknown, fallback: BillCardText): BillCardText {
  const saved = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const pick = (key: keyof BillCardText) => text(saved[key]) ?? fallback[key];
  return {
    securityTitle: pick("securityTitle"),
    securityPhones: pick("securityPhones"),
    securityHours: pick("securityHours"),
    securityEmail: pick("securityEmail"),
    customerTitle: pick("customerTitle"),
    billingLine: pick("billingLine"),
    urduHeading: pick("urduHeading"),
    urduNotice: pick("urduNotice"),
  };
}

/** Text stored on the document when the bill is issued: the whole config as JSON. */
export function serializeBillConfig(config: UtilityBillConfig): string {
  return JSON.stringify(config);
}

/**
 * The config frozen on an issued bill. Null when the stored text is missing or not JSON, so the
 * caller can fall back to the current settings.
 */
export function parseBillConfigSnapshot(
  raw: string | null | undefined,
  templateId: string = UTILITY_BILL_TEMPLATE_ID,
): UtilityBillConfig | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return utilityBillConfigFrom(parsed as Record<string, unknown>, templateId);
  } catch {
    return null;
  }
}
