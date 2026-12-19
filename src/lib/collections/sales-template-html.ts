/**
 * Collections documents that print through the Sales templates: the standard tax invoice, the
 * electricity bill and the monthly rental bill. Pure, so the same function serves the print route,
 * the PDF, WhatsApp/email attachments and the Invoice Templates preview.
 *
 * The receivable has no meter readings and no tax split, so the bill's charge is the receivable's
 * current charges with no tax added, and the previous balance prints as arrears. The printed total
 * therefore equals what the collection invoice would ask for.
 */

import { escapeHtml } from "@/lib/document-email/escape";
import { amountInWordsPkr } from "@/lib/number-to-words";
import type { CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import {
  formatPreviousBalanceNote,
  normalizePreviousBalanceItems,
  previousBalanceLineDescription,
} from "@/lib/collections/previous-balance";
import {
  BACKUP_BILL_TEMPLATE_ID,
  RENTAL_BILL_TEMPLATE_ID,
  UTILITY_BILL_TEMPLATE_ID,
  utilityBillConfigFrom,
  type UtilityBillConfig,
} from "@/lib/invoice-templates/utility-bill/config";
import { resolveUtilityBill } from "@/lib/invoice-templates/utility-bill/resolve";
import { buildUtilityBillRenderData, renderUtilityBillHtml } from "@/lib/invoice-templates/utility-bill/render";

/** Company facts the Sales templates print that the collection branding block does not carry. */
export type CollectionSalesExtras = {
  /** Company settings for the chosen bill template. Null uses the bundle defaults. */
  config: UtilityBillConfig | null;
  seller: { ntn: string; strn: string; province: string };
};

export const DEFAULT_COLLECTION_SALES_EXTRAS: CollectionSalesExtras = {
  config: null,
  seller: { ntn: "", strn: "", province: "" },
};

function money(n: number): string {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(Number(n) || 0);
}

function longDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function isoDay(value: string | null | undefined): string {
  return /^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? String(value).slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function renderBill(data: CollectionInvoicePrintData, extras: CollectionSalesExtras, templateId: string): string {
  const rental = templateId === RENTAL_BILL_TEMPLATE_ID;
  const config = extras.config ?? utilityBillConfigFrom(null, templateId);
  const issue = isoDay(data.issueDate);
  const charges = Math.max(0, Number(data.subtotal) || 0);
  const values: Record<string, string | number> = {
    "doc.date": issue,
    "doc.billingPeriod": issue.slice(0, 7),
    "lines.taxRate": 0,
    "totals.furtherTax": 0,
    "totals.lateSurchargePercent": 0,
    "totals.arrears": Math.max(0, Number(data.previousBalance) || 0),
  };
  if (data.dueDate) values["doc.dueDate"] = isoDay(data.dueDate);
  if (rental) values["lines.rate"] = charges;
  else values["lines.valueExSt"] = charges;
  const resolution = resolveUtilityBill({
    templateId,
    values,
    openedKeys: new Set(),
    creationDate: issue,
    party: {
      name: data.partyName,
      cnic: data.taxId ?? "",
      ntn: "",
      address: "",
      houseNo: "",
      tariffCategory: "",
      meter: { number: "", type: "", previousReading: null },
    },
    config,
  });
  return renderUtilityBillHtml(
    buildUtilityBillRenderData({
      templateId,
      number: data.invoiceNo,
      fbrInvoiceNumber: "",
      fbrQrDataUrl: "",
      seller: {
        name: data.company.name,
        ntn: extras.seller.ntn,
        strn: extras.seller.strn,
        address: data.company.address,
        province: extras.seller.province,
      },
      buyer: { name: data.partyName, cnicOrNtn: data.taxId ?? "", address: "", houseNo: "", tariffCategory: "" },
      resolution,
      config,
      // The same logo the company's sale invoice prints (or its Invoice Templates branding logo).
      sellerLogoDataUrl: data.company.logoUrl ?? "",
    }),
    templateId,
  );
}

/** TAX INVOICE layout (seller and buyer side by side, line table, totals), without the FBR block. */
function renderStandardSalesInvoice(data: CollectionInvoicePrintData, extras: CollectionSalesExtras): string {
  const e = escapeHtml;
  const seller = data.company;
  const taxRow = (label: string, value: string) => (value ? `<div><span class="k">${e(label)}</span> ${e(value)}</div>` : "");
  const arrears = Number(data.previousBalance) || 0;
  const previousBalanceItems = arrears > 0 ? normalizePreviousBalanceItems(data.previousBalanceItems) : [];
  const baseLineDesc = data.lines[0]?.description ?? "";
  const lineRow = (line: { description: string; qty: number; rate: number; amount: number }, rowClass = "") =>
    `<tr${rowClass ? ` class="${rowClass}"` : ""}><td>${e(line.description)}</td><td class="c">—</td><td class="c">Pcs</td><td class="r">${e(money(line.qty))}</td><td class="r">${e(money(line.rate))}</td><td class="r">0%</td><td class="r">0</td><td class="r">${e(money(line.amount))}</td></tr>`;
  const previousLines = previousBalanceItems.map((item) => ({
    description: previousBalanceLineDescription(baseLineDesc, item.month, item.service),
    qty: 1,
    rate: item.amount,
    amount: item.amount,
  }));
  const arrearsLabel = previousBalanceItems.length > 1 ? "Previous balances" : "Previous balance";
  // Previous balances form one tinted group under a header row, separate from the current charges.
  const previousGroup = previousLines.length
    ? `<tr class="prev-head"><td colspan="8"><span class="prev-head-title">${e(arrearsLabel)}</span></td></tr>${previousLines.map((line) => lineRow(line, "prev-row")).join("")}`
    : "";
  const rows = data.lines.map((line) => lineRow(line)).join("") + previousGroup;
  const arrearsRows = arrears > 0
    ? `<div><span>${arrearsLabel}</span><span>${e(money(arrears))}</span></div>`
    : "";
  const previousBalanceNote = arrears > 0 ? formatPreviousBalanceNote(previousBalanceItems, arrears) : "";
  const logo = seller.logoUrl ? `<img class="logo" src="${e(seller.logoUrl)}" alt="">` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(data.invoiceNo)}</title><style>
@page{size:A4;margin:12mm}*{box-sizing:border-box}
body{margin:0;background:#fff;color:#111;font:12px/1.4 Inter,Arial,sans-serif}
.sheet{max-width:794px;margin:0 auto;padding:24px 28px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.logo{max-height:56px;max-width:140px;object-fit:contain}
h1{margin:0;font-size:22px;letter-spacing:.04em;text-align:right}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:0;margin-top:14px;border:1px solid #ccc}
.parties>div{padding:8px 10px}.parties>div+div{border-left:1px solid #ccc}
.h{font-size:10px;text-transform:uppercase;color:#666;letter-spacing:.05em;margin-bottom:3px}
.k{color:#666}
.meta{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid #ccc;border-top:0}
.meta>div{padding:6px 10px}.meta>div+div{border-left:1px solid #ccc}
table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{border:1px solid #ccc;padding:6px 7px;text-align:left}th{background:#f3f3f3;font-size:11px}
.prev-head td{background:#dde4f5;font-weight:700}.prev-head-title{color:#232f6b;font-size:12px}.prev-head-sub{margin-left:8px;font-size:11px;font-weight:400;color:#3d4252}
.prev-row td{background:#f1f4fb}
.r{text-align:right}.c{text-align:center}
.tot{margin:10px 0 0 auto;width:290px}.tot div{display:flex;justify-content:space-between;padding:3px 0}
.tot .g{border-top:1px solid #111;font-weight:700;font-size:14px;margin-top:3px;padding-top:6px}
.words{margin-top:10px}.prev-note{margin-top:10px;padding:7px 10px;border:1px solid #ccc;background:#f8f8f8;font-size:11px;color:#333}.foot{margin-top:28px;text-align:center;color:#555;font-size:11px}
</style></head><body><div class="sheet">
<div class="top"><div>${logo}</div><div><h1>TAX INVOICE</h1></div></div>
<div class="parties">
<div><div class="h">Seller</div><strong>${e(seller.name)}</strong>${seller.address ? `<div>${e(seller.address)}</div>` : ""}${taxRow("NTN", extras.seller.ntn)}${taxRow("STRN", extras.seller.strn)}${seller.phone ? `<div>${e(seller.phone)}</div>` : ""}</div>
<div><div class="h">Buyer</div><strong>${e(data.partyName)}</strong>${data.contactName ? `<div>Attention: ${e(data.contactName)}</div>` : ""}${taxRow("NTN / CNIC", data.taxId ?? "")}</div>
</div>
<div class="meta"><div><div class="h">Invoice no</div>${e(data.invoiceNo)}</div><div><div class="h">Invoice date</div>${e(longDate(data.issueDate))}</div><div><div class="h">Due date</div>${e(longDate(data.dueDate) || "—")}</div></div>
<table><thead><tr><th>Item</th><th class="c">HS Code</th><th class="c">UOM</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Tax %</th><th class="r">Sales Tax</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
<div class="tot"><div><span>Current charges</span><span>${e(money(data.subtotal))}</span></div>${arrearsRows}<div class="g"><span>Grand total</span><span>PKR ${e(money(data.total))}</span></div></div>
<div class="words"><strong>Amount in words:</strong> ${e(amountInWordsPkr(Math.max(0, Math.round(data.total))))}</div>
${previousBalanceNote ? `<div class="prev-note"><strong>Note:</strong> ${e(previousBalanceNote)}</div>` : ""}
${data.layout.footerText ? `<div class="foot">${e(data.layout.footerText)}</div>` : ""}
</div></body></html>`;
}

export function renderSalesTemplateHtml(
  data: CollectionInvoicePrintData,
  extras: CollectionSalesExtras = DEFAULT_COLLECTION_SALES_EXTRAS,
): string {
  if (data.templateId === "sales_electricity") return renderBill(data, extras, UTILITY_BILL_TEMPLATE_ID);
  if (data.templateId === "sales_rental") return renderBill(data, extras, RENTAL_BILL_TEMPLATE_ID);
  if (data.templateId === "sales_backup") return renderBill(data, extras, BACKUP_BILL_TEMPLATE_ID);
  return renderStandardSalesInvoice(data, extras);
}
