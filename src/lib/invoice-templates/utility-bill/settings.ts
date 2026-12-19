/**
 * Company settings for the electricity bill: validation and normalization of what an admin
 * enters in the print formats editor. Pure: shared by the form and the server action.
 *
 * The bill prints one A/C title above all bank rows, so the form takes a single title and copies
 * it to every account when saving.
 */

import {
  UTILITY_BILL_TEMPLATE_ID,
  billDefaultConfigFor,
  isRentalBillTemplateId,
  BILL_HEADER_HEIGHT_MM,
  BILL_HEADER_WIDTH_MM,
  type UtilityBillBankAccount,
  type UtilityBillConfig,
  type BillCardText,
} from "@/lib/invoice-templates/utility-bill/config";

/** Settings an admin can change. Stored as the template's company override. */
export type UtilityBillSettings = Omit<UtilityBillConfig, "sellerLogo">;

/** Form input: one A/C title for all accounts, banks without a title of their own. */
export type UtilityBillSettingsInput = {
  dueDays: number | string;
  lateSurchargePercent: number | string;
  /** Backup generation bill administrative fee (PKR). Optional; defaults to 0. */
  adminFee?: number | string;
  /** Optional so older callers and saved overrides without it still validate (defaults to 0). */
  furtherTax?: number | string;
  /** Further tax % on unregistered buyers. Optional; defaults to 4. */
  unregisteredFurtherTaxPercent?: number | string;
  electricity: {
    description: string;
    hsCode: string;
    uom: string;
    rate: number | string;
    taxRate: number | string;
  };
  /** Header layout (drag positions). Optional so saved overrides without it still validate. */
  header?: {
    logo: { x: number | string; y: number | string; widthMm: number | string };
    title: { x: number | string; y: number | string; scale: number | string };
  };
  accountTitle: string;
  bankAccounts: { bankName: string; branchCode: string; accountNo: string; iban: string }[];
  customerServicePhones: string[];
  complaintEmails: string[];
  payment: { note: string; disclaimer: string };
  /** Card and Urdu notice text (backup generation bill). Optional so older callers still validate. */
  card?: Partial<BillCardText>;
};

export const UTILITY_BILL_LIMITS = {
  maxBanks: 12,
  maxPhones: 6,
  maxEmails: 6,
  maxNoteLength: 300,
  maxDisclaimerLength: 600,
  maxCardLineLength: 200,
  maxUrduNoticeLength: 600,
} as const;

export type UtilityBillSettingsResult =
  | { ok: true; value: UtilityBillSettings }
  | { ok: false; errors: string[] };

const PAKISTAN_IBAN = /^PK\d{2}[A-Z]{4}[0-9A-Z]{16}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

