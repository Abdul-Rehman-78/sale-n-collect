/**
 * Builds the template's render object from a resolved bill and renders the HTML document.
 *
 * The render object matches the bundle's sample-data.json shape: nested objects, string scalars,
 * arrays for lines, bank accounts and contact lists. Every value is preformatted here, so the
 * template makes no calculations and only escapes what it prints.
 */

import { renderTemplate } from "@/lib/invoice-templates/render";
import {
  TEMPLATE_CSS,
  TEMPLATE_HTML,
} from "@/lib/invoice-templates/inv_fbr_utility_bill/bundle/generated";
import {
  TEMPLATE_CSS as RENTAL_TEMPLATE_CSS,
  TEMPLATE_HTML as RENTAL_TEMPLATE_HTML,
} from "@/lib/invoice-templates/inv_fbr_rental_bill/bundle/generated";
import {
  TEMPLATE_CSS as BACKUP_TEMPLATE_CSS,
  TEMPLATE_HTML as BACKUP_TEMPLATE_HTML,
} from "@/lib/invoice-templates/inv_fbr_backup_generation_bill/bundle/generated";
import { billAssetBaseFor } from "@/lib/invoice-templates/utility-bill/manifest";
import {
  BILL_TITLE_BASE_WIDTH_MM,
  ELECTRICITY_BILL_HEADER,
  UTILITY_BILL_TEMPLATE_ID,
  isBackupBillTemplateId,
  isRentalBillTemplateId,
  type UtilityBillConfig,
} from "@/lib/invoice-templates/utility-bill/config";
import type { UtilityBillResolution } from "@/lib/invoice-templates/utility-bill/resolve";
import {
  formatBillDate,
  formatBillingPeriod,
  formatMoney,
  formatQuantity,
  formatRate,
} from "@/lib/invoice-templates/utility-bill/format";

export type UtilityBillSellerInput = {
  name: string;
  ntn: string;
  strn: string;
  address: string;
  province: string;
};

export type UtilityBillBuyerInput = {
  name: string;
  cnicOrNtn: string;
  address: string;
  /** Contact name of the client, printed under the brand name on the backup bill. */
  tenantName?: string;
};

export type UtilityBillRenderInput = {
  /** Bill template; decides the printed layout. Defaults to the electricity bill. */
  templateId?: string;
  number: string;
  /** FBR invoice number issued by the integration, when the bill is fiscalized. */
  fbrInvoiceNumber: string;
  /** PNG data URL of the FBR QR code, generated for fbrInvoiceNumber. */
  fbrQrDataUrl: string;
  seller: UtilityBillSellerInput;
  buyer: UtilityBillBuyerInput & { houseNo: string; tariffCategory: string };
  resolution: UtilityBillResolution;
  config: UtilityBillConfig;
  /**
   * The company's own uploaded logo (image data URL). When given, it replaces the packaged logo;
   * an empty string prints no logo. Left undefined, the template's packaged logo is used.
   */
  sellerLogoDataUrl?: string;
};

/** Only an embedded raster/SVG image data URL is accepted as a company logo. */
function companyLogoValue(value: string): string {
  return /^data:image\/(png|jpeg|jpg|webp|svg\+xml|gif);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : "";
}

/** Reading values are whole meter units; no thousands separators (matches the reference). */
function formatReading(value: number): string {
  return Number.isFinite(value) ? String(Math.round(value)) : "";
}

function localAssetPath(name: string, base: string): string {
  // Only bare file names inside the template's assets folder. Anything else is dropped.
  if (!/^[A-Za-z0-9._-]+\.(png|svg|jpg|jpeg|webp)$/.test(name)) return "";
  return `${base}/${name}`;
}

function qrValue(dataUrl: string): string {
  return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl) ? dataUrl : "";
}

/** Millimetre value for the header's CSS variables, to one decimal. */
function mmValue(value: number): string {
  return `${Math.round(value * 10) / 10}mm`;
}

