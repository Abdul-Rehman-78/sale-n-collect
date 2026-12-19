import { INVOICE_SERIF_FONT_CSS } from "@/lib/collections/invoice-serif-font";
import { escapeHtml } from "@/lib/document-email/escape";
import { collectionBankDetailParts } from "@/lib/collections/company-bank-details";
import { amountInWordsPkr } from "@/lib/number-to-words";
import { collectionTaxIdMarkup } from "@/lib/collections/tax-id-line";
import { daysOverdue } from "@/lib/collections/status";
import { brandingContactNumbers } from "@/lib/collections/branding-contact";
import type { CollectionFlyerId } from "@/lib/collections/invoice-services";
import {
  systemTemplateById,
  type CollectionTemplateLayout,
} from "@/lib/collections/templates";
import type { QuotationTable } from "@/lib/collections/quotation-table";
import { renderSalesTemplateHtml, type CollectionSalesExtras } from "@/lib/collections/sales-template-html";
import { isSalesStructureId } from "@/lib/collections/templates";
import {
  formatPreviousBalanceMonth,
  normalizePreviousBalanceItems,
  previousBalanceLineDescription,
  type PreviousBalanceItem,
} from "@/lib/collections/previous-balance";

export type CollectionInvoicePrintData = {
  invoiceNo: string;
  templateId: string;
  type: string;
  issueDate: string;
  dueDate: string | null;
  partyName: string;
  contactName: string;
  /** Saved CNIC or NTN. Omitted from the document when blank. */
  taxId?: string | null;
  /** Current charges, before the previous balance. */
  subtotal: number;
  tax: number;
  /** Balance carried forward; `total` already includes it. Shown only when above 0. */
  previousBalance?: number;
  /** Per-month breakdown of `previousBalance` (each entry `{ month: "YYYY-MM", amount }`). */
  previousBalanceItems?: PreviousBalanceItem[];
  /** Payments received against the previous balance (ISO date and amount). Shown only on the Minimal layout. */
  payments?: { date: string; amount: number }[];
  total: number;
  version: number;
  status: string;
  lines: { description: string; qty: number; rate: number; amount: number }[];
  company: { name: string; address: string; phone: string; secondaryPhone: string; logoUrl: string };
  layout: CollectionTemplateLayout;
  /** Assigned page-2 flyer. Null leaves the document as a single page. */
  flyer: CollectionFlyerId | null;
  quotationTable?: QuotationTable | null;
  showQuotationNote?: boolean;
  quotationNote?: string | null;
  /** Seller facts and bill settings for the Sales-template structures. Defaults apply when absent. */
  sales?: CollectionSalesExtras;
};

function fmt(n: number): string {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(Number(n) || 0);
}

/**
 * Money-like columns of a custom quotation table get grouped digits. Codes, phone numbers, years and other
 * digit strings (leading zero, 10+ digits, or a non-money column) are left exactly as typed.
 */
function numericCell(value: string, columnName: string): string | null {
  const trimmed = value.trim();
  if (!/^\d[\d,]*(\.\d+)?$/.test(trimmed)) return null;
  const digits = trimmed.replace(/[,.]/g, "");
  if (digits.length > 9 || (trimmed.length > 1 && trimmed.startsWith("0") && !trimmed.startsWith("0."))) return null;
  if (!/amount|price|rate|total|cost|fee|charge|value|qty|quantity/i.test(columnName)) return null;
  return fmt(Number(trimmed.replace(/,/g, "")));
}

/** All-caps descriptions ("MONTHLY RETAINERSHIP FEE") read as Title Case. Mixed-case text is left alone. */
function tidyDescription(text: string): string {
  const trimmed = text.trim();
  if (!/[A-Z]/.test(trimmed) || trimmed !== trimmed.toUpperCase() || trimmed.length < 4) return trimmed;
  return trimmed.toLowerCase().replace(/(^|[\s(\-/])([a-z])/g, (_m, lead: string, ch: string) => lead + ch.toUpperCase());
}

/** Splits "Fee (Service period: December 2026)" into the title and its period. */
function splitServicePeriod(description: string): { title: string; period: string } {
  const match = description.match(/^(.*?)\s*\(Service period:\s*([^)]*)\)\s*$/i);
  if (!match) return { title: description, period: "" };
  return { title: match[1]!.trim(), period: match[2]!.trim() };
}