function numberIn(value: unknown, min: number, max: number): number | null {
  const raw = typeof value === "number" ? value : text(value).replace(/,/g, "");
  if (raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter((item) => item !== "") : [];
}

/** Validates and normalizes the settings. Returns every problem found, not just the first. */
export function normalizeUtilityBillSettings(
  raw: unknown,
  templateId: string = UTILITY_BILL_TEMPLATE_ID,
): UtilityBillSettingsResult {
  const rental = isRentalBillTemplateId(templateId);
  const lineLabel = rental ? "Rent" : "Electricity";
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<UtilityBillSettingsInput>;
  const errors: string[] = [];

  const dueDays = numberIn(input.dueDays, 0, 60);
  if (dueDays === null || !Number.isInteger(dueDays)) errors.push("Due days must be a whole number from 0 to 60.");

  const surcharge = numberIn(input.lateSurchargePercent, 0, 100);
  if (surcharge === null) errors.push("Late payment surcharge must be between 0 and 100 percent.");

  const adminFee = input.adminFee === undefined ? 0 : numberIn(input.adminFee, 0, 100000000);
  if (adminFee === null) errors.push("Administrative fee must be a number from 0 to 100,000,000.");

  const furtherTax = input.furtherTax === undefined ? 0 : numberIn(input.furtherTax, 0, 100000);
  if (furtherTax === null) errors.push("Further tax must be a number from 0 to 100,000.");

  const unregisteredPct =
    input.unregisteredFurtherTaxPercent === undefined ? 4 : numberIn(input.unregisteredFurtherTaxPercent, 0, 100);
  if (unregisteredPct === null) errors.push("Further tax for unregistered buyers must be between 0 and 100 percent.");

  const headerDefault = billDefaultConfigFor(templateId).header;
  const hIn = (input.header ?? {}) as Partial<NonNullable<UtilityBillSettingsInput["header"]>>;
  const hl = (hIn.logo ?? {}) as Record<string, unknown>;
  const ht = (hIn.title ?? {}) as Record<string, unknown>;
  const headerValues = {
    lx: numberIn(hl.x, 0, BILL_HEADER_WIDTH_MM),
    ly: numberIn(hl.y, 0, BILL_HEADER_HEIGHT_MM),
    lw: numberIn(hl.widthMm, 12, 60),
    tx: numberIn(ht.x, 0, BILL_HEADER_WIDTH_MM),
    ty: numberIn(ht.y, 0, BILL_HEADER_HEIGHT_MM),
    ts: numberIn(ht.scale, 0.6, 1.6),
  };
  const headerOk = input.header === undefined || Object.values(headerValues).every((v) => v !== null);
  if (!headerOk) {
    errors.push("Header positions must sit inside the page, the logo width must be 12 to 60 mm, and the title scale 0.6 to 1.6.");
  }
  const el = (input.electricity ?? {}) as Partial<UtilityBillSettingsInput["electricity"]>;
  const description = text(el.description);
  if (!description || description.length > 80) errors.push(`${lineLabel} description is required (up to 80 characters).`);
  const hsCode = text(el.hsCode);
  if (!hsCode || hsCode.length > 20 || !/^[0-9.]+$/.test(hsCode)) {
    errors.push("HS code must be digits and dots only, for example 2716.0000.");
  }
  const uom = text(el.uom);
  if (uom.length > 20) errors.push("Unit of measure can be up to 20 characters.");
  // Rent is a monthly amount that can be large and may stay unset (0) until typed on the bill.
  const rate = rental ? numberIn(el.rate, 0, 10000000) : numberIn(el.rate, 0.01, 100000);
  if (rate === null) {
    errors.push(rental ? "Monthly rent must be a number from 0 to 10,000,000." : "Tariff rate per unit must be greater than zero.");
  }
  const taxRate = numberIn(el.taxRate, 0, 100);
  if (taxRate === null) errors.push("Sales tax rate must be between 0 and 100 percent.");

  const accountTitle = text(input.accountTitle);
  if (!accountTitle || accountTitle.length > 120) errors.push("A/C title is required (up to 120 characters).");

  const banks = Array.isArray(input.bankAccounts) ? input.bankAccounts : [];
  if (banks.length < 1 || banks.length > UTILITY_BILL_LIMITS.maxBanks) {
    errors.push(`Add between 1 and ${UTILITY_BILL_LIMITS.maxBanks} bank accounts.`);
  }
  const bankAccounts: UtilityBillBankAccount[] = [];
  banks.forEach((bank, index) => {
    const bankName = text(bank?.bankName);
    const label = bankName || `bank ${index + 1}`;
    if (!bankName || bankName.length > 60) errors.push(`Bank name is required for ${label} (up to 60 characters).`);
    const branchCode = text(bank?.branchCode);
    if (!branchCode || branchCode.length > 10) errors.push(`Branch code is required for ${label} (up to 10 characters).`);
    const accountNo = text(bank?.accountNo);
    if (accountNo.length > 40) errors.push(`Account number for ${label} can be up to 40 characters.`);
    const iban = text(bank?.iban).replace(/\s+/g, "").toUpperCase();
    if (!PAKISTAN_IBAN.test(iban)) errors.push(`IBAN for ${label} must be a Pakistani IBAN: PK, two digits, then 20 characters.`);
    bankAccounts.push({ bankName, accountTitle, branchCode, accountNo, iban });
  });

  const phones = list(input.customerServicePhones);
  if (phones.length > UTILITY_BILL_LIMITS.maxPhones || phones.some((phone) => phone.length > 40)) {
    errors.push(`Up to ${UTILITY_BILL_LIMITS.maxPhones} contact numbers, 40 characters each.`);
  }
  const emails = list(input.complaintEmails);
  if (emails.length > UTILITY_BILL_LIMITS.maxEmails || emails.some((email) => !EMAIL.test(email) || email.length > 120)) {
    errors.push(`Enter up to ${UTILITY_BILL_LIMITS.maxEmails} valid complaint email addresses.`);
  }

  const payment = (input.payment ?? {}) as Partial<UtilityBillSettingsInput["payment"]>;
  const note = text(payment.note);
  if (note.length > UTILITY_BILL_LIMITS.maxNoteLength) errors.push(`Payment note can be up to ${UTILITY_BILL_LIMITS.maxNoteLength} characters.`);
  const disclaimer = text(payment.disclaimer);
  if (disclaimer.length > UTILITY_BILL_LIMITS.maxDisclaimerLength) {
    errors.push(`Disclaimer can be up to ${UTILITY_BILL_LIMITS.maxDisclaimerLength} characters.`);
  }

  // Card text: a missing or empty field keeps the template default for this template.
  const cardInput = (input.card ?? {}) as Partial<BillCardText>;
  const cardDefaults = billDefaultConfigFor(templateId).card;
  const cardText = (key: keyof BillCardText): string => text(cardInput[key]) || cardDefaults[key];
  const cardLimit = (key: keyof BillCardText) => (key === "urduNotice" ? UTILITY_BILL_LIMITS.maxUrduNoticeLength : UTILITY_BILL_LIMITS.maxCardLineLength);
  const card = {} as BillCardText;
  (Object.keys(cardDefaults) as (keyof BillCardText)[]).forEach((key) => {
    card[key] = cardText(key);
    if (card[key].length > cardLimit(key)) errors.push(`${key} can be up to ${cardLimit(key)} characters.`);
  });

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      dueDays: dueDays as number,
      lateSurchargePercent: surcharge as number,
      adminFee: adminFee as number,
      furtherTax: furtherTax as number,
      unregisteredFurtherTaxPercent: unregisteredPct as number,
      electricity: { description, hsCode, uom, rate: rate as number, taxRate: taxRate as number },
      header: input.header === undefined || !headerOk
        ? headerDefault
        : {
            logo: { x: headerValues.lx as number, y: headerValues.ly as number, widthMm: headerValues.lw as number },
            title: { x: headerValues.tx as number, y: headerValues.ty as number, scale: headerValues.ts as number },
          },
      bankAccounts,
      customerServicePhones: phones,
      complaintEmails: emails,
      payment: { note, disclaimer },
      card,
    },
  };
}

/** Form values for a config: the single A/C title is the first account's title. */
export function utilityBillSettingsInputFrom(config: UtilityBillConfig): UtilityBillSettingsInput {
  return {
    dueDays: config.dueDays,
    lateSurchargePercent: config.lateSurchargePercent,
    adminFee: config.adminFee,
    furtherTax: config.furtherTax,
    unregisteredFurtherTaxPercent: config.unregisteredFurtherTaxPercent,
    electricity: { ...config.electricity },
    header: { ...config.header },
    accountTitle: config.bankAccounts[0]?.accountTitle ?? "",
    bankAccounts: config.bankAccounts.map((bank) => ({
      bankName: bank.bankName,
      branchCode: bank.branchCode,
      accountNo: bank.accountNo,
      iban: bank.iban,
    })),
    customerServicePhones: [...config.customerServicePhones],
    complaintEmails: [...config.complaintEmails],
    payment: { ...config.payment },
    card: { ...config.card },
  };
}