/** Render object for the bundle template (see sample-data.json). */
function buildBaseRenderData(input: UtilityBillRenderInput): Record<string, unknown> {
  const { resolution: r, config } = input;
  const c = r.calc;
  const line = r.line;
  const lineSalesTax = c.salesTax;
  const lineTotal = c.lineTotal;
  // The electricity bill's logo is locked to its right-hand position; a saved logo position is ignored.
  const logoAt = isRentalBillTemplateId(input.templateId ?? UTILITY_BILL_TEMPLATE_ID) ? config.header.logo : ELECTRICITY_BILL_HEADER.logo;

  return {
    seller: {
      name: input.seller.name,
      ntn: input.seller.ntn,
      strn: input.seller.strn,
      address: input.seller.address,
      province: input.seller.province,
      logoUrl:
        input.sellerLogoDataUrl === undefined
          ? localAssetPath(config.sellerLogo, billAssetBaseFor(input.templateId ?? UTILITY_BILL_TEMPLATE_ID))
          : companyLogoValue(input.sellerLogoDataUrl),
      customerServicePhones: config.customerServicePhones,
      complaintEmails: config.complaintEmails,
    },
    buyer: {
      name: input.buyer.name,
      cnicOrNtn: input.buyer.cnicOrNtn,
      address: input.buyer.address,
      tenantName: input.buyer.tenantName ?? "",
      houseNo: r.effective("buyer.houseNo") || input.buyer.houseNo,
      tariffCategory: r.effective("meter.type") || input.buyer.tariffCategory,
    },
    header: {
      logoX: mmValue(logoAt.x),
      logoY: mmValue(logoAt.y),
      logoW: mmValue(logoAt.widthMm),
      titleX: mmValue(config.header.title.x),
      titleY: mmValue(config.header.title.y),
      titleW: mmValue(BILL_TITLE_BASE_WIDTH_MM * config.header.title.scale),
      titleScale: String(Math.round(config.header.title.scale * 100) / 100),
    },
    doc: {
      // The invoice number typed on the bill is printed; blank keeps the ERP's own number.
      number: r.effective("doc.number") || input.number,
      date: formatBillDate(r.issueDate),
      dueDate: formatBillDate(r.effective("doc.dueDate")),
      billingPeriod: formatBillingPeriod(r.effective("doc.billingPeriod")),
      readingDate: formatBillDate(r.effective("doc.readingDate")),
      fbrInvoiceNumber: input.fbrInvoiceNumber.trim() || "NULL",
      fbrQrDataUrl: qrValue(input.fbrQrDataUrl),
    },
    meter: {
      number: r.readings.meterNo,
      type: r.readings.meterType,
      previousReading: formatReading(r.readings.previousReading),
      currentReading: formatReading(r.readings.currentReading),
      consumedUnits: formatReading(r.readings.consumedUnits),
      // The per-unit rate the consumed units are billed at (electricity bill only shows it in the readings table).
      ratePerUnit: formatRate(line.rate),
    },
    lines: [
      {
        description: line.description,
        hsCode: line.hsCode,
        uom: line.uomCode,
        qty: formatQuantity(line.qty),
        rate: formatRate(line.rate),
        valueExSt: formatMoney(line.valueExSt),
        taxRate: formatRate(line.taxRate),
        salesTax: formatMoney(lineSalesTax),
        total: formatMoney(lineTotal),
      },
    ],
    totals: {
      energyCharges: formatMoney(c.energyCharges),
      gstAmount: formatMoney(c.gstAmount),
      extraTax: formatMoney(c.extraTax),
      furtherTax: formatMoney(c.furtherTax),
      incomeTax: formatMoney(c.incomeTax),
      currentBill: formatMoney(c.currentBill),
      arrears: formatMoney(c.arrears),
      adjustment: formatMoney(c.adjustment),
      totalPayable: formatMoney(c.totalPayable),
      lateSurcharge: formatMoney(c.lateSurcharge),
      payableAfterDueDate: formatMoney(c.payableAfterDueDate),
      amountInWords: c.amountInWords,
    },
    bank: bankRenderData(config.bankAccounts),
    payment: {
      note: config.payment.note,
      disclaimer: config.payment.disclaimer,
    },
  };
}