type BankParts = { bank: string; title: string; account: string; iban: string; extra: string[] };

/** Reads the free-text bank details (one item per line) into labelled parts. Null when nothing is recognised. */
function parseBankDetails(details: string): BankParts | null {
  const parts: BankParts = { bank: "", title: "", account: "", iban: "", extra: [] };
  const lines = details
    .split(/\r?\n/)
    .flatMap((line) => line.split(" · "))
    .map((line) => line.trim())
    .filter(Boolean);
  let recognised = 0;
  for (const line of lines) {
    const labelled = line.match(/^(bank|title|account\s*title|account\s*(?:number|no\.?)?|a\/c(?:\s*(?:number|no\.?))?|iban(?:\s*(?:number|no\.?))?)\s*:\s*(.+)$/i);
    if (!labelled) {
      if (!parts.bank) parts.bank = line;
      else parts.extra.push(line);
      continue;
    }
    const key = labelled[1]!.toLowerCase().replace(/\s+/g, " ");
    const value = labelled[2]!.trim();
    recognised += 1;
    if (key === "bank") parts.bank = value;
    else if (key === "title" || key === "account title") parts.title = value;
    else if (key.startsWith("iban")) parts.iban = value;
    else parts.account = value;
  }
  return recognised > 0 ? parts : null;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/** From block phone row — the numbers (WhatsApp links) separated by a dot, then a muted channel note. */
function brandingContactRow(phone: string, secondaryPhone: string): string {
  const numbers = brandingContactNumbers(phone, secondaryPhone);
  if (!numbers.length) return "";
  const items = numbers
    .map((entry) => {
      const label = `<span>${escapeHtml(entry.display)}</span>`;
      return entry.waHref
        ? `<a class="brand-wa-num" href="${escapeHtml(entry.waHref)}" target="_blank" rel="noreferrer">${label}</a>`
        : `<span class="brand-wa-num">${label}</span>`;
    })
    .join(`<span class="brand-wa-sep">·</span>`);
  return `<div class="brand-contact">${items}<span class="brand-contact-note">(Tel / WhatsApp)</span></div>`;
}

/** Wording the Collections footer used before the redesign. Companies that never changed it get the new line. */
const LEGACY_FOOTER_TEXT = "This is a system generated payment document.";

/**
 * Collections documents intentionally do NOT reuse the FBR tax-invoice layout:
 * no FBR QR/number block, separate numbering series, payment-first structure.
 */
/** Pure renderer. `flyerMarkup` is the assigned page-2 flyer (server only); omit it for a single page. */
export function renderCollectionInvoiceHtmlCore(
  data: CollectionInvoicePrintData,
  flyerMarkup: { css: string; sheet: string } = { css: "", sheet: "" },
): string {
  if (isSalesStructureId(data.templateId)) return renderSalesTemplateHtml(data, data.sales);
  const template = systemTemplateById(data.templateId);
  const layout = data.layout;
  const isQuotation = data.templateId === "quotation" || data.type === "quotation";
  const isProforma = data.templateId === "proforma" || data.type === "proforma";
  // Minimal layout: no previous-balances table; payments received are listed with dates instead.
  const isMinimal = data.templateId === "minimal";
  const partyLabel = isQuotation ? "Quotation for" : "Billed to";
  const quotationNoteHtml = isQuotation && data.showQuotationNote && data.quotationNote?.trim()
    ? `<div class="quotation-note"><span class="quotation-note-label">Note:</span> ${escapeHtml(data.quotationNote.trim())}</div>`
    : "";
  const titleText = layout.titleText?.trim() || template.titleText;
  const brand = /^#[0-9a-fA-F]{3,8}$/.test(layout.brandColor) ? layout.brandColor : "#232f6b";
  const accent = layout.accentColor && /^#[0-9a-fA-F]{3,8}$/.test(layout.accentColor) ? layout.accentColor : brand;
  const overdueDays = data.type === "reminder" ? daysOverdue(data.dueDate) : 0;
  const flyer = isQuotation ? { css: "", sheet: "" } : flyerMarkup;
  const footerText = layout.footerText === LEGACY_FOOTER_TEXT
    ? (isQuotation ? "This is a system-generated quotation." : "System-generated document. No signature required.")
    : layout.footerText;

  const previousBalance = isQuotation ? 0 : Math.max(0, Number(data.previousBalance) || 0);
  const previousBalanceItems = isQuotation || previousBalance <= 0
    ? []
    : normalizePreviousBalanceItems(data.previousBalanceItems);
  const baseLineDesc = data.lines[0]?.description ?? "";
  // Each previous-balance row keeps its own service (or the current charge's service when blank).
  const previousLines = (isMinimal ? [] : previousBalanceItems).map((item) => ({
    description: previousBalanceLineDescription(baseLineDesc, item.month, item.service),
    qty: 1,
    rate: item.amount,
    amount: item.amount,
    month: item.month,
  }));
  const payments = isMinimal
    ? (data.payments ?? []).map((p) => ({ date: p.date, amount: Number(p.amount) || 0 })).filter((p) => p.amount > 0)
    : [];
  const paidTotal = payments.reduce((sum, p) => sum + p.amount, 0);
  // Payments only reduce the previous balance; anything beyond it is not applied to the total.
  const paidAgainstPrevious = isMinimal ? Math.min(paidTotal, previousBalance) : 0;
  const grandTotal = data.total - paidAgainstPrevious;
  // Every row's month (its service period, or a previous-balance month) sits in one untitled column beside the amount.
  const hasMonthColumn = previousLines.length > 0 || payments.length > 0 || data.lines.some((line) => splitServicePeriod(line.description).period !== "");

  const lineRowHtml = (line: { description: string; qty: number; rate: number; amount: number; month?: string }, rowClass = "") => {
    const { title, period } = splitServicePeriod(line.description);
    const heading = escapeHtml(tidyDescription(title));
    const monthText = line.month ? formatPreviousBalanceMonth(line.month, "long") : period;
    return `
      <tr${rowClass ? ` class="${rowClass}"` : ""}>
        <td><div class="desc-title">${heading}</div></td>
        ${hasMonthColumn ? `<td class="month-cell">${escapeHtml(monthText)}</td>` : ""}
        <td class="num amt">${fmt(line.amount)}</td>
      </tr>`;
  };
  const previousLabel = previousBalanceItems.length > 1 ? "Previous balances" : "Previous balance";
  // Previous-balance rows sit under one titled, tinted group so they stand apart from the current charges.
  const previousGroupHtml = previousLines.length
    ? `<tr class="prev-head"><td colspan="3"><span class="prev-head-title">${escapeHtml(previousLabel)}</span></td></tr>${previousLines.map((line) => lineRowHtml(line, "prev-row")).join("")}`
    : "";
  const paymentsGroupHtml = payments.length
    ? `<tr class="prev-head"><td colspan="3"><span class="prev-head-title">Payments received</span></td></tr>${payments.map((p) => `<tr class="prev-row"><td><div class="desc-title">Payment received</div></td>${hasMonthColumn ? `<td class="month-cell">${escapeHtml(fmtDate(p.date))}</td>` : ""}<td class="num amt">(${fmt(p.amount)})</td></tr>`).join("")}`
    : "";
  const linesHtml = data.lines.map((line) => lineRowHtml(line)).join("") + previousGroupHtml + paymentsGroupHtml;
  const quotationTableHtml = data.quotationTable?.columns.length
    ? `<table><thead><tr>${data.quotationTable.columns.map((column, index) => `<th${index > 0 ? ' class="num"' : ""}${column.bold ? " style=\"font-weight:800\"" : ""}>${escapeHtml(column.name)}</th>`).join("")}</tr></thead><tbody>${data.quotationTable.rows.map((row) => `<tr>${data.quotationTable!.columns.map((_, index) => {
        const raw = row[index] ?? "";
        const numeric = numericCell(raw, data.quotationTable!.columns[index]?.name ?? "");
        return numeric !== null ? `<td class="num">${escapeHtml(numeric)}</td>` : `<td${index > 0 ? ' class="num"' : ""}>${escapeHtml(raw)}</td>`;
      }).join("")}</tr>`).join("")}</tbody></table>`
    : null;

  const previousBalanceRowsHtml = previousBalance > 0
    ? `<div class="row">
        <div class="row-label">
          <span>${previousLabel}</span>
        </div>
        <span class="row-val">${fmt(previousBalance)}</span>
      </div>`
    : "";

  const wordsText = amountInWordsPkr(grandTotal);
  const amountLabel = isQuotation
    ? "Quoted total"
    : data.type === "reminder"
      ? "Amount overdue"
      : isProforma
        ? "Proforma total"
        : "Amount due";
  const totalLabel = isQuotation || isProforma ? "Total" : "Total due";
  const amountCell = `<div class="amount-cell">
      <div class="amount-label">${amountLabel}</div>
      <div class="amount-value">PKR ${fmt(data.total)}</div>
      ${previousBalance > 0 ? `<div class="amount-sub">Includes PKR ${fmt(previousBalance)} previous balance</div>` : ""}
    </div>`;
  const dueCell = !isQuotation
    ? `<div class="date-cell">
      <div class="label">Due date</div>
      <div class="value">${fmtDate(data.dueDate)}</div>
      ${overdueDays > 0 ? `<div class="overdue">${overdueDays} days overdue</div>` : ""}
    </div>`
    : "";

  const badgeText = data.status === "void" ? "Void" : isQuotation || isProforma ? "" : overdueDays > 0 ? "Overdue" : "Payment due";
  const badgeClass = data.status === "void" ? "badge badge-void" : "badge";
  const titleSize = titleText.length > 22 ? 22 : titleText.length > 14 ? 26 : 32;

  const contactRowHtml = brandingContactRow(data.company.phone, data.company.secondaryPhone);
  const bankParts = !isQuotation && layout.showBankDetails && layout.bankDetails ? parseBankDetails(layout.bankDetails) : null;
  const bankHtml = !isQuotation && layout.showBankDetails && layout.bankDetails
    ? `<div class="bank" dir="ltr">
      <div class="bank-head">
        <div class="bank-title">How to pay · Bank transfer</div>
        ${!isQuotation ? `<div class="bank-ref"><span>Reference</span> <strong>${escapeHtml(data.invoiceNo)}</strong></div>` : ""}
      </div>
      ${bankParts
        ? `<div class="bank-body">
        <div class="bank-col">
          ${bankParts.bank ? `<div class="bank-label">Bank</div><div class="bank-strong">${escapeHtml(bankParts.bank)}</div>` : ""}
          ${bankParts.title ? `<div class="bank-sub">${escapeHtml(bankParts.title)}</div>` : ""}
          ${bankParts.extra.map((line) => `<div class="bank-sub">${escapeHtml(line)}</div>`).join("")}
        </div>
        <div class="bank-grid">
          ${bankParts.account ? `<div class="bank-label">Account no.</div><div class="bank-num">${escapeHtml(bankParts.account)}</div>` : ""}
          ${bankParts.iban ? `<div class="bank-label">IBAN</div><div class="bank-num">${escapeHtml(bankParts.iban)}</div>` : ""}
        </div>
      </div>`
        : `<div class="bank-body"><div class="value">${collectionBankDetailParts(layout.bankDetails).map(({ text, bold }) => bold ? `<strong>${escapeHtml(text)}</strong>` : escapeHtml(text)).join("")}</div></div>`}
    </div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(isQuotation ? "Quotation" : `${data.invoiceNo}_${data.partyName}`)}</title>
<style>
  ${INVOICE_SERIF_FONT_CSS}
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: Inter, Arial, Helvetica, sans-serif; color: #1a1d2e; font-size: 13px; line-height: 1.45; }
  .sheet { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 16mm 14mm; background: #fff; display: flex; flex-direction: column; }
  .sheet[data-invoice-print] { position: relative; padding: 40px 48px 30px; }
  .top-bar { position: absolute; top: 0; left: 0; right: 0; height: 10px; display: flex; }
  .top-bar .a { flex: 1; background: ${brand}; }
  .top-bar .b { width: 120px; background: ${accent}; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 8px; gap: 16px; }
  .logo { max-width: 132px; max-height: 64px; width: auto; height: auto; object-fit: contain; display: block; }
  .brand-mark { font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-size: 20px; font-weight: 700; color: ${brand}; max-width: 330px; line-height: 1.15; }
  .doc-title { text-align: right; }
  .doc-title h1 { margin: 0; font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-weight: 700; font-size: ${titleSize}px; letter-spacing: 0.04em; color: ${brand}; line-height: 1; }
  .docno-row { margin-top: 6px; display: flex; justify-content: flex-end; align-items: center; gap: 10px; }
  .docno-row .no { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .badge { display: inline-block; padding: 1px 9px; border: 1px solid ${accent}; border-radius: 999px; color: ${accent}; font-size: 11.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  .badge-void { border-color: #dc2626; color: #dc2626; }
  .rule { height: 1px; background: #d9dce6; margin: 14px 0 12px; }
  .party-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px; }
  .label { font-size: 11.5px; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 600; color: #5b6070; }
  .brand-name { margin-top: 3px; font-size: 14px; font-weight: 700; }
  .party-name { margin-top: 3px; font-size: 14px; font-weight: 700; }
  .brand-meta { margin-top: 2px; color: #3d4252; white-space: pre-line; }
  .brand-contact { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; margin-top: 2px; color: #3d4252; font-variant-numeric: tabular-nums; }
  .brand-wa-num { color: #3d4252; text-decoration: none; }
  .brand-wa-sep { color: #5b6070; }
  .brand-contact-note { color: #5b6070; }
  .party-contact { margin-top: 2px; color: #3d4252; }
  .tax-id { margin-top: 2px; color: #3d4252; font-variant-numeric: tabular-nums; }
  .band { margin-top: 14px; display: grid; grid-template-columns: ${isQuotation ? "1fr 1.25fr" : isMinimal ? "1fr 1fr" : "1fr 1fr 1.25fr"}; border: 1px solid #d9dce6; border-radius: 10px; overflow: hidden; }
  .date-cell { padding: 8px 16px; background: #f4f5f9; border-right: 1px solid #d9dce6; }
  .date-cell .value { margin-top: 2px; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .overdue { color: #dc2626; font-weight: 700; font-size: 12px; }
  .amount-cell { padding: 8px 18px; background: ${brand}; color: #ffffff; }
  .amount-label { font-size: 11.5px; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 600; color: rgba(255, 255, 255, 0.78); }
  .amount-value { margin-top: 2px; font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-size: 21px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .amount-sub { margin-top: 2px; font-size: 12px; color: rgba(255, 255, 255, 0.78); }
  /* Cells share one horizontal inset; the table bleeds 10px past the text edge so the text still lines up with the page. */
  table { width: calc(100% + 20px); margin: 16px -10px 0; border-collapse: collapse; }
  th { text-align: left; padding: 0 10px 6px; border-bottom: 2px solid ${brand}; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.09em; font-weight: 700; color: ${brand}; }
  th.num { width: 1%; padding-left: 14px; }
  td { border-bottom: 1px solid #d9dce6; padding: 7px 10px; vertical-align: top; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  td.num { padding-left: 14px; }
  td.amt { font-weight: 600; }
  .desc-title { font-weight: 600; font-size: 13.5px; }
  .month-col-head { width: 1%; padding: 0 10px 6px; }
  td.month-cell { font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-size: 14px; font-weight: 400; color: #1a1d2e; white-space: nowrap; text-align: right; padding-left: 14px; }
  .prev-head td { padding: 8px 10px; background: #dde4f5; border-bottom: 0; text-align: center; }
  .prev-head-title { font-weight: 700; font-size: 12.5px; letter-spacing: 0.02em; color: ${brand}; }
  .prev-row td { background: #f1f4fb; }
  .foot-split { margin-top: 10px; display: flex; justify-content: space-between; align-items: flex-start; gap: 40px; }
  .words { flex: 1; min-width: 0; padding-top: 4px; }
  .words .words-label { display: block; font-size: 11.5px; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 600; color: #5b6070; }
  .words .words-text { margin-top: 3px; font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-size: 14px; font-weight: 600; color: #1a1d2e; }
  .totals { width: 300px; max-width: 100%; font-size: 13px; }
  .totals .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 2px 0; color: #3d4252; }
  .totals .row > span, .totals .row-val { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .totals .row-label { min-width: 0; }
  .totals .row-sub { font-size: 12px; color: #5b6070; line-height: 1.35; white-space: normal; }
  .totals .grand { align-items: baseline; border-top: 2px solid ${brand}; margin-top: 4px; padding-top: 6px; color: #1a1d2e; font-weight: 700; font-size: 14px; }
  .totals .grand .grand-val { font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-size: 19px; color: ${brand}; }
  .page-bottom { margin-top: auto; padding-top: 16px; break-inside: avoid; }
  .bank { border: 1px solid #d9dce6; border-radius: 8px; padding: 10px 16px 12px; color: #1a1d2e; user-select: text; }
  .bank-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .bank-title { font-size: 11.5px; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 600; color: ${brand}; }
  .bank-ref { display: flex; align-items: center; gap: 6px; padding: 2px 10px; background: #f4f5f9; border-radius: 999px; font-size: 12px; color: #3d4252; white-space: nowrap; }
  .bank-ref strong { color: #1a1d2e; font-variant-numeric: tabular-nums; }
  .bank-body { margin-top: 8px; padding-top: 8px; border-top: 1px solid #d9dce6; display: grid; grid-template-columns: 1fr 1.25fr; gap: 24px; font-size: 12px; line-height: 1.4; }
  .bank-body .value { grid-column: 1 / -1; white-space: pre-line; }
  .bank-label { font-size: 11px; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 600; color: #5b6070; }
  .bank-strong { margin-top: 2px; font-weight: 600; }
  .bank-sub { color: #3d4252; }
  .bank-grid { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; align-content: start; }
  .bank-num { font-weight: 700; font-variant-numeric: tabular-nums; }
  .terms { margin-top: 14px; color: #5b6070; font-size: 12px; white-space: pre-line; }
  .quotation-note { margin-bottom: 12px; padding-top: 10px; border-top: 1px solid #d9dce6; color: #5b6070; font-size: 12px; white-space: pre-line; }
  .quotation-note-label { font-weight: 700; color: #1a1d2e; }
  .foot { margin-top: ${bankHtml ? "10px" : "auto"}; padding-top: 8px; border-top: 1px solid #d9dce6; color: #5b6070; font-size: 12px; display: flex; justify-content: space-between; gap: 16px; }
  .foot span + span { font-weight: 600; color: ${brand}; text-align: right; }
  .sign { margin-top: 36px; display: flex; justify-content: flex-end; }
  .sign .line { border-top: 1px solid #1a1d2e; width: 190px; padding-top: 4px; text-align: center; font-size: 12px; }
  .sheet + .sheet { break-before: page; page-break-before: always; }
  ${flyer.css}
</style>
</head>
<body>
<div class="sheet" data-invoice-print>
  <div class="top-bar"><div class="a"></div><div class="b"></div></div>
  <div class="head">
    ${data.company.logoUrl
      ? `<img class="logo" src="${escapeHtml(data.company.logoUrl)}" alt="" />`
      : `<div class="brand-mark">${escapeHtml(data.company.name)}</div>`}
    <div class="doc-title">
      <h1>${escapeHtml(titleText)}</h1>
      ${!isQuotation || badgeText ? `<div class="docno-row">${badgeText ? `<span class="${badgeClass}">${badgeText}</span>` : ""}${!isQuotation ? `<span class="no">${escapeHtml(data.invoiceNo)}${data.version > 1 ? ` · v${data.version}` : ""}</span>` : ""}</div>` : ""}
    </div>
  </div>

  <div class="rule"></div>

  <div class="party-row">
    <div>
      <div class="label">From</div>
      <div class="brand-name">${escapeHtml(data.company.name)}</div>
      <div class="brand-meta">${escapeHtml(data.company.address)}</div>
      ${contactRowHtml}
      ${layout.headerText ? `<div class="brand-meta">${escapeHtml(layout.headerText)}</div>` : ""}
    </div>
    <div>
      <div class="label">${partyLabel}</div>
      <div class="party-name">${escapeHtml(data.partyName)}</div>
      ${data.contactName?.trim() ? `<div class="party-contact">Attention: ${escapeHtml(data.contactName.trim())}</div>` : ""}
      ${collectionTaxIdMarkup(data.taxId)}
    </div>
  </div>

  <div class="band">
    <div class="date-cell">
      <div class="label">Issue date</div>
      <div class="value">${fmtDate(data.issueDate)}</div>
    </div>
    ${dueCell}
    ${isMinimal ? "" : amountCell}
  </div>

  ${isQuotation && quotationTableHtml ? quotationTableHtml : `<table>
    <thead>
      <tr>
        <th>Description</th>
        ${hasMonthColumn ? `<th class="month-col-head" aria-label="Month"></th>` : ""}
        <th class="num">Amount (PKR)</th>
      </tr>
    </thead>
    <tbody>${linesHtml}</tbody>
  </table>`}

  <div class="foot-split">
    <div class="words"><span class="words-label">Amount in words</span><div class="words-text">${wordsText ? `${escapeHtml(wordsText)} Only` : ""}</div></div>
    <div class="totals">
      ${isMinimal
        ? `${previousBalance > 0 ? `<div class="row"><span>Previous balances</span><span>${fmt(previousBalance)}</span></div>` : ""}${paidAgainstPrevious > 0 ? `<div class="row"><span>Less payments received</span><span>(${fmt(paidAgainstPrevious)})</span></div><div class="row"><span>Remaining previous balance</span><span>${fmt(previousBalance - paidAgainstPrevious)}</span></div>` : ""}<div class="row"><span>Current charges</span><span>${fmt(data.subtotal)}</span></div>${layout.showTax && data.tax > 0 ? `<div class="row"><span>Tax</span><span>${fmt(data.tax)}</span></div>` : ""}`
        : `<div class="row"><span>${previousBalance > 0 ? "Current charges" : "Subtotal"}</span><span>${fmt(data.subtotal)}</span></div>
      ${layout.showTax && data.tax > 0 ? `<div class="row"><span>Tax</span><span>${fmt(data.tax)}</span></div>` : ""}
      ${previousBalanceRowsHtml}`}
      <div class="row grand"><span>${totalLabel}</span><span class="grand-val">PKR ${fmt(grandTotal)}</span></div>
    </div>
  </div>

  ${layout.terms ? `<div class="terms">${escapeHtml(layout.terms)}</div>` : ""}
  ${layout.showSignature ? `<div class="sign"><div class="line">Authorised signature</div></div>` : ""}

  <div class="page-bottom">
  ${bankHtml}
  ${quotationNoteHtml}
  <div class="foot">
    <span>${escapeHtml(footerText)}</span>
    <span>${escapeHtml(data.company.name)}</span>
  </div>
  </div>
</div>
${flyer.sheet}
</body>
</html>`;
}