/** Bank accounts as printed. `first` carries the shared A/C title, printed once above the bank rows. */
function bankRenderData(accounts: UtilityBillConfig["bankAccounts"]) {
  const rows = accounts.map((account) => ({
    bankName: account.bankName,
    accountTitle: account.accountTitle,
    branchCode: account.branchCode,
    accountNo: account.accountNo,
    iban: account.iban,
  }));
  return { accounts: rows, first: rows[0] ?? null };
}

/**
 * Render object for a bill template. The backup generation bill adds its own copy fields (advance,
 * card text, Urdu notice and the derived "others" and admin-fee figures) on top of the shared bill data.
 */
export function buildUtilityBillRenderData(input: UtilityBillRenderInput): Record<string, unknown> {
  const base = buildBaseRenderData(input);
  if (!isBackupBillTemplateId(input.templateId)) return base;
  const c = input.resolution.calc;
  const accounts = (base.bank as { accounts: unknown[] }).accounts;
  const typed = (key: string) => input.resolution.effective(key).trim();
  // Empty figures print as a dash, as on the designed bill.
  const orDash = (value: string) => (value === "" ? "–" : value);
  const buyer = base.buyer as Record<string, unknown>;
  return {
    ...base,
    buyer: { ...buyer, houseNo: typed("outlet.number") || buyer.houseNo },
    bank: { accounts, first: accounts[0] ?? {} },
    advance: {
      bf: orDash(typed("advance.bf")),
      cf: orDash(typed("advance.cf")),
      unitsBf: orDash(typed("advance.unitsBf")),
    },
    // Last three months' history rows; a row with nothing typed is left off the bill.
    history: [0, 1, 2]
      .map((i) => ({
        month: typed(`history.${i}.month`),
        pending: typed(`history.${i}.pending`),
        units: typed(`history.${i}.units`),
      }))
      .filter((row) => row.month || row.pending || row.units),
    card: {
      securityTitle: input.config.card.securityTitle,
      securityPhones: input.config.card.securityPhones,
      securityHours: input.config.card.securityHours,
      securityEmail: input.config.card.securityEmail,
      customerTitle: input.config.card.customerTitle,
      billingLine: input.config.card.billingLine,
    },
    totals: {
      ...(base.totals as Record<string, unknown>),
      others: formatMoney(c.currentBill - c.energyCharges),
      adminFee: formatMoney(c.adminFee),
      arrearsBalance: formatMoney(c.arrears),
    },
    payment: {
      ...(base.payment as Record<string, unknown>),
      urduHeading: input.config.card.urduHeading,
      urduNotice: input.config.card.urduNotice,
    },
  };
}

/**
 * Full HTML document for a bill: the template with its stylesheet inlined and its images
 * pointing at the app's public assets, filled with the render object.
 */
export function renderUtilityBillHtml(data: Record<string, unknown>, templateId: string = UTILITY_BILL_TEMPLATE_ID): string {
  const rental = isRentalBillTemplateId(templateId);
  const backup = isBackupBillTemplateId(templateId);
  const html = backup ? BACKUP_TEMPLATE_HTML : rental ? RENTAL_TEMPLATE_HTML : TEMPLATE_HTML;
  const css = backup ? BACKUP_TEMPLATE_CSS : rental ? RENTAL_TEMPLATE_CSS : TEMPLATE_CSS;
  // Asset paths are rewritten in the template source only, never in data values.
  const withAssetUrls = html.split('src="assets/').join(`src="${billAssetBaseFor(templateId)}/`);
  const filled = renderTemplate(withAssetUrls, data);
  return filled.replace(
    /<link rel="stylesheet" href="styles\.css">/,
    () => `<style>${css}</style>`,
  );
}
